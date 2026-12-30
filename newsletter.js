/**
 * BegiBerde — Revue de presse quotidienne & Newsletter PDF avec listes BCC/Cci (Onglet 5)
 * - Mention écoresponsable obligatoire en en-tête
 * - Liens URL strictement cliquables
 * - Séparation stricte : les fiches opérationnelles ne sont jamais incluses dans une newsletter Citoyen
 */

window.BegiNewsletter = (() => {
  let aiNewsletterDraft = null; // { text, model, generatedAt, sources, edition }

  function getBccLists() {
    const prefs = window.BegiAuth?.getUserPrefs() || { bccLists: [] };
    if (!Array.isArray(prefs.bccLists)) return [];
    return prefs.bccLists;
  }

  function saveBccLists(lists) {
    const prefs = window.BegiAuth?.getUserPrefs() || {};
    prefs.bccLists = lists;
    window.BegiAuth?.saveUserPrefs(prefs);
  }

  function buildNewsletterHtml(items, edition) {
    const eco = window.BEGIBERDE_CONFIG?.ecoNotice ||
      "🌿 Engagement écoresponsable BegiBerde : Limitez l'impression à l'absolue nécessité.";
    const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const hasAiDraft = aiNewsletterDraft && aiNewsletterDraft.edition === edition && aiNewsletterDraft.text;
    const aiHtmlSection = hasAiDraft
      ? `<section style="margin-bottom:24px;padding:14px 16px;background:#F0F9FF;border-left:5px solid #0284C7;border-radius:6px;">
          <div style="font-size:12px;color:#0369A1;font-weight:700;margin-bottom:8px;">
            🤖 ÉDITORIAL &amp; SYNTHÈSE RÉDIGÉS PAR IA LOCALE OLLAMA (${escapeHtml(aiNewsletterDraft.model)}) — 100 % SOURCÉ, ZÉRO HALLUCINATION
          </div>
          <div style="font-size:14.5px;color:#0F172A;line-height:1.6;">
            ${window.BegiOllama?.formatAiTextToHtml(aiNewsletterDraft.text, aiNewsletterDraft.sources) || escapeHtml(aiNewsletterDraft.text)}
          </div>
        </section>`
      : "";

    const sections = [
      { key: "atteintes", label: "Atteintes au climat & à la biodiversité", color: "#EA580C" },
      { key: "initiatives", label: "Initiatives positives & solutions", color: "#059669" },
      { key: "fakenews", label: "Fake news & Désinformation décryptées", color: "#7E22CE" }
    ];
    if (edition === "operationnel") {
      sections.push({ key: "activisme", label: "Veille Opérationnelle — Activisme, Sabotages & Risques (Restreint)", color: "#DC2626" });
    }

    const bodySections = sections.map((sec) => {
      const list = items.filter((i) => i.category === sec.key);
      if (list.length === 0) return "";
      return `
        <section style="margin-bottom:22px;">
          <h2 style="color:${sec.color};border-bottom:2px solid ${sec.color};padding-bottom:4px;">${sec.label} (${list.length})</h2>
          ${list.map((it) => `
            <article style="margin:12px 0;padding:10px 12px;background:#F8FAFC;border-radius:6px;border:1px solid #E2E8F0;">
              <div style="font-weight:700;color:#0F172A;">${escapeHtml(it.title_fr || it.title)}</div>
              <div style="font-size:12px;color:#475569;margin:3px 0;">${escapeHtml(it.date || "")} • ${escapeHtml(it.source || "")} • ${escapeHtml(it.geo?.departement || it.geo?.pays || "")}</div>
              <p style="margin:6px 0;font-size:14px;">${escapeHtml(it.summary_fr || it.summary || "")}</p>
              <a href="${escapeHtml(it.url || "#")}" target="_blank" rel="noopener" style="color:#0284C7;font-size:13px;word-break:break-all;">${escapeHtml(it.url || "")}</a>
            </article>
          `).join("")}
        </section>
      `;
    }).join("");

    return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>BegiBerde — Revue de presse & Newsletter (${today})</title>
<style>
  body { font-family: Segoe UI, Arial, sans-serif; max-width: 840px; margin: 24px auto; padding: 0 18px; color: #0F172A; line-height: 1.5; }
  .eco-header { background: #ECFDF5; border-left: 5px solid #10B981; padding: 12px 15px; font-size: 13px; color: #065F46; margin-bottom: 20px; }
  .brand-head { display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0B1120; padding-bottom:10px; margin-bottom:20px; }
  .speak-bar { margin: 0 0 14px; }
  .speak-btn { background: #0F172A; color: #F8FAFC; border: 1px solid #38BDF8; padding: 7px 12px; border-radius: 7px; cursor: pointer; font-weight: 600; }
  @media print { .speak-bar { display: none; } a::after { content: " (" attr(href) ")"; font-size: 11px; color: #475569; } }
</style>
</head>
<body>
  <div class="eco-header">${escapeHtml(eco)}</div>
  <div class="speak-bar">
    <button type="button" class="speak-btn" onclick="if(speechSynthesis.speaking){speechSynthesis.cancel();}else{speechSynthesis.resume();const u=new SpeechSynthesisUtterance(document.body.innerText);u.lang='fr-FR';u.volume=0.65;u.rate=0.98;speechSynthesis.speak(u);}">🔊 Écouter / Arrêter la lecture vocale de la newsletter</button>
  </div>
  <div class="brand-head">
    <div>
      <h1 style="margin:0;color:#0B1120;">BegiBerde — Revue de presse quotidienne</h1>
      <div style="color:#475569;font-size:13px;">${escapeHtml(today)} • Édition ${edition === "operationnel" ? "Opérationnelle" : "Citoyen"}</div>
    </div>
  </div>
  ${aiHtmlSection}
  ${bodySections || "<p>Aucun article sélectionné pour la zone courante.</p>"}
</body>
</html>`;
  }

  function render(items, edition) {
    const container = document.getElementById("tab-newsletter");
    if (!container) return;
    const bccLists = getBccLists();
    const visibleItems = (edition === "operationnel"
      ? items
      : items.filter((i) => i.category !== "activisme")
    ).filter((i) => !window.BegiOllama || window.BegiOllama.isValidHttpUrl(i.url));
    const hasAiDraft = aiNewsletterDraft && aiNewsletterDraft.edition === edition && aiNewsletterDraft.text;
    const ollamaModel = window.BegiOllama?.getConfig?.().model || "llama3:latest";

    container.innerHTML = `
      <div class="panel-section">
        <h3>Revue de presse quotidienne & Newsletter PDF</h3>
        <div class="eco-callout">${escapeHtml(window.BEGIBERDE_CONFIG?.ecoNotice || "")}</div>

        <div class="btn-row" style="margin:10px 0;">
          <button type="button" id="nlDraftOllamaBtn" class="btn btn-sm btn-emerald" title="Rédiger la newsletter complète via Ollama (${escapeHtml(ollamaModel)}) sur les sources vérifiées">🤖 Rédiger Newsletter (Ollama)</button>
          <button type="button" id="nlConfigOllamaBtn" class="btn btn-sm btn-secondary" title="Configurer Ollama (Llama 3)">⚙️ Ollama</button>
          <button type="button" id="nlPreviewPdfBtn" class="btn btn-sm btn-primary">📄 Générer Newsletter PDF</button>
          <button type="button" id="nlSpeakBriefBtn" class="btn btn-sm btn-cyan" title="Lire toute la revue de presse à voix haute">🔊 Lire</button>
          <button type="button" id="nlStopSpeakBtn" class="btn btn-sm btn-secondary" title="Arrêter la lecture vocale">⏹ Stop</button>
        </div>

        <div id="nlAiDraftBox" class="card" style="margin-bottom:12px;border-left-color:#38BDF8;${hasAiDraft ? "" : "display:none;"}">
          <div class="section-header-row">
            <h4>🤖 Newsletter rédigée par Ollama (${escapeHtml(aiNewsletterDraft?.model || ollamaModel)})</h4>
            <button type="button" id="nlClearAiBtn" class="btn-link danger-text">Effacer</button>
          </div>
          <div class="small" style="color:#E2E8F0;line-height:1.55;">
            ${hasAiDraft ? (window.BegiOllama?.formatAiTextToHtml(aiNewsletterDraft.text, aiNewsletterDraft.sources) || escapeHtml(aiNewsletterDraft.text)) : ""}
          </div>
          <div class="muted small" style="margin-top:6px;">Toutes les références [1], [2]... renvoient directement vers les liens cliquables des médias sources.</div>
        </div>

        <div class="card" style="margin-bottom:12px;">
          <h4>Listes de diffusion BCC / Cci</h4>
          <form id="bccAddForm" class="stack-form">
            <input type="text" id="bccListName" placeholder="Nom de la liste (ex: Élues littoral)" required>
            <input type="text" id="bccListEmails" placeholder="E-mails séparés par des virgules (Cci uniquement)" required>
            <button type="submit" class="btn btn-sm btn-emerald">Ajouter la liste Cci</button>
          </form>

          <ul class="compact-list" style="margin-top:10px;">
            ${bccLists.map((l) => `
              <li>
                <div>
                  <strong>${escapeHtml(l.name)}</strong>
                  <span class="muted small">(${l.emails.length} destinataire(s))</span>
                </div>
                <div class="btn-row">
                  <button type="button" class="btn btn-xs btn-secondary" data-bcc-send="${l.id}">✉️ Envoyer Cci</button>
                  <button type="button" class="btn-link danger-text" data-bcc-del="${l.id}">Suppr.</button>
                </div>
              </li>
            `).join("")}
          </ul>
        </div>

        <h4>Synthèse du jour (${visibleItems.length} fiches)</h4>
        <div class="digest-list">
          ${visibleItems.slice(0, 10).map((it) => `
            <div class="digest-item">
              <span class="dot dot-${it.category}"></span>
              <div>
                <a href="${escapeHtml(it.url)}" target="_blank" rel="noopener">${escapeHtml(it.title_fr || it.title)}</a>
                <div class="muted small">${escapeHtml(it.date)} • ${escapeHtml(it.source)}</div>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    container.querySelector("#nlDraftOllamaBtn")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      if (!window.BegiOllama) return;
      btn.disabled = true;
      btn.textContent = "⏳ Rédaction Ollama en cours...";
      try {
        const zone = document.getElementById("geoDepartement")?.value || document.getElementById("geoRegion")?.value || document.getElementById("geoPays")?.value || "Monde entier";
        const res = await window.BegiOllama.draftNewsletter(visibleItems, edition, zone);
        aiNewsletterDraft = { ...res, edition };
        window.BegiUI?.toast(`Newsletter rédigée par Ollama (${res.model}) avec ${res.sources.length} sources cliquables.`, "success");
        render(items, edition);
      } catch (err) {
        window.BegiUI?.toast("Ollama : " + err.message, "warning");
        btn.disabled = false;
        btn.textContent = "🤖 Rédiger Newsletter (Ollama)";
      }
    });

    container.querySelector("#nlConfigOllamaBtn")?.addEventListener("click", () => {
      window.BegiOllama?.openConfigModal();
    });

    container.querySelector("#nlClearAiBtn")?.addEventListener("click", () => {
      aiNewsletterDraft = null;
      render(items, edition);
    });

    container.querySelector("#nlPreviewPdfBtn").addEventListener("click", () => {
      const w = window.open("", "_blank");
      if (!w) return window.BegiUI?.toast("Autorisez les fenêtres pop-up pour ouvrir la newsletter PDF.", "warning");
      w.document.write(buildNewsletterHtml(visibleItems, edition));
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 300);
    });

    container.querySelector("#nlSpeakBriefBtn").addEventListener("click", () => {
      const text = (aiNewsletterDraft && aiNewsletterDraft.edition === edition && aiNewsletterDraft.text)
        ? `Newsletter BegiBerde rédigée par Ollama. ${aiNewsletterDraft.text.replace(/\[\d+\]/g, "")}`
        : "Revue de presse et Newsletter BegiBerde. " +
          visibleItems.slice(0, 8).map((it, idx) => `Point ${idx + 1} : ${it.title_fr || it.title}. ${it.summary_fr || it.summary}`).join(" ");
      window.BegiApp?.speakText(text);
    });
    container.querySelector("#nlStopSpeakBtn")?.addEventListener("click", () => {
      window.BegiApp?.speakText("");
    });

    container.querySelector("#bccAddForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = container.querySelector("#bccListName").value.trim();
      const rawEmails = container.querySelector("#bccListEmails").value;
      const check = await window.SafetyGuard.inspectAndEnforce(name + " " + rawEmails, "liste BCC newsletter");
      if (!check.approved) return;
      const emails = rawEmails.split(/[,;\s]+/).map((s) => s.trim()).filter((s) => s.includes("@"));
      if (!emails.length) return window.BegiUI?.toast("Indiquez au moins une adresse e-mail valide.", "warning");
      const lists = getBccLists();
      lists.push({ id: "bcc-" + Date.now(), name, emails });
      saveBccLists(lists);
      window.BegiUI?.toast("Liste BCC/Cci enregistrée.", "success");
      render(items, edition);
    });

    container.querySelectorAll("[data-bcc-send]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = getBccLists().find((l) => l.id === btn.dataset.bccSend);
        if (!list) return;
        const bcc = encodeURIComponent(list.emails.join(","));
        const subject = encodeURIComponent(`BegiBerde — Revue de presse écologique du ${new Date().toLocaleDateString("fr-FR")}`);
        const lines = visibleItems.slice(0, 8).map((it) => `• ${it.title_fr || it.title} (${it.source})\n  ${it.url}`).join("\n\n");
        const body = encodeURIComponent(
          `${window.BEGIBERDE_CONFIG?.ecoNotice || ""}\n\n` +
          `Voici la revue de presse BegiBerde :\n\n${lines}\n\n` +
          `Plateforme publique BegiBerde Citoyen : ${window.BEGIBERDE_CONFIG?.urls?.citoyen || ""}`
        );
        window.location.href = `mailto:?bcc=${bcc}&subject=${subject}&body=${body}`;
      });
    });

    container.querySelectorAll("[data-bcc-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lists = getBccLists().filter((l) => l.id !== btn.dataset.bccDel);
        saveBccLists(lists);
        render(items, edition);
      });
    });
  }

  function escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  return { render };
})();

/**
 * BegiBerde — Dossiers locaux & Rapports numériques (Onglet 6)
 * - Intégration File System Access API (showDirectoryPicker) + fallback téléchargement / localStorage
 * - Contrôle systématique des notes et titres par safety_guard.js
 * - Export rapport numérique HTML imprimable PDF avec mention écoresponsable obligatoire et liens cliquables
 */

window.BegiDossiers = (() => {
  let directoryHandle = null;
  let activeDossierId = null;

  function storageKey() {
    const email = (window.BegiAuth?.getCurrentUser()?.email || "guest").toLowerCase();
    return `begiberde_dossiers_${email}`;
  }

  function getAllDossiers() {
    try {
      const list = JSON.parse(localStorage.getItem(storageKey()) || "[]");
      if (list.length === 0) {
        return [
          {
            id: "dos-default-1",
            title: "Dossier de veille principal",
            createdAt: new Date().toISOString().slice(0, 10),
            notes: "",
            items: []
          }
        ];
      }
      return list;
    } catch {
      return [];
    }
  }

  function saveAllDossiers(list) {
    localStorage.setItem(storageKey(), JSON.stringify(list));
  }

  function importDossiers(list) {
    if (Array.isArray(list)) saveAllDossiers(list);
  }

  async function pickLocalFolder() {
    if (!window.showDirectoryPicker) {
      window.BegiUI?.toast("File System Access API non disponible sur ce navigateur — bascule sur téléchargement local.", "info");
      return;
    }
    try {
      directoryHandle = await window.showDirectoryPicker({ mode: "readwrite" });
      window.BegiUI?.toast(`Dossier local connecté : ${directoryHandle.name}`, "success");
      render();
    } catch (err) {
      if (err.name !== "AbortError") {
        window.BegiUI?.toast("Impossible d'ouvrir le répertoire local : " + err.message, "danger");
      }
    }
  }

  async function saveTextToLocalFolder(filename, content) {
    if (directoryHandle) {
      const fileHandle = await directoryHandle.getFileHandle(filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(content);
      await writable.close();
      window.BegiUI?.toast(`Fichier enregistré dans ${directoryHandle.name}/${filename}`, "success");
      return true;
    }
    const blob = new Blob([content], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
    window.BegiUI?.toast(`Rapport téléchargé (${filename})`, "success");
    return true;
  }

  function addItemToActiveDossier(item) {
    const dossiers = getAllDossiers();
    const target = dossiers.find((d) => d.id === activeDossierId) || dossiers[0];
    if (!target) return;
    if (!target.items.some((i) => i.id === item.id)) {
      target.items.push({
        id: item.id,
        title: item.title_fr || item.title,
        date: item.date,
        source: item.source,
        url: item.url,
        category: item.category
      });
      saveAllDossiers(dossiers);
      window.BegiUI?.toast(`Fiche ajoutée au dossier « ${target.title} ».`, "success");
      render();
    } else {
      window.BegiUI?.toast("Cette fiche figure déjà dans le dossier actif.", "info");
    }
  }

  function buildReportHtml(dossier) {
    const eco = window.BEGIBERDE_CONFIG?.ecoNotice ||
      "🌿 Mention écoresponsable : Limitez l'impression de ce document à l'absolue nécessité.";
    const aiHtml = dossier.aiDraft?.text
      ? `<h2>Synthèse rédigée par IA locale Ollama (${escapeHtml(dossier.aiDraft.model || "Llama 3")})</h2>
         <div class="notes" style="background:#F0F9FF;border-left:4px solid #0284C7;white-space:normal;">
           ${window.BegiOllama?.formatAiTextToHtml(dossier.aiDraft.text, dossier.items || []) || escapeHtml(dossier.aiDraft.text)}
         </div>`
      : "";
    const itemsHtml = dossier.items.length
      ? dossier.items.map((it, idx) => `
          <li>
            <strong>[${idx + 1}] ${escapeHtml(it.title)}</strong> (${escapeHtml(it.date || "")} — ${escapeHtml(it.source || "OSINT")})<br>
            <a href="${escapeHtml(it.url || "#")}" target="_blank" rel="noopener">${escapeHtml(it.url || "")}</a>
          </li>
        `).join("")
      : "<li>Aucune fiche OSINT rattachée pour le moment.</li>";

    return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>Rapport BegiBerde — ${escapeHtml(dossier.title)}</title>
<style>
  body { font-family: Segoe UI, Arial, sans-serif; color: #0F172A; max-width: 820px; margin: 28px auto; padding: 0 20px; line-height: 1.55; }
  .eco-banner { background: #ECFDF5; border-left: 5px solid #10B981; padding: 12px 16px; margin-bottom: 22px; font-size: 13px; color: #065F46; }
  h1 { margin: 0 0 6px; color: #0B1120; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 18px; }
  .notes { background: #F8FAFC; border: 1px solid #CBD5E1; padding: 14px; border-radius: 8px; white-space: pre-wrap; }
  .speak-bar { margin: 10px 0 16px; }
  .speak-btn { background: #0F172A; color: #F8FAFC; border: 1px solid #38BDF8; padding: 7px 12px; border-radius: 7px; cursor: pointer; font-weight: 600; }
  a { color: #0284C7; word-break: break-all; }
  li { margin-bottom: 12px; }
  @media print { .speak-bar { display: none; } }
</style>
</head>
<body>
  <div class="eco-banner">${escapeHtml(eco)}</div>
  <div class="speak-bar">
    <button type="button" class="speak-btn" onclick="if(speechSynthesis.speaking){speechSynthesis.cancel();}else{speechSynthesis.resume();const u=new SpeechSynthesisUtterance(document.body.innerText);u.lang='fr-FR';u.volume=0.65;u.rate=0.98;speechSynthesis.speak(u);}">🔊 Écouter / Arrêter la lecture vocale de ce rapport</button>
  </div>
  <h1>BegiBerde — ${escapeHtml(dossier.title)}</h1>
  <div class="meta">Généré le ${new Date().toLocaleString("fr-FR")} • Sources ouvertes (OSINT)</div>
  ${aiHtml}
  <h2>Notes de synthèse</h2>
  <div class="notes">${escapeHtml(dossier.notes || "Aucune note.")}</div>
  <h2>Fiches et sources cliquables vérifiées (${dossier.items.length})</h2>
  <ul>${itemsHtml}</ul>
</body>
</html>`;
  }

  function render() {
    const container = document.getElementById("tab-dossiers");
    if (!container) return;
    const dossiers = getAllDossiers();
    if (!activeDossierId || !dossiers.some((d) => d.id === activeDossierId)) {
      activeDossierId = dossiers[0]?.id || null;
    }
    const active = dossiers.find((d) => d.id === activeDossierId);

    container.innerHTML = `
      <div class="panel-section">
        <div class="section-header-row">
          <h3>Dossiers locaux & Rapports</h3>
          <button type="button" id="fsPickDirBtn" class="btn btn-sm btn-secondary">
            ${directoryHandle ? "📁 " + escapeHtml(directoryHandle.name) : "📁 Connecter dossier local"}
          </button>
        </div>

        <form id="newDossierForm" class="inline-form">
          <input type="text" id="newDossierTitle" placeholder="Nouveau dossier local..." required>
          <button type="submit" class="btn btn-sm btn-emerald">+ Créer</button>
        </form>

        <div class="dossier-pills">
          ${dossiers.map((d) => `
            <button type="button" class="pill ${d.id === activeDossierId ? "active" : ""}" data-dos-id="${d.id}">
              ${escapeHtml(d.title)} (${d.items.length})
            </button>
          `).join("")}
        </div>

        ${active ? `
          <div class="dossier-editor card">
            <div class="section-header-row">
              <div>
                <h4 style="margin:0;">${escapeHtml(active.title)}</h4>
                <span class="muted small">Créé le ${escapeHtml(active.createdAt)}</span>
              </div>
              <div class="btn-row" style="margin-top:0;">
                <button type="button" id="renameDossierBtn" class="btn btn-xs btn-secondary" title="Renommer ce dossier">✏️ Renommer</button>
                <button type="button" id="deleteDossierBtn" class="btn btn-xs btn-secondary danger-text" title="Supprimer ce dossier">🗑️ Suppr.</button>
              </div>
            </div>
            <div class="section-header-row" style="margin-top:6px;">
              <label for="dossierNotesInput" class="small muted">Notes privées (contrôlées par safety_guard.js) :</label>
              <span id="dossierAutoSaveBadge" class="small muted">✓ Sauvegarde auto</span>
            </div>
            <textarea id="dossierNotesInput" rows="4">${escapeHtml(active.notes || "")}</textarea>
            <div class="btn-row">
              <button type="button" id="draftDossierOllamaBtn" class="btn btn-sm btn-emerald" title="Rédiger automatiquement un rapport sourcé via Ollama (Llama 3)">🤖 Rédiger rapport</button>
              <button type="button" id="speakDossierReportBtn" class="btn btn-sm btn-cyan" title="Lire ce dossier et ses fiches à voix haute">🔊 Lire</button>
              <button type="button" id="dictateDossierNotesBtn" class="btn btn-sm btn-secondary" title="Dicter une note à la voix">🎙️ Dicter</button>
              <div class="settings-menu-wrap" id="dossierExportWrap">
                <button type="button" id="dossierExportMenuBtn" class="btn btn-sm btn-primary" aria-haspopup="menu" aria-expanded="false">📤 Exporter / Imprimer ▾</button>
                <div id="dossierExportMenu" class="settings-dropdown" role="menu" hidden style="min-width:210px;">
                  <button type="button" id="exportDossierHtmlBtn" class="settings-dropdown-item" role="menuitem">💾 Télécharger (.html)</button>
                  <button type="button" id="printDossierPdfBtn" class="settings-dropdown-item" role="menuitem">🖨️ Imprimer / PDF</button>
                </div>
              </div>
            </div>
            ${active.aiDraft?.text ? `
              <div class="card" style="margin-top:10px;border-left-color:#38BDF8;background:#0F172A;">
                <div class="section-header-row">
                  <span class="badge badge-cyan">🤖 Rapport IA locale (${escapeHtml(active.aiDraft.model || "Llama 3")})</span>
                  <button type="button" id="clearDossierAiBtn" class="btn-link danger-text">Effacer</button>
                </div>
                <div class="small" style="color:#E2E8F0;line-height:1.55;">
                  ${window.BegiOllama?.formatAiTextToHtml(active.aiDraft.text, active.items || []) || escapeHtml(active.aiDraft.text)}
                </div>
              </div>
            ` : ""}

            <h5 style="margin-top:12px;">Fiches rattachées (${active.items.length})</h5>
            <ul class="compact-list">
              ${active.items.length ? active.items.map((it) => `
                <li>
                  <a href="${escapeHtml(it.url)}" target="_blank" rel="noopener">${escapeHtml(it.title)}</a>
                  <span class="muted small">(${escapeHtml(it.date)})</span>
                  <button type="button" class="btn-link danger-text" data-rm-item="${it.id}">Retirer</button>
                </li>
              `).join("") : '<li class="muted small">Cliquez sur « + Dossier » sur n\'importe quelle fiche OSINT pour l\'ajouter ici.</li>'}
            </ul>
          </div>
        ` : ""}
      </div>
    `;

    container.querySelector("#fsPickDirBtn").addEventListener("click", pickLocalFolder);

    container.querySelectorAll("[data-dos-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeDossierId = btn.dataset.dosId;
        render();
      });
    });

    container.querySelector("#newDossierForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = container.querySelector("#newDossierTitle");
      const rawTitle = input.value.trim();
      if (!rawTitle) return;
      const check = await window.SafetyGuard.inspectAndEnforce(rawTitle, "création de dossier");
      if (!check.approved) return;
      const list = getAllDossiers();
      const created = {
        id: "dos-" + Date.now(),
        title: check.text,
        createdAt: new Date().toISOString().slice(0, 10),
        notes: "",
        items: []
      };
      list.unshift(created);
      saveAllDossiers(list);
      activeDossierId = created.id;
      render();
    });

    if (active) {
      const notesTa = container.querySelector("#dossierNotesInput");
      const autoSaveBadge = container.querySelector("#dossierAutoSaveBadge");
      let autoSaveTimer = null;

      const persistNotesSafe = async (interactiveOnBlock = false) => {
        if (!notesTa) return false;
        const rawNotes = notesTa.value;
        if (window.SafetyGuard) {
          if (interactiveOnBlock) {
            const check = await window.SafetyGuard.inspectAndEnforce(rawNotes, "notes de dossier");
            if (!check.approved) return false;
            notesTa.value = check.text;
          } else {
            const report = window.SafetyGuard.analyze(rawNotes, "notes de dossier");
            if (!report.allowed) {
              if (autoSaveBadge) autoSaveBadge.textContent = "⚠️ Vérification sécurité requise";
              return false;
            }
          }
        }
        const list = getAllDossiers();
        const found = list.find((d) => d.id === active.id);
        if (found) {
          found.notes = notesTa.value;
          active.notes = notesTa.value;
          saveAllDossiers(list);
          if (autoSaveBadge) autoSaveBadge.textContent = "✓ Enregistré";
        }
        return true;
      };

      notesTa?.addEventListener("input", () => {
        if (autoSaveBadge) autoSaveBadge.textContent = "Enregistrement...";
        clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(() => { persistNotesSafe(false); }, 600);
      });
      notesTa?.addEventListener("blur", () => {
        clearTimeout(autoSaveTimer);
        persistNotesSafe(true);
      });

      container.querySelector("#renameDossierBtn")?.addEventListener("click", async () => {
        const proposed = window.prompt("Nouveau nom du dossier :", active.title);
        if (!proposed || !proposed.trim() || proposed.trim() === active.title) return;
        const check = await window.SafetyGuard.inspectAndEnforce(proposed.trim(), "renommage de dossier");
        if (!check.approved) return;
        const list = getAllDossiers();
        const found = list.find((d) => d.id === active.id);
        if (found) {
          found.title = check.text;
          saveAllDossiers(list);
          window.BegiUI?.toast("Dossier renommé.", "success");
          render();
        }
      });

      container.querySelector("#deleteDossierBtn")?.addEventListener("click", () => {
        if (!window.confirm(`Supprimer le dossier « ${active.title} » et ses notes locales ?`)) return;
        const list = getAllDossiers().filter((d) => d.id !== active.id);
        saveAllDossiers(list);
        activeDossierId = list[0]?.id || null;
        window.BegiUI?.toast("Dossier supprimé.", "info");
        render();
      });

      const exportMenuBtn = container.querySelector("#dossierExportMenuBtn");
      const exportMenu = container.querySelector("#dossierExportMenu");
      exportMenuBtn?.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (!exportMenu) return;
        const open = exportMenu.hidden;
        exportMenu.hidden = !open;
        exportMenuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });

      container.querySelector("#draftDossierOllamaBtn")?.addEventListener("click", async (ev) => {
        const btn = ev.currentTarget;
        if (!window.BegiOllama) return;
        const ok = await persistNotesSafe(true);
        if (!ok) return;
        const list = getAllDossiers();
        const found = list.find((d) => d.id === active.id);
        if (!found) return;
        btn.disabled = true;
        btn.textContent = "⏳ Rédaction Ollama en cours...";
        try {
          const edition = window.BegiAuth?.getCurrentUser()?.edition || window.BEGIBERDE_CONFIG?.edition || "citoyen";
          const res = await window.BegiOllama.draftDossierReport(found, edition);
          found.aiDraft = { text: res.text, model: res.model, generatedAt: res.generatedAt };
          saveAllDossiers(list);
          window.BegiUI?.toast(`Rapport rédigé par Ollama (${res.model}) avec traçabilité des liens sources.`, "success");
          render();
        } catch (err) {
          window.BegiUI?.toast("Ollama : " + err.message, "warning");
          btn.disabled = false;
          btn.textContent = "🤖 Rédiger rapport";
        }
      });

      container.querySelector("#clearDossierAiBtn")?.addEventListener("click", () => {
        const list = getAllDossiers();
        const found = list.find((d) => d.id === active.id);
        if (found) {
          delete found.aiDraft;
          saveAllDossiers(list);
          render();
        }
      });

      container.querySelector("#speakDossierReportBtn")?.addEventListener("click", () => {
        if (active.aiDraft?.text) {
          window.BegiApp?.speakText(`Rapport BegiBerde, dossier ${active.title}. ${active.aiDraft.text.replace(/\[\d+\]/g, "")}`);
          return;
        }
        const itemsText = active.items.length
          ? " Fiches rattachées : " + active.items.map((it, idx) => `Fiche ${idx + 1} : ${it.title}.`).join(" ")
          : "";
        window.BegiApp?.speakText(`Rapport BegiBerde, dossier ${active.title}. Notes : ${active.notes || "Aucune note."}.${itemsText}`);
      });

      container.querySelector("#dictateDossierNotesBtn")?.addEventListener("click", () => {
        window.BegiOpsTools?.startVoiceDictation((txt) => {
          const ta = container.querySelector("#dossierNotesInput");
          if (ta) {
            ta.value = (ta.value ? ta.value + "\n" : "") + txt;
            ta.dispatchEvent(new Event("input"));
          }
        });
      });

      container.querySelector("#exportDossierHtmlBtn")?.addEventListener("click", async () => {
        if (exportMenu) exportMenu.hidden = true;
        const ok = await persistNotesSafe(true);
        if (!ok) return;
        const slug = active.title.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 32);
        await saveTextToLocalFolder(`BegiBerde_Rapport_${slug}.html`, buildReportHtml(active));
      });

      container.querySelector("#printDossierPdfBtn")?.addEventListener("click", async () => {
        if (exportMenu) exportMenu.hidden = true;
        const ok = await persistNotesSafe(true);
        if (!ok) return;
        const w = window.open("", "_blank");
        if (!w) return window.BegiUI?.toast("Autorisez les fenêtres pop-up pour générer le PDF.", "warning");
        w.document.write(buildReportHtml(active));
        w.document.close();
        w.focus();
        setTimeout(() => w.print(), 300);
      });

      container.querySelectorAll("[data-rm-item]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const list = getAllDossiers();
          const found = list.find((d) => d.id === active.id);
          if (found) {
            found.items = found.items.filter((i) => i.id !== btn.dataset.rmItem);
            saveAllDossiers(list);
            render();
          }
        });
      });
    }
  }

  function escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  return {
    render,
    addItemToActiveDossier,
    getAllDossiers,
    importDossiers
  };
})();

/**
 * BegiBerde — Module de rédaction IA locale via Ollama (Llama 3 par défaut)
 * - 100 % local (http://127.0.0.1:11434) : aucune donnée confidentielle envoyée vers un cloud externe
 * - Garde-fou anti-hallucination strict :
 *   * Seules les fiches OSINT réellement fournies avec URL HTTP/HTTPS cliquable sont transmises
 *   * Consigne système explicite interdisant d'inventer faits, chiffres, dates, lieux ou URLs
 *   * Température basse (0.2) pour une fidélité factuelle maximale
 *   * Traçabilité systématique par références [1], [2]... + tableau des sources cliquables vérifiées
 * - Cloisonnement strict : en édition Citoyen, aucune fiche opérationnelle n'est jamais transmise à Ollama
 * - Repli gracieux : pour les utilisateurs sans Ollama installé, les exports structurés restent 100 % fonctionnels
 */

window.BegiOllama = (() => {
  const CFG_KEY = "begiberde_ollama_cfg_v1";
  const DEFAULT_CFG = {
    endpoint: "http://127.0.0.1:11434",
    model: "llama3:latest"
  };

  let cachedModels = [];
  let lastOnline = null;
  let lastError = "";

  function getConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(CFG_KEY) || "null");
      return {
        endpoint: (saved?.endpoint || DEFAULT_CFG.endpoint).replace(/\/+$/, ""),
        model: saved?.model || DEFAULT_CFG.model
      };
    } catch {
      return { ...DEFAULT_CFG };
    }
  }

  function saveConfig(cfg) {
    const clean = {
      endpoint: String(cfg?.endpoint || DEFAULT_CFG.endpoint).trim().replace(/\/+$/, ""),
      model: String(cfg?.model || DEFAULT_CFG.model).trim() || DEFAULT_CFG.model
    };
    localStorage.setItem(CFG_KEY, JSON.stringify(clean));
    return clean;
  }

  function isValidHttpUrl(url) {
    return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(String(url || "").trim());
  }

  function sanitizeVerifiedItems(items, edition) {
    return (Array.isArray(items) ? items : []).filter((it) => {
      if (!it || !isValidHttpUrl(it.url)) return false;
      if (edition !== "operationnel" && (it.category === "activisme" || it.visibility === "operationnel")) {
        return false;
      }
      return true;
    });
  }

  async function checkConnection() {
    const cfg = getConfig();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      const resp = await fetch(`${cfg.endpoint}/api/tags`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      cachedModels = (data.models || []).map((m) => m.name).filter(Boolean);
      lastOnline = true;
      lastError = "";

      // Sélectionner automatiquement une variante Llama 3 installée si le modèle configuré n'est pas trouvé exactement
      if (cachedModels.length && !cachedModels.includes(cfg.model)) {
        const llama3Match = cachedModels.find((m) => /^llama3/i.test(m));
        if (llama3Match) {
          saveConfig({ ...cfg, model: llama3Match });
        }
      }
      return { online: true, models: cachedModels, model: getConfig().model, endpoint: cfg.endpoint };
    } catch (err) {
      lastOnline = false;
      lastError = err?.name === "AbortError"
        ? "Délai dépassé (Ollama non démarré ?)"
        : "Connexion bloquée ou Ollama arrêté (vérifiez qu'Ollama tourne et que OLLAMA_ORIGINS=* est configuré)";
      return { online: false, models: [], model: cfg.model, endpoint: cfg.endpoint, error: lastError };
    }
  }

  function buildSourcesBlock(verifiedItems) {
    return verifiedItems.map((it, idx) => {
      const loc = it.geo?.departement || it.geo?.region || it.geo?.pays || "France / International";
      const cat = it.tactical_type || it.category || "osint";
      return (
        `[${idx + 1}] DATE: ${it.date || "non précisée"} | CATÉGORIE: ${cat} | ZONE: ${loc} | SOURCE: ${it.source || "OSINT"}\n` +
        `TITRE: ${it.title_fr || it.title || ""}\n` +
        `RÉSUMÉ: ${it.summary_fr || it.summary || ""}\n` +
        `URL: ${it.url}`
      );
    }).join("\n\n");
  }

  async function callOllama(systemPrompt, userPrompt) {
    const cfg = getConfig();
    const body = {
      model: cfg.model,
      stream: false,
      options: {
        temperature: 0.2,
        top_p: 0.9,
        num_predict: 1400
      },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ]
    };

    const resp = await fetch(`${cfg.endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      throw new Error(`Ollama HTTP ${resp.status}${txt ? " : " + txt.slice(0, 120) : ""}`);
    }
    const data = await resp.json();
    const content = data?.message?.content || data?.response || "";
    if (!content.trim()) {
      throw new Error("Réponse vide renvoyée par Ollama.");
    }
    return {
      text: content.trim(),
      model: data.model || cfg.model,
      generatedAt: new Date().toISOString()
    };
  }

  const STRICT_SYSTEM_PROMPT = [
    "Tu es le rédacteur officiel de la plateforme de veille écologique OSINT BegiBerde.",
    "RÈGLES ABSOLUES ANTI-HALLUCINATION :",
    "1. Tu rédiges UNIQUEMENT en français clair, sobre, factuel et journalistique.",
    "2. Tu dois t'appuyer EXCLUSIVEMENT sur les fiches sources numérotées [1], [2], ... fournies dans le message utilisateur.",
    "3. Il est STRICTEMENT INTERDIT d'inventer un fait, un chiffre, une date, un lieu, un nom ou une URL qui ne figure pas dans les sources fournies.",
    "4. Chaque fait ou affirmation que tu écris DOIT citer entre crochets le numéro de sa source exacte (ex: [1], [3]).",
    "5. Si une information manque dans les sources, ne spécule jamais.",
    "6. Respect absolu de l'Article 3 de la Charte BegiBerde : ne mentionne jamais de position temps réel de forces de l'ordre ou de secours."
  ].join("\n");

  async function draftNewsletter(items, edition, zoneLabel = "Monde entier") {
    const verified = sanitizeVerifiedItems(items, edition).slice(0, 18);
    if (!verified.length) {
      throw new Error("Aucune fiche OSINT vérifiée avec lien cliquable disponible pour rédiger la newsletter.");
    }
    const todayFr = new Date().toLocaleDateString("fr-FR", {
      weekday: "long", year: "numeric", month: "long", day: "numeric"
    });
    const userPrompt = [
      `Rédige le bulletin d'information (Newsletter BegiBerde — Édition ${edition === "operationnel" ? "Opérationnelle" : "Citoyen"}) du ${todayFr} pour la zone : ${zoneLabel}.`,
      "Structure attendue :",
      "- Un titre éditorial concis",
      "- Un éditorial d'introduction (3 à 4 phrases résumant les tendances réelles des fiches ci-dessous)",
      "- Des rubriques claires regroupant les faits par thème (Atteintes & Biodiversité, Initiatives positives, Vérifications / Fact-check" +
        (edition === "operationnel" ? ", et Veille Opérationnelle / Risques" : "") + ")",
      "- Pour chaque fait rédigé, indique la référence [n] correspondant exactement à la source ci-dessous.",
      "- Une brève conclusion de veille (2 phrases).",
      "",
      "SOURCES OSINT VÉRIFIÉES UNIQUEMENT :",
      buildSourcesBlock(verified)
    ].join("\n");

    const res = await callOllama(STRICT_SYSTEM_PROMPT, userPrompt);
    if (window.SafetyGuard) {
      const check = window.SafetyGuard.analyze(res.text, "rédaction Ollama newsletter");
      if (!check.allowed) {
        throw new Error("Texte bloqué par le garde-fou éthique safety_guard.js.");
      }
    }
    return { ...res, sources: verified };
  }

  async function draftDossierReport(dossier, edition) {
    const verified = sanitizeVerifiedItems(dossier?.items || [], edition);
    const notes = String(dossier?.notes || "").trim();
    if (!verified.length && !notes) {
      throw new Error("Ajoutez au moins une fiche OSINT cliquable (ou des notes) au dossier avant de lancer la rédaction Ollama.");
    }
    const userPrompt = [
      `Rédige un rapport de synthèse structuré et professionnel pour le dossier BegiBerde intitulé : « ${dossier?.title || "Dossier de veille"} ».`,
      `Édition : ${edition === "operationnel" ? "Opérationnelle (OSINT)" : "Citoyen"}.`,
      "Structure attendue :",
      "1. Objet et synthèse exécutive (4 à 5 lignes)",
      "2. Faits établis et chronologie issus exclusivement des sources fournies (en citant [1], [2]...)",
      "3. Points de vigilance / enjeux environnementaux identifiés dans les sources",
      "4. Recommandations de suivi (sans rien inventer hors des sources)",
      "",
      notes ? `NOTES DE L'ANALYSTE :\n${notes}\n` : "",
      verified.length ? `SOURCES OSINT VÉRIFIÉES DU DOSSIER :\n${buildSourcesBlock(verified)}` : "Aucune fiche rattachée : appuie-toi uniquement sur les notes ci-dessus."
    ].join("\n");

    const res = await callOllama(STRICT_SYSTEM_PROMPT, userPrompt);
    if (window.SafetyGuard) {
      const check = window.SafetyGuard.analyze(res.text, "rédaction Ollama rapport");
      if (!check.allowed) {
        throw new Error("Rapport bloqué par le garde-fou éthique safety_guard.js.");
      }
    }
    return { ...res, sources: verified };
  }

  // Transforme le texte rédigé par Ollama en HTML propre avec liens cliquables directs sur les [1], [2]...
  function formatAiTextToHtml(text, verifiedSources = []) {
    const escaped = String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

    const withLinks = escaped.replace(/\[(\d+)\]/g, (match, numStr) => {
      const idx = Number(numStr) - 1;
      const src = verifiedSources[idx];
      if (src && isValidHttpUrl(src.url)) {
        const safeUrl = src.url.replace(/"/g, "&quot;");
        const safeTitle = (src.source || src.title_fr || src.title || "Source").replace(/"/g, "&quot;");
        return `<a href="${safeUrl}" target="_blank" rel="noopener" title="${safeTitle}" style="color:#0284C7;font-weight:700;">[${numStr} ↗]</a>`;
      }
      return match;
    });

    return withLinks
      .split(/\n{2,}/)
      .map((para) => `<p style="margin:0 0 10px;">${para.replace(/\n/g, "<br>")}</p>`)
      .join("");
  }

  function openConfigModal(onUpdated) {
    const existing = document.getElementById("ollamaConfigModal");
    if (existing) existing.remove();

    const cfg = getConfig();
    const modal = document.createElement("div");
    modal.id = "ollamaConfigModal";
    modal.className = "modal-backdrop open";
    modal.innerHTML = `
      <div class="modal-card" style="max-width:600px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">IA LOCALE • ZERO CLOUD • ANTI-HALLUCINATION</span>
            <h2>Configuration Ollama (Llama 3)</h2>
          </div>
          <button type="button" class="btn-icon" id="closeOllamaModalBtn" aria-label="Fermer">✕</button>
        </div>
        <div class="modal-body">
          <div id="ollamaStatusBanner" class="alert-box alert-info small">Vérification de la connexion locale à Ollama...</div>
          <form id="ollamaCfgForm" class="stack-form">
            <div class="form-group">
              <label for="ollamaEndpointInput">Adresse locale Ollama</label>
              <input type="text" id="ollamaEndpointInput" value="${escapeHtml(cfg.endpoint)}" required>
            </div>
            <div class="form-group">
              <label for="ollamaModelInput">Modèle Ollama (ex : llama3, llama3:latest, llama3.2)</label>
              <input type="text" id="ollamaModelInput" value="${escapeHtml(cfg.model)}" list="ollamaModelList" required>
              <datalist id="ollamaModelList"></datalist>
            </div>
            <div class="btn-row">
              <button type="submit" class="btn btn-sm btn-emerald">Enregistrer</button>
              <button type="button" id="testOllamaBtn" class="btn btn-sm btn-cyan">🔄 Tester la connexion</button>
            </div>
          </form>
          <div class="eco-callout small" style="margin-top:12px;">
            <strong>Espace disque requis (installation locale sur l'ordinateur) :</strong> environ <strong>5,5 à 6 Go</strong> au total (≈ 0,8 Go pour l'application Ollama + <strong>4,7 Go</strong> pour le modèle <code>llama3:latest</code> ; 8 Go de RAM recommandés).<br>
            <span>(Ollama Llama 3 est une intelligence artificielle qui fonctionne en local sur votre ordinateur et qui n'alimente aucun serveur.)</span><br>
            <strong>Note Windows / Navigateur :</strong> Exécutez une fois <code>scripts/configurer_ollama.ps1</code> (définit <code>OLLAMA_ORIGINS=*</code>). Sans Ollama, toutes les fonctions de veille restent 100 % opérationnelles.
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelector("#closeOllamaModalBtn").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });

    async function refreshStatus() {
      const banner = modal.querySelector("#ollamaStatusBanner");
      const dl = modal.querySelector("#ollamaModelList");
      banner.className = "alert-box alert-info small";
      banner.textContent = "Test de connexion à " + getConfig().endpoint + "...";
      const res = await checkConnection();
      if (res.online) {
        banner.className = "alert-box alert-success small";
        banner.innerHTML = `✅ <strong>Ollama connecté localement</strong> (${escapeHtml(res.endpoint)}) • Modèles détectés : <code>${res.models.length ? res.models.map(escapeHtml).join(", ") : "aucun modèle téléchargé"}</code>`;
        dl.innerHTML = res.models.map((m) => `<option value="${escapeHtml(m)}"></option>`).join("");
        modal.querySelector("#ollamaModelInput").value = res.model;
      } else {
        banner.className = "alert-box alert-danger small";
        banner.innerHTML = `⚠️ <strong>Ollama non joignable :</strong> ${escapeHtml(res.error || "Service indisponible")}`;
      }
      if (typeof onUpdated === "function") onUpdated(res);
    }

    modal.querySelector("#ollamaCfgForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      saveConfig({
        endpoint: modal.querySelector("#ollamaEndpointInput").value,
        model: modal.querySelector("#ollamaModelInput").value
      });
      window.BegiUI?.toast("Configuration Ollama enregistrée.", "success");
      await refreshStatus();
    });
    modal.querySelector("#testOllamaBtn").addEventListener("click", async () => {
      saveConfig({
        endpoint: modal.querySelector("#ollamaEndpointInput").value,
        model: modal.querySelector("#ollamaModelInput").value
      });
      await refreshStatus();
    });

    refreshStatus();
  }

  function escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  return {
    getConfig,
    saveConfig,
    checkConnection,
    draftNewsletter,
    draftDossierReport,
    formatAiTextToHtml,
    openConfigModal,
    isValidHttpUrl,
    getLastStatus: () => ({ online: lastOnline, models: cachedModels, error: lastError, ...getConfig() })
  };
})();

/**
 * BegiBerde — Onglet 7 : Idées reçues (Base scientifique mensuelle peer-reviewed)
 * - Sources évaluées par les pairs (OpenAlex, Europe PMC, PLOS, arXiv, Nature Open Access, GIEC)
 * - DOI cliquable, auteurs, revue, année
 * - Traduction automatique vers le français (pré-traduction hors-ligne + traduction live optionnelle)
 * - Lecture audio Web Speech API
 */

window.BegiScience = (() => {
  let scienceItems = [];
  let showOriginalLang = {};

  async function load() {
    try {
      const resp = await fetch("data/idees_recues.json?t=" + Date.now());
      if (resp.ok) {
        const json = await resp.json();
        scienceItems = json.items || [];
      }
    } catch {
      // Cache SW en mode hors-ligne
    }
    return scienceItems;
  }

  async function translateLiveToFrench(text) {
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 480))}&langpair=en|fr`;
      const r = await fetch(url);
      if (!r.ok) return null;
      const d = await r.json();
      return d?.responseData?.translatedText || null;
    } catch {
      return null;
    }
  }

  function render() {
    const container = document.getElementById("tab-idees");
    if (!container) return;

    if (!scienceItems.length) {
      container.innerHTML = `<div class="panel-section"><p class="muted">Chargement de la base scientifique peer-reviewed...</p></div>`;
      return;
    }

    container.innerHTML = `
      <div class="panel-section">
        <div class="section-header-row">
          <h3>Idées reçues & Consensus scientifique</h3>
          <span class="badge badge-sky">Peer-Reviewed • Mensuel</span>
        </div>
        <p class="muted small">Sources exclusivement évaluées par les pairs : OpenAlex, Europe PMC, PLOS, arXiv, Nature Open Access et GIEC.</p>

        <div class="cards-stack">
          ${scienceItems.map((item) => {
            const isOrig = Boolean(showOriginalLang[item.id]);
            const bodyText = isOrig ? item.abstract_en : (item.abstract_fr || item.abstract_en);
            return `
              <article class="card border-idees">
                <div class="card-meta">
                  <span class="badge badge-sky">${escapeHtml(item.journal)} (${item.year})</span>
                  <span>Mois : ${escapeHtml(item.month)}</span>
                </div>
                <div class="myth-box"><strong>Idée reçue :</strong> ${escapeHtml(item.myth)}</div>
                <h4 class="sky-text">${escapeHtml(item.consensus_title)}</h4>
                <div class="muted small" style="margin-bottom:6px;">
                  <strong>Auteurs :</strong> ${escapeHtml(item.authors)}<br>
                  <strong>DOI :</strong> <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${escapeHtml(item.doi)}</a>
                </div>
                <p id="sci-text-${item.id}">${escapeHtml(bodyText)}</p>
                ${item.takeaways?.length ? `
                  <ul class="takeaway-list">
                    ${item.takeaways.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}
                  </ul>
                ` : ""}
                <div class="btn-row">
                  <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener" class="btn btn-xs btn-secondary">🔗 Étude DOI</a>
                  <button type="button" class="btn btn-xs btn-secondary" data-sci-lang="${item.id}">
                    ${isOrig ? "🇫🇷 Afficher en français" : "🇬🇧 Voir version originale"}
                  </button>
                  <button type="button" class="btn btn-xs btn-secondary" data-sci-live-tr="${item.id}">🌐 Retraduire</button>
                  <button type="button" class="btn btn-xs btn-secondary" data-sci-speak="${item.id}">🔊 Écouter</button>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      </div>
    `;

    container.querySelectorAll("[data-sci-lang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.sciLang;
        showOriginalLang[id] = !showOriginalLang[id];
        render();
      });
    });

    container.querySelectorAll("[data-sci-live-tr]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = scienceItems.find((s) => s.id === btn.dataset.sciLiveTr);
        if (!item) return;
        btn.disabled = true;
        btn.textContent = "Traduction...";
        const translated = await translateLiveToFrench(item.abstract_en || item.original_title);
        if (translated) {
          item.abstract_fr = translated;
          showOriginalLang[item.id] = false;
          window.BegiUI?.toast("Traduction française mise à jour.", "success");
        } else {
          window.BegiUI?.toast("Traduction locale pré-embarquée conservée (mode hors-ligne).", "info");
        }
        render();
      });
    });

    container.querySelectorAll("[data-sci-speak]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = scienceItems.find((s) => s.id === btn.dataset.sciSpeak);
        if (!item) return;
        const speech = `Idée reçue : ${item.myth}. Ce que dit la science : ${item.consensus_title}. ${item.abstract_fr || item.abstract_en}`;
        window.BegiApp?.speakText(speech);
      });
    });
  }

  function getItems() {
    return scienceItems;
  }

  function escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  return {
    load,
    render,
    getItems,
    translateLiveToFrench
  };
})();

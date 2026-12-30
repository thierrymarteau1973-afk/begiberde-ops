/**
 * BegiBerde — Recherche et Archives OSINT (Raccourci H)
 * - Interroge data/archives_osint.json
 * - Double grille calendaire (Date de début / Date de fin)
 * - Thématiques filtrées selon le rôle (Citoyen vs Opérationnel)
 * - Mot-clé libre contrôlé par safety_guard.js
 */

window.BegiSearch = (() => {
  let archiveRecords = [];

  async function loadArchives() {
    try {
      const resp = await fetch("data/archives_osint.json?t=" + Date.now());
      if (resp.ok) {
        const json = await resp.json();
        archiveRecords = json.records || [];
      }
    } catch {
      // Cache SW prendra le relais si hors-ligne
    }
    return archiveRecords;
  }

  function openModal(edition) {
    const existing = document.getElementById("searchArchivesModal");
    if (existing) existing.remove();

    const isOps = edition === "operationnel";
    const toLocalIso = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const todayDate = new Date();
    const defaultEndDate = toLocalIso(todayDate);
    const defaultStartDate = "2010-01-01";
    const modal = document.createElement("div");
    modal.id = "searchArchivesModal";
    modal.className = "modal-backdrop open";
    modal.innerHTML = `
      <div class="modal-card" style="max-width: 820px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">RECHERCHE & ARCHIVES • H / CTRL+K</span>
            <h2>Archives OSINT BegiBerde</h2>
          </div>
          <button type="button" class="btn-icon" id="closeSearchModalBtn" aria-label="Fermer">✕</button>
        </div>
        <div class="modal-body">
          <div class="btn-row" style="margin-top:0;margin-bottom:10px;">
            <button type="button" id="archSwitchToSpotlightBtn" class="btn btn-sm btn-secondary">⚡ Recherche rapide <kbd>Ctrl+K</kbd></button>
            <button type="button" class="btn btn-sm btn-cyan" disabled aria-current="page">📚 Archives complètes <kbd>H</kbd></button>
          </div>
          <form id="archiveSearchForm" class="search-grid">
            <div class="form-group">
              <label for="archStartDate">Date de début (dès 2010)</label>
              <input type="date" id="archStartDate" min="2010-01-01" max="${defaultEndDate}" value="${defaultStartDate}">
            </div>
            <div class="form-group">
              <label for="archEndDate">Date de fin (automatique)</label>
              <input type="date" id="archEndDate" min="2010-01-01" max="${defaultEndDate}" value="${defaultEndDate}">
            </div>
            <div class="form-group">
              <label for="archCategory">Thématique</label>
              <select id="archCategory">
                <option value="all">Toutes les thématiques autorisées</option>
                <option value="atteintes">Atteintes au climat</option>
                <option value="initiatives">Initiatives</option>
                <option value="fakenews">Fake news & Désinformation</option>
                <option value="idees_recues">Idées reçues scientifiques</option>
                ${isOps ? '<option value="activisme">Activisme, Sabotages & Risques (Opérationnel)</option>' : ""}
              </select>
            </div>
            <div class="form-group" style="grid-column: 1 / -1;">
              <label for="archKeyword">Mot-clé libre (filtré par safety_guard.js)</label>
              <div class="inline-form">
                <input type="text" id="archKeyword" placeholder="Ex : Adour, bocage, GIEC, albédo, nitrates...">
                <button type="submit" class="btn btn-primary">Rechercher</button>
              </div>
            </div>
          </form>

          <div id="archiveResults" class="archive-results"></div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector("#closeSearchModalBtn").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    modal.querySelector("#archSwitchToSpotlightBtn")?.addEventListener("click", () => {
      close();
      document.getElementById("btnSpotlightSearch")?.click();
    });

    const runSearch = async (e) => {
      if (e) e.preventDefault();
      const start = modal.querySelector("#archStartDate").value;
      const end = modal.querySelector("#archEndDate").value;
      const cat = modal.querySelector("#archCategory").value;
      const kwRaw = modal.querySelector("#archKeyword").value.trim();

      let kw = kwRaw;
      if (kwRaw) {
        const check = await window.SafetyGuard.inspectAndEnforce(kwRaw, "recherche dans les archives");
        if (!check.approved) return;
        kw = check.text.toLowerCase();
      }

      if (!archiveRecords.length) await loadArchives();

      const filtered = archiveRecords.filter((rec) => {
        if (!isOps && (rec.visibility === "operationnel" || rec.category === "activisme")) {
          return false;
        }
        if (cat !== "all" && rec.category !== cat) return false;
        if (start && rec.date < start) return false;
        if (end && rec.date > end) return false;
        if (kw) {
          const hay = `${rec.title} ${rec.summary} ${rec.source} ${(rec.tags || []).join(" ")} ${rec.geo?.departement || ""}`.toLowerCase();
          return hay.includes(kw);
        }
        return true;
      });

      const resEl = modal.querySelector("#archiveResults");
      if (!filtered.length) {
        resEl.innerHTML = `<p class="muted">Aucune archive ne correspond à vos critères sur cette période.</p>`;
        return;
      }

      resEl.innerHTML = `
        <div class="muted small" style="margin-bottom:8px;">${filtered.length} archive(s) trouvée(s)</div>
        ${filtered.map((r) => `
          <article class="card archive-card border-${r.category}">
            <div class="card-meta">
              <span class="badge badge-${r.category}">${labelCat(r.category)}</span>
              <span>${escapeHtml(r.date)} • ${escapeHtml(r.source)}</span>
            </div>
            <h4>${escapeHtml(r.title)}</h4>
            <p>${escapeHtml(r.summary)}</p>
            <div class="btn-row">
              <a href="${escapeHtml(r.url)}" target="_blank" rel="noopener" class="btn btn-xs btn-secondary">🔗 Source</a>
              ${r.lat ? `<button type="button" class="btn btn-xs btn-secondary" data-focus-lat="${r.lat}" data-focus-lng="${r.lng}">🗺️ Voir sur la carte</button>` : ""}
              <button type="button" class="btn btn-xs btn-secondary" data-speak-arch="${escapeHtml(r.title + ". " + r.summary)}">🔊 Lire</button>
            </div>
          </article>
        `).join("")}
      `;

      resEl.querySelectorAll("[data-focus-lat]").forEach((b) => {
        b.addEventListener("click", () => {
          window.BegiApp?.focusCoordinates(Number(b.dataset.focusLat), Number(b.dataset.focusLng), 10);
          close();
        });
      });

      resEl.querySelectorAll("[data-speak-arch]").forEach((b) => {
        b.addEventListener("click", () => window.BegiApp?.speakText(b.dataset.speakArch));
      });
    };

    modal.querySelector("#archiveSearchForm").addEventListener("submit", runSearch);
    runSearch();
  }

  function labelCat(cat) {
    const map = {
      atteintes: "Atteinte climat",
      initiatives: "Initiative",
      fakenews: "Fake news",
      idees_recues: "Science",
      activisme: "Opérationnel"
    };
    return map[cat] || cat;
  }

  function escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  return {
    loadArchives,
    openModal
  };
})();

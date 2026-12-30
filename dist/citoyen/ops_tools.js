/**
 * BegiBerde — Module Ops & Ergonomie Avancée (ops_tools.js)
 * Fonctionnalités :
 * - Export de la cartographie (PNG, PDF/HTML, Document Word .doc, ou insertion dans un dossier choisi via File System Access API)
 * - Export SIG (GeoJSON pour QGIS, CSV pour Excel) et Fiche de synthèse 1 page horodatée avec empreinte SHA-256
 * - Journal d'audit local des exports (traçabilité Ops)
 * - Cotation de fiabilité des sources OSINT (A / B / C) & dédoublonnage
 * - Recherche instantanée globale Ctrl+K (Spotlight) avec dictée vocale (SpeechRecognition)
 * - Zones favorites en 1 clic & Briefing du matin express
 */

window.BegiOpsTools = (() => {
  const AUDIT_KEY = "begiberde_export_audit_v1";
  const FAV_ZONES_KEY = "begiberde_fav_zones_v1";
  const CUSTOM_URLS_PREFIX = "begiberde_ops_custom_urls_";

  function customUrlsKey() {
    const email = (window.BegiAuth?.getCurrentUser()?.email || "ops").toLowerCase();
    return CUSTOM_URLS_PREFIX + email;
  }

  function getCustomSources() {
    try { return JSON.parse(localStorage.getItem(customUrlsKey()) || "[]"); } catch { return []; }
  }

  function saveCustomSources(list) {
    localStorage.setItem(customUrlsKey(), JSON.stringify(list));
  }

  function openCustomSourcesModal() {
    const existing = document.getElementById("customSourcesModal");
    if (existing) existing.remove();
    const modal = document.createElement("div");
    modal.id = "customSourcesModal";
    modal.className = "modal-backdrop open";

    function renderBody() {
      const list = getCustomSources();
      modal.innerHTML = `
        <div class="modal-card" style="max-width:720px;">
          <div class="modal-header">
            <div>
              <span class="badge badge-danger">VEILLE PERSONNALISÉE • OPS UNIQUEMENT</span>
              <h2>Sources & URLs ajoutées par l'utilisateur Ops</h2>
            </div>
            <button type="button" class="btn-icon" id="closeCustSrcBtn">✕</button>
          </div>
          <div class="modal-body">
            <p class="small muted">Ajoutez vos propres sites web ou flux RSS identifiés hors circuit standard. Chaque ajout est validé (<code>https://</code>) et contrôlé par <code>safety_guard.js</code>.</p>
            <form id="addCustSrcForm" class="stack-form" style="margin-bottom:14px;">
              <div class="form-row">
                <input type="text" id="custSrcName" placeholder="Nom de la source (ex: Préfecture 64 — Arrêtés)" required>
                <input type="url" id="custSrcUrl" placeholder="https://www.exemple.gouv.fr/rss.xml" required>
              </div>
              <div class="form-row">
                <select id="custSrcCategory">
                  <option value="activisme">Activisme, Sabotages & Risques (Ops)</option>
                  <option value="atteintes">Atteintes au climat & biodiversité</option>
                  <option value="initiatives">Initiatives</option>
                  <option value="fakenews">Fake news & Désinformation</option>
                </select>
                <select id="custSrcGrade">
                  <option value="A">Fiabilité A — Institutionnel / Officiel</option>
                  <option value="B">Fiabilité B — Presse / Observatoire</option>
                  <option value="C">Fiabilité C — Source ouverte à recouper</option>
                </select>
              </div>
              <div class="btn-row">
                <button type="submit" class="btn btn-sm btn-emerald">➕ Ajouter au circuit de veille Ops</button>
                <button type="button" id="exportCustSourcesBtn" class="btn btn-sm btn-secondary">⬇ Exporter custom_sources.json (collect_osint.py)</button>
              </div>
            </form>

            <h4>Sources personnalisées actives (${list.length})</h4>
            <ul class="compact-list">
              ${list.length ? list.map((s) => `
                <li>
                  <div>
                    <span class="badge badge-cyan">${escapeHtml(s.grade)}</span>
                    <strong>${escapeHtml(s.name)}</strong>
                    <span class="muted small">(${escapeHtml(s.category)})</span><br>
                    <a href="${escapeHtml(s.url)}" target="_blank" rel="noopener" class="small">${escapeHtml(s.url)} ↗</a>
                  </div>
                  <button type="button" class="btn-link danger-text" data-del-src="${s.id}">Supprimer</button>
                </li>
              `).join("") : `<li class="muted small">Aucune URL personnalisée ajoutée pour l'instant.</li>`}
            </ul>
          </div>
        </div>
      `;

      const close = () => modal.remove();
      modal.querySelector("#closeCustSrcBtn").addEventListener("click", close);

      modal.querySelector("#addCustSrcForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = modal.querySelector("#custSrcName").value.trim();
        const url = modal.querySelector("#custSrcUrl").value.trim();
        const category = modal.querySelector("#custSrcCategory").value;
        const grade = modal.querySelector("#custSrcGrade").value;
        if (!/^https?:\/\//i.test(url)) {
          return window.BegiUI?.toast("L'URL doit commencer par https:// ou http://", "danger");
        }
        const check = await window.SafetyGuard.inspectAndEnforce(`${name} ${url}`, "ajout d'URL de veille Ops");
        if (!check.approved) return;

        const cur = getCustomSources();
        cur.unshift({
          id: "csrc-" + Date.now(),
          name,
          url,
          category,
          grade,
          addedAt: new Date().toISOString().slice(0, 10)
        });
        saveCustomSources(cur);
        window.BegiUI?.toast(`Source « ${name} » ajoutée à votre circuit de veille Ops.`, "success");
        renderBody();
      });

      modal.querySelector("#exportCustSourcesBtn").addEventListener("click", async () => {
        const cur = getCustomSources();
        const payload = {
          generated_at: new Date().toISOString(),
          note: "Placez ce fichier dans data/custom_sources.json pour que scripts/collect_osint.py l'intègre automatiquement.",
          sources: cur
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
        await saveBlobToChosenDocument(blob, "custom_sources.json", "Sources personnalisées BegiBerde", ".json", "application/json");
      });

      modal.querySelectorAll("[data-del-src]").forEach((b) => {
        b.addEventListener("click", () => {
          saveCustomSources(getCustomSources().filter((x) => x.id !== b.dataset.delSrc));
          renderBody();
        });
      });
    }

    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
    renderBody();
  }

  const DEFAULT_FAV_ZONES = [
    { id: "fav-monde", label: "🌍 Monde", filters: { continent: "", pays: "", region: "", departement: "" } },
    { id: "fav-64", label: "📍 Pyrénées-Atlantiques (64)", filters: { continent: "Europe", pays: "France", region: "Nouvelle-Aquitaine", departement: "Pyrénées-Atlantiques (64)" } },
    { id: "fav-naq", label: "🗺️ Nouvelle-Aquitaine", filters: { continent: "Europe", pays: "France", region: "Nouvelle-Aquitaine", departement: "" } }
  ];

  // Cotation automatique de fiabilité OSINT (A / B / C)
  function getSourceReliability(item) {
    if (item.source_reliability) return item.source_reliability;
    const src = (item.source || "").toLowerCase();
    if (/ofb|préfecture|prefecture|parquet|ministère|ministere|ademe|agence de l'eau|copernicus|giec|ipcc|europol|unep|nature|plos|eaufrance|dreal|observatoire/.test(src)) {
      return { grade: "A", label: "Institutionnel / Scientifique", color: "#10B981" };
    }
    if (/presse|afp|science feedback|global forest|opcc|cen /.test(src)) {
      return { grade: "B", label: "Presse / Observatoire recoupé", color: "#38BDF8" };
    }
    return { grade: "C", label: "Source ouverte à recouper", color: "#F97316" };
  }

  // Dédoublonnage intelligent par titre normalisé + date
  function deduplicateItems(items) {
    const seen = new Map();
    for (const it of items) {
      const key = `${(it.title_fr || it.title || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 48)}_${it.date || ""}`;
      if (!seen.has(key)) {
        seen.set(key, it);
      }
    }
    return Array.from(seen.values());
  }

  // Empreinte SHA-256 pour intégrité des rapports/exports
  async function computeSha256Hex(text) {
    const data = new TextEncoder().encode(text);
    if (window.crypto?.subtle) {
      const buf = await window.crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "FNV-" + Math.abs(h).toString(16).padStart(8, "0");
  }

  function logExportAudit(exportType, filename, sha256, count) {
    const logs = JSON.parse(localStorage.getItem(AUDIT_KEY) || "[]");
    logs.unshift({
      at: new Date().toISOString(),
      user: window.BegiAuth?.getCurrentUser()?.email || "inconnu",
      type: exportType,
      filename,
      items_count: count,
      sha256: sha256.slice(0, 16)
    });
    localStorage.setItem(AUDIT_KEY, JSON.stringify(logs.slice(0, 100)));
  }

  function getExportAuditLogs() {
    try { return JSON.parse(localStorage.getItem(AUDIT_KEY) || "[]"); } catch { return []; }
  }

  // Sauvegarde dans un document choisi par l'utilisateur (showSaveFilePicker si supporté, sinon téléchargement classique)
  async function saveBlobToChosenDocument(blob, suggestedName, mimeDescription, extension, mimeType) {
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName,
          types: [{ description: mimeDescription, accept: { [mimeType]: [extension] } }]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        window.BegiUI?.toast(`Document enregistré : ${handle.name}`, "success");
        return handle.name;
      } catch (err) {
        if (err.name === "AbortError") return null;
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = suggestedName;
    a.click();
    URL.revokeObjectURL(a.href);
    window.BegiUI?.toast(`Document téléchargé : ${suggestedName}`, "success");
    return suggestedName;
  }

  // ---------- EXPORT DE LA CARTE (PNG / PDF / Word .doc / Dossier) ----------
  async function renderMapSnapshotDataUrl(ctxInfo) {
    const { items, bounds, center, zoom, zoneLabel, edition, showHeatmap } = ctxInfo;
    const W = 1280;
    const H = 760;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // 1. Fond obsidienne + grille cartographique
    ctx.fillStyle = "#0B1120";
    ctx.fillRect(0, 0, W, H);

    // Essayer de dessiner les tuiles Leaflet visibles si CORS autorisé
    const mapEl = document.getElementById("mapCanvas");
    const mapRect = mapEl ? mapEl.getBoundingClientRect() : null;
    let tilesDrawn = 0;

    if (mapEl && mapRect && mapRect.width > 0 && mapRect.height > 0) {
      const tilePane = mapEl.querySelector(".leaflet-tile-pane");
      const tileFilter = tilePane?.style?.filter || "none";
      const tileOpacity = tilePane?.style?.opacity ? Number(tilePane.style.opacity) : 1;
      const tileImgs = mapEl.querySelectorAll("img.leaflet-tile-loaded");
      const scaleX = W / mapRect.width;
      const scaleY = (H - 110) / mapRect.height;
      ctx.save();
      ctx.filter = tileFilter || "none";
      ctx.globalAlpha = Number.isFinite(tileOpacity) ? Math.max(0.2, Math.min(1, tileOpacity)) : 1;
      for (const img of tileImgs) {
        try {
          const r = img.getBoundingClientRect();
          const dx = (r.left - mapRect.left) * scaleX;
          const dy = 60 + (r.top - mapRect.top) * scaleY;
          const dw = r.width * scaleX;
          const dh = r.height * scaleY;
          ctx.drawImage(img, dx, dy, dw, dh);
          tilesDrawn++;
        } catch {
          // Tuile sans CORS : on bascule proprement sur le fond vectoriel sombre
        }
      }
      ctx.restore();
    }

    // Repli grille géodésique si hors-ligne ou tuiles non dessinées
    if (tilesDrawn === 0) {
      ctx.fillStyle = "#0F172A";
      ctx.fillRect(0, 60, W, H - 110);
      ctx.strokeStyle = "rgba(14, 116, 144, 0.25)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 80) {
        ctx.beginPath(); ctx.moveTo(x, 60); ctx.lineTo(x, H - 50); ctx.stroke();
      }
      for (let y = 60; y <= H - 50; y += 70) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
    }

    // Projection Mercator simple basée sur les bornes visibles de la carte
    const south = bounds?.south ?? (center.lat - 4);
    const north = bounds?.north ?? (center.lat + 4);
    const west = bounds?.west ?? (center.lng - 6);
    const east = bounds?.east ?? (center.lng + 6);

    function project(lat, lng) {
      const x = ((lng - west) / Math.max(0.0001, east - west)) * W;
      const y = 60 + ((north - lat) / Math.max(0.0001, north - south)) * (H - 110);
      return { x, y };
    }

    // Heatmap optionnelle sur le snapshot
    if (showHeatmap && edition === "operationnel") {
      for (const it of items) {
        if (typeof it.lat !== "number" || typeof it.lng !== "number") continue;
        const p = project(it.lat, it.lng);
        const rad = it.category === "activisme" ? 68 : 42;
        const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, rad);
        grad.addColorStop(0, it.category === "activisme" ? "rgba(220,38,38,0.52)" : "rgba(249,115,22,0.34)");
        grad.addColorStop(1, "rgba(220,38,38,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Dessin des marqueurs + étiquettes courtes
    for (const it of items) {
      if (typeof it.lat !== "number" || typeof it.lng !== "number") continue;
      const p = project(it.lat, it.lng);
      if (p.x < 10 || p.x > W - 10 || p.y < 70 || p.y > H - 60) continue;

      const isSabotage = edition === "operationnel" && it.category === "activisme" &&
        (it.tactical_type === "sabotage" || it.tactical_type === "ecoterrorisme");

      if (isSabotage) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 12);
        ctx.lineTo(p.x + 11, p.y + 9);
        ctx.lineTo(p.x - 11, p.y + 9);
        ctx.closePath();
        ctx.fillStyle = "#DC2626";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#FACC15";
        ctx.stroke();
      } else {
        const col = it.category === "atteintes" ? "#F97316"
          : it.category === "initiatives" ? "#10B981"
          : it.category === "fakenews" ? "#A855F7"
          : it.category === "activisme" ? "#EF4444" : "#38BDF8";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#F8FAFC";
        ctx.stroke();
      }

      // Étiquette discrète
      const label = (it.geo?.departement || it.geo?.pays || it.title_fr || "").slice(0, 26);
      ctx.font = "600 12px Segoe UI, Arial, sans-serif";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(11, 17, 32, 0.84)";
      ctx.fillRect(p.x + 13, p.y - 10, tw + 10, 19);
      ctx.fillStyle = "#F8FAFC";
      ctx.fillText(label, p.x + 18, p.y + 4);
    }

    // Bandeau titre supérieur
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(0, 0, W, 60);
    ctx.strokeStyle = "#06B6D4";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(W, 60); ctx.stroke();

    ctx.fillStyle = "#F8FAFC";
    ctx.font = "700 20px Segoe UI, Arial, sans-serif";
    ctx.fillText(`BegiBerde ${edition === "operationnel" ? "OPÉRATIONNEL" : "CITOYEN"} — Export Cartographique`, 22, 28);
    ctx.fillStyle = "#94A3B8";
    ctx.font = "500 13px Segoe UI, Arial, sans-serif";
    ctx.fillText(`Zone : ${zoneLabel} • ${items.length} point(s) OSINT • Centre : ${center.lat.toFixed(3)}, ${center.lng.toFixed(3)} (zoom ${zoom}) • ${new Date().toLocaleString("fr-FR")}`, 22, 49);

    // Bandeau pied de page (Légende + mention éthique/écoresponsable)
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(0, H - 50, W, 50);
    ctx.strokeStyle = "#334155";
    ctx.beginPath(); ctx.moveTo(0, H - 50); ctx.lineTo(W, H - 50); ctx.stroke();

    ctx.font = "600 12px Segoe UI, Arial, sans-serif";
    const legendItems = [
      { c: "#F97316", t: "Atteintes" },
      { c: "#10B981", t: "Initiatives" },
      { c: "#A855F7", t: "Fake news" },
      ...(edition === "operationnel" ? [{ c: "#EF4444", t: "Activisme" }, { c: "#DC2626", t: "▲ Sabotage/Risque" }] : [])
    ];
    let lx = 22;
    for (const lg of legendItems) {
      ctx.fillStyle = lg.c;
      ctx.fillRect(lx, H - 33, 12, 12);
      ctx.fillStyle = "#E2E8F0";
      ctx.fillText(lg.t, lx + 17, H - 22);
      lx += ctx.measureText(lg.t).width + 38;
    }
    ctx.fillStyle = "#94A3B8";
    ctx.font = "400 11px Segoe UI, Arial, sans-serif";
    ctx.fillText("OSINT uniquement — Aucune position temps réel des forces de l'ordre/secours • Limitez l'impression à l'absolue nécessité.", 22, H - 6);

    return canvas.toDataURL("image/png");
  }

  function buildExportDocumentHtml({ title, notes, mapDataUrl, items, zoneLabel, sha256, edition }) {
    const eco = window.BEGIBERDE_CONFIG?.ecoNotice || "";
    return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: Segoe UI, Arial, sans-serif; color: #0F172A; max-width: 960px; margin: 22px auto; padding: 0 20px; line-height: 1.5; }
  .eco { background: #ECFDF5; border-left: 5px solid #10B981; padding: 10px 14px; font-size: 12.5px; color: #065F46; margin-bottom: 16px; }
  .header { border-bottom: 2px solid #0B1120; padding-bottom: 8px; margin-bottom: 14px; }
  .header h1 { margin: 0 0 4px; font-size: 22px; }
  .meta { font-size: 12px; color: #475569; }
  .map-frame { width: 100%; border: 2px solid #1E293B; border-radius: 8px; margin: 12px 0 16px; display: block; }
  .notes { background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 6px; padding: 12px; margin-bottom: 16px; white-space: pre-wrap; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #0F172A; color: #F8FAFC; }
  a { color: #0284C7; word-break: break-all; }
  .hash { margin-top: 16px; font-size: 11px; color: #64748B; font-family: Consolas, monospace; }
  .speak-bar { margin: 0 0 12px; }
  .speak-btn { background: #0F172A; color: #F8FAFC; border: 1px solid #38BDF8; padding: 7px 12px; border-radius: 7px; cursor: pointer; font-weight: 600; }
  @media print { .speak-bar { display: none; } }
</style>
</head>
<body>
  <div class="eco">${escapeHtml(eco)}</div>
  <div class="speak-bar">
    <button type="button" class="speak-btn" onclick="if(speechSynthesis.speaking){speechSynthesis.cancel();}else{speechSynthesis.resume();const u=new SpeechSynthesisUtterance(document.body.innerText);u.lang='fr-FR';u.volume=0.65;u.rate=0.98;speechSynthesis.speak(u);}">🔊 Écouter / Arrêter la lecture vocale de ce document</button>
  </div>
  <div class="header">
    <h1>${escapeHtml(title)}</h1>
    <div class="meta">Édition ${edition === "operationnel" ? "Opérationnelle (Restreint)" : "Citoyen"} • Zone : ${escapeHtml(zoneLabel)} • Généré le ${new Date().toLocaleString("fr-FR")}</div>
  </div>
  ${mapDataUrl ? `<img src="${mapDataUrl}" alt="Export Cartographie BegiBerde" class="map-frame">` : ""}
  ${notes ? `<h2>Observations / Contexte</h2><div class="notes">${escapeHtml(notes)}</div>` : ""}
  <h2>Événements OSINT cartographiés (${items.length})</h2>
  <table>
    <thead><tr><th>Date</th><th>Catégorie</th><th>Fiabilité</th><th>Titre & Synthèse</th><th>Zone</th><th>Source cliquable</th></tr></thead>
    <tbody>
      ${items.map((it) => {
        const rel = getSourceReliability(it);
        return `<tr>
          <td>${escapeHtml(it.date || "")}</td>
          <td><strong>${escapeHtml((it.tactical_type || it.category || "").toUpperCase())}</strong></td>
          <td><strong>${rel.grade}</strong> (${escapeHtml(rel.label)})</td>
          <td><strong>${escapeHtml(it.title_fr || it.title)}</strong><br>${escapeHtml(it.summary_fr || it.summary || "")}</td>
          <td>${escapeHtml(it.geo?.departement || it.geo?.pays || "")}</td>
          <td><a href="${escapeHtml(it.url || "#")}" target="_blank" rel="noopener">${escapeHtml(it.source || "")}</a></td>
        </tr>`;
      }).join("")}
    </tbody>
  </table>
  <div class="hash">Empreinte d'intégrité SHA-256 : ${escapeHtml(sha256)} • BegiBerde OSINT</div>
</body>
</html>`;
  }

  function openMapExportModal(ctxInfo) {
    const existing = document.getElementById("mapExportModal");
    if (existing) existing.remove();

    const dossiers = window.BegiDossiers?.getAllDossiers() || [];
    const modal = document.createElement("div");
    modal.id = "mapExportModal";
    modal.className = "modal-backdrop open";
    modal.innerHTML = `
      <div class="modal-card" style="max-width:700px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-danger">EXPORT CARTOGRAPHIE & SIG • OPS</span>
            <h2>Exporter la carte vers un document au choix</h2>
          </div>
          <button type="button" class="btn-icon" id="closeMapExportBtn">✕</button>
        </div>
        <div class="modal-body">
          <div class="form-group">
            <label for="expDocTitle">Titre du document / de la planche cartographique</label>
            <input type="text" id="expDocTitle" value="BegiBerde Ops — Cartographie ${escapeHtml(ctxInfo.zoneLabel)} (${new Date().toISOString().slice(0, 10)})">
          </div>
          <div class="form-group">
            <label for="expDocNotes">Commentaire / synthèse jointe au document (filtré par safety_guard.js)</label>
            <textarea id="expDocNotes" rows="3" placeholder="Ex : Synthèse OSINT hebdomadaire des faits recensés sur le secteur..."></textarea>
          </div>
          <div class="form-group">
            <label for="expTargetFormat">Document de destination choisi par l'utilisateur Ops :</label>
            <select id="expTargetFormat">
              <option value="pdf">📄 Document PDF / Fiche de synthèse 1 page (Carte + tableau + SHA-256)</option>
              <option value="doc">📝 Document Word (.doc compatible LibreOffice / Microsoft Word)</option>
              <option value="png">🖼️ Image cartographique haute résolution (.png — choix du fichier)</option>
              <option value="html">🌐 Document HTML autonome avec carte intégrée (.html — choix du fichier)</option>
              <option value="geojson">🗺️ Export SIG GeoJSON (.geojson pour QGIS)</option>
              <option value="csv">📊 Export tableau SIG / Excel (.csv UTF-8)</option>
              ${dossiers.length ? `<option value="dossier">📁 Injecter dans un dossier local BegiBerde existant</option>` : ""}
            </select>
          </div>
          ${dossiers.length ? `
            <div class="form-group" id="expDossierSelectWrap" hidden>
              <label for="expDossierSelect">Choisir le dossier cible :</label>
              <select id="expDossierSelect">
                ${dossiers.map((d) => `<option value="${d.id}">${escapeHtml(d.title)}</option>`).join("")}
              </select>
            </div>
          ` : ""}
          <div class="eco-callout small" style="margin:10px 0;">${escapeHtml(window.BEGIBERDE_CONFIG?.ecoNotice || "")}</div>
          <div class="btn-row">
            <button type="button" id="runMapExportBtn" class="btn btn-primary">⬇ Exporter vers le document choisi</button>
            <button type="button" id="viewAuditLogsBtn" class="btn btn-secondary">📜 Journal d'audit des exports (${getExportAuditLogs().length})</button>
          </div>
          <div id="exportAuditBox" hidden style="margin-top:12px;"></div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelector("#closeMapExportBtn").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });

    const fmtSel = modal.querySelector("#expTargetFormat");
    const dosWrap = modal.querySelector("#expDossierSelectWrap");
    if (dosWrap) {
      fmtSel.addEventListener("change", () => { dosWrap.hidden = fmtSel.value !== "dossier"; });
    }

    modal.querySelector("#viewAuditLogsBtn").addEventListener("click", () => {
      const box = modal.querySelector("#exportAuditBox");
      box.hidden = !box.hidden;
      const logs = getExportAuditLogs();
      box.innerHTML = logs.length
        ? `<table class="criblage-table"><thead><tr><th>Date</th><th>Utilisateur</th><th>Format</th><th>Fichier</th><th>SHA-256</th></tr></thead><tbody>` +
          logs.slice(0, 8).map((l) => `<tr><td>${escapeHtml(l.at.slice(0, 19).replace("T", " "))}</td><td>${escapeHtml(l.user)}</td><td>${escapeHtml(l.type)}</td><td>${escapeHtml(l.filename)}</td><td><code>${escapeHtml(l.sha256)}</code></td></tr>`).join("") +
          `</tbody></table>`
        : `<p class="muted small">Aucun export journalisé pour le moment.</p>`;
    });

    modal.querySelector("#runMapExportBtn").addEventListener("click", async () => {
      const rawTitle = modal.querySelector("#expDocTitle").value.trim() || "BegiBerde_Carte";
      const rawNotes = modal.querySelector("#expDocNotes").value.trim();

      const check = await window.SafetyGuard.inspectAndEnforce(`${rawTitle}\n${rawNotes}`, "export de la carte Ops");
      if (!check.approved) return;

      const fmt = fmtSel.value;
      const slug = rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40);
      const payloadSummary = JSON.stringify({ title: rawTitle, zone: ctxInfo.zoneLabel, count: ctxInfo.items.length, ids: ctxInfo.items.map((i) => i.id) });
      const sha256 = await computeSha256Hex(payloadSummary);

      if (fmt === "geojson") {
        const fc = {
          type: "FeatureCollection",
          metadata: { app: "BegiBerde", generated_at: new Date().toISOString(), zone: ctxInfo.zoneLabel, sha256 },
          features: ctxInfo.items.filter((i) => typeof i.lat === "number").map((i) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [i.lng, i.lat] },
            properties: {
              id: i.id, category: i.category, tactical_type: i.tactical_type || null,
              date: i.date, title: i.title_fr || i.title, source: i.source,
              reliability: getSourceReliability(i).grade, url: i.url,
              departement: i.geo?.departement || ""
            }
          }))
        };
        const blob = new Blob([JSON.stringify(fc, null, 2)], { type: "application/geo+json;charset=utf-8" });
        const saved = await saveBlobToChosenDocument(blob, `${slug}.geojson`, "GeoJSON SIG (QGIS)", ".geojson", "application/geo+json");
        if (saved) logExportAudit("GeoJSON", saved, sha256, ctxInfo.items.length);
        return;
      }

      if (fmt === "csv") {
        const header = ["id", "date", "categorie", "type_tactique", "fiabilite", "titre", "departement", "lat", "lng", "source", "url"];
        const rows = ctxInfo.items.map((i) => [
          i.id, i.date, i.category, i.tactical_type || "", getSourceReliability(i).grade,
          `"${(i.title_fr || i.title || "").replace(/"/g, '""')}"`,
          `"${(i.geo?.departement || i.geo?.pays || "").replace(/"/g, '""')}"`,
          i.lat ?? "", i.lng ?? "", `"${(i.source || "").replace(/"/g, '""')}"`, i.url || ""
        ].join(";"));
        const blob = new Blob(["\uFEFF" + header.join(";") + "\n" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
        const saved = await saveBlobToChosenDocument(blob, `${slug}.csv`, "Tableau CSV (Excel / SIG)", ".csv", "text/csv");
        if (saved) logExportAudit("CSV", saved, sha256, ctxInfo.items.length);
        return;
      }

      const mapDataUrl = await renderMapSnapshotDataUrl(ctxInfo);

      if (fmt === "png") {
        const res = await fetch(mapDataUrl);
        const blob = await res.blob();
        const saved = await saveBlobToChosenDocument(blob, `${slug}.png`, "Image PNG haute résolution", ".png", "image/png");
        if (saved) logExportAudit("PNG Carte", saved, sha256, ctxInfo.items.length);
        return;
      }

      const docHtml = buildExportDocumentHtml({
        title: rawTitle, notes: rawNotes, mapDataUrl, items: ctxInfo.items,
        zoneLabel: ctxInfo.zoneLabel, sha256, edition: ctxInfo.edition
      });

      if (fmt === "doc") {
        const blob = new Blob(["\uFEFF" + docHtml], { type: "application/msword;charset=utf-8" });
        const saved = await saveBlobToChosenDocument(blob, `${slug}.doc`, "Document Word (.doc)", ".doc", "application/msword");
        if (saved) logExportAudit("Word .doc", saved, sha256, ctxInfo.items.length);
        return;
      }

      if (fmt === "html") {
        const blob = new Blob([docHtml], { type: "text/html;charset=utf-8" });
        const saved = await saveBlobToChosenDocument(blob, `${slug}.html`, "Document HTML autonome", ".html", "text/html");
        if (saved) logExportAudit("HTML Carte", saved, sha256, ctxInfo.items.length);
        return;
      }

      if (fmt === "dossier") {
        const selId = modal.querySelector("#expDossierSelect")?.value;
        const all = window.BegiDossiers?.getAllDossiers() || [];
        const target = all.find((d) => d.id === selId) || all[0];
        if (target) {
          target.notes = `${target.notes ? target.notes + "\n\n" : ""}[Export Carte ${new Date().toLocaleString("fr-FR")} — ${ctxInfo.zoneLabel} — SHA256:${sha256.slice(0, 12)}]\n${rawNotes || "Planche cartographique archivée."}`;
          window.BegiDossiers.importDossiers(all);
          window.BegiDossiers.render();
          logExportAudit("Dossier local", target.title, sha256, ctxInfo.items.length);
          window.BegiUI?.toast(`Synthèse cartographique ajoutée au dossier « ${target.title} ».`, "success");
        }
        return;
      }

      // PDF imprimable
      const w = window.open("", "_blank");
      if (!w) return window.BegiUI?.toast("Autorisez les pop-ups pour exporter le PDF.", "warning");
      w.document.write(docHtml);
      w.document.close();
      w.focus();
      logExportAudit("PDF Synthèse", `${slug}.pdf`, sha256, ctxInfo.items.length);
      setTimeout(() => w.print(), 350);
    });
  }

  // ---------- ZONES FAVORITES EN 1 CLIC ----------
  function getFavoriteZones() {
    try {
      const saved = JSON.parse(localStorage.getItem(FAV_ZONES_KEY) || "null");
      if (Array.isArray(saved) && saved.length) return saved;
    } catch { /* ignore */ }
    return DEFAULT_FAV_ZONES;
  }

  function saveFavoriteZones(list) {
    localStorage.setItem(FAV_ZONES_KEY, JSON.stringify(list));
  }

  function pinCurrentZone(filters) {
    const label = filters.departement || filters.region || filters.pays || filters.continent || "Monde";
    const list = getFavoriteZones();
    if (list.some((z) => z.label.includes(label))) {
      window.BegiUI?.toast(`La zone « ${label} » est déjà épinglée.`, "info");
      return list;
    }
    list.push({
      id: "fav-" + Date.now(),
      label: "⭐ " + label,
      filters: {
        continent: filters.continent || "",
        pays: filters.pays || "",
        region: filters.region || "",
        departement: filters.departement || ""
      }
    });
    saveFavoriteZones(list);
    window.BegiUI?.toast(`Zone « ${label} » ajoutée à vos favoris en 1 clic.`, "success");
    return list;
  }

  // ---------- DICTÉE VOCALE (Web Speech Recognition) ----------
  function startVoiceDictation(onTranscript) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      window.BegiUI?.toast("Dictée vocale non prise en charge sur ce navigateur (utilisez Google Chrome).", "warning");
      return;
    }
    const rec = new SR();
    rec.lang = "fr-FR";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    window.BegiUI?.toast("🎙️ Dictée vocale active : parlez maintenant...", "info");
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || "";
      if (transcript) onTranscript(transcript);
    };
    rec.onerror = () => window.BegiUI?.toast("Impossible de capter le microphone.", "warning");
    rec.start();
  }

  // ---------- RECHERCHE INSTANTANÉE SPOTLIGHT (Ctrl + K) ----------
  function openSpotlightModal(allItems, onSelectItem, onApplyGeoShortcut) {
    const existing = document.getElementById("spotlightModal");
    if (existing) existing.remove();

    const modal = document.createElement("div");
    modal.id = "spotlightModal";
    modal.className = "modal-backdrop open";
    modal.innerHTML = `
      <div class="modal-card" style="max-width:620px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">RECHERCHE & ARCHIVES • CTRL+K / H</span>
            <h2>Recherche rapide : ville, département ou mot-clé</h2>
          </div>
          <button type="button" class="btn-icon" id="closeSpotBtn">✕</button>
        </div>
        <div class="modal-body">
          <div class="btn-row" style="margin-top:0;margin-bottom:10px;">
            <button type="button" class="btn btn-sm btn-cyan" disabled aria-current="page">⚡ Recherche rapide <kbd>Ctrl+K</kbd></button>
            <button type="button" id="spotSwitchToArchivesBtn" class="btn btn-sm btn-secondary">📚 Archives complètes <kbd>H</kbd></button>
          </div>
          <div class="inline-form">
            <input type="text" id="spotlightInput" placeholder="Tapez 64, Bayonne, Nive, sabotage, GIEC..." autofocus>
            <button type="button" id="spotlightVoiceBtn" class="btn btn-secondary" title="Dicter à la voix">🎙️</button>
          </div>
          <div id="spotlightResults" class="archive-results" style="max-height:360px;overflow-y:auto;"></div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector("#closeSpotBtn").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    modal.querySelector("#spotSwitchToArchivesBtn")?.addEventListener("click", () => {
      close();
      const ed = window.BegiAuth?.getCurrentUser?.()?.edition || window.BEGIBERDE_CONFIG?.edition || "citoyen";
      window.BegiSearch?.openModal(ed);
    });

    const input = modal.querySelector("#spotlightInput");
    const resEl = modal.querySelector("#spotlightResults");

    const catalog = window.BegiApp?.getGeoCatalog?.();
    const geoQuickMatches = [];
    if (catalog) {
      for (const dep of catalog.departements || []) {
        const norm = dep.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        geoQuickMatches.push({
          keys: [dep.name.toLowerCase(), norm, dep.code.toLowerCase(), ...(dep.aliases || [])],
          label: `📍 Département : ${dep.name}`,
          filters: { continent: "", pays: "", region: "", departement: dep.name }
        });
      }
      for (const reg of catalog.regions || []) {
        const norm = reg.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        geoQuickMatches.push({
          keys: [reg.name.toLowerCase(), norm],
          label: `🗺️ Région : ${reg.name}`,
          filters: { continent: "", pays: "", region: reg.name, departement: "" }
        });
      }
      for (const pays of catalog.pays || []) {
        const norm = pays.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        geoQuickMatches.push({
          keys: [pays.name.toLowerCase(), norm],
          label: `🌐 Pays : ${pays.name}`,
          filters: { continent: "", pays: pays.name, region: "", departement: "" }
        });
      }
    }

    async function renderMatches() {
      const q = input.value.trim().toLowerCase();
      const qNorm = q.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (q.length >= 4) {
        const analysis = window.SafetyGuard.analyze(q, "recherche rapide");
        if (!analysis.allowed) {
          resEl.innerHTML = `<div class="alert-box alert-danger small">Saisie suspendue par safety_guard.js — reformulez en termes écologiques ou géographiques légitimes.</div>`;
          return;
        }
      }
      const geoHits = q
        ? geoQuickMatches.filter((g) => g.keys.some((k) => k.includes(q) || k.includes(qNorm))).slice(0, 6)
        : geoQuickMatches.slice(0, 4);
      const itemHits = allItems.filter((it) => {
        if (!q) return true;
        const hay = `${it.title_fr || it.title} ${it.summary_fr || it.summary} ${it.source} ${it.geo?.departement || ""} ${(it.tags || []).join(" ")}`.toLowerCase();
        return hay.includes(q);
      }).slice(0, 8);

      resEl.innerHTML = `
        ${geoHits.map((g, idx) => `
          <button type="button" class="btn btn-secondary" style="justify-content:flex-start;" data-spot-geo="${idx}">${g.label}</button>
        `).join("")}
        ${itemHits.map((it) => `
          <button type="button" class="card border-${it.category}" style="text-align:left;cursor:pointer;width:100%;" data-spot-item="${it.id}">
            <div class="card-meta"><span class="badge badge-${it.category}">${escapeHtml(it.tactical_type || it.category)}</span><span>${escapeHtml(it.date)} • ${escapeHtml(it.geo?.departement || it.geo?.pays || "")}</span></div>
            <div style="font-weight:700;font-size:13px;margin-top:3px;">${escapeHtml(it.title_fr || it.title)}</div>
          </button>
        `).join("")}
      `;

      resEl.querySelectorAll("[data-spot-geo]").forEach((b) => {
        b.addEventListener("click", () => {
          onApplyGeoShortcut(geoHits[Number(b.dataset.spotGeo)].filters);
          close();
        });
      });
      resEl.querySelectorAll("[data-spot-item]").forEach((b) => {
        b.addEventListener("click", () => {
          const it = allItems.find((x) => x.id === b.dataset.spotItem);
          if (it) onSelectItem(it);
          close();
        });
      });
    }

    input.addEventListener("input", renderMatches);
    modal.querySelector("#spotlightVoiceBtn").addEventListener("click", () => {
      startVoiceDictation((txt) => {
        input.value = txt;
        renderMatches();
      });
    });
    renderMatches();
  }

  // ---------- BRIEFING DU MATIN EXPRESS ----------
  function openMorningBriefingModal(items, zoneLabel, edition, fallbackAllItems = [], onSelectItem = null) {
    const existing = document.getElementById("morningBriefingModal");
    if (existing) existing.remove();

    const safeItems = Array.isArray(items)
      ? items.filter((i) => edition === "operationnel" || i.category !== "activisme")
      : [];
    const safeFallback = Array.isArray(fallbackAllItems)
      ? fallbackAllItems.filter((i) => edition === "operationnel" || i.category !== "activisme")
      : [];

    let useFallback = false;
    const modal = document.createElement("div");
    modal.id = "morningBriefingModal";
    modal.className = "modal-backdrop open";

    function renderBrief() {
      const sourceList = useFallback ? safeFallback : safeItems;
      const activeZone = useFallback ? "Monde entier (toutes zones)" : (zoneLabel || "Monde entier");
      const top = sourceList.slice(0, 8);
      const countAtteintes = sourceList.filter((i) => i.category === "atteintes").length;
      const countInit = sourceList.filter((i) => i.category === "initiatives").length;
      const countFake = sourceList.filter((i) => i.category === "fakenews").length;
      const countOps = edition === "operationnel" ? sourceList.filter((i) => i.category === "activisme").length : 0;

      modal.innerHTML = `
        <div class="modal-card" style="max-width:720px;">
          <div class="modal-header">
            <div>
              <span class="badge ${edition === "operationnel" ? "badge-danger" : "badge-emerald"}">
                BRIEFING EXPRESS • ${escapeHtml(activeZone)} • ${edition === "operationnel" ? "OPÉRATIONNEL" : "CITOYEN"}
              </span>
              <h2>Les ${top.length} points essentiels (${sourceList.length} fiche(s) sur la période)</h2>
            </div>
            <button type="button" class="btn-icon" data-close aria-label="Fermer">✕</button>
          </div>
          <div class="modal-body">
            <div class="alert-box alert-info small" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
              <span>🟠 Atteintes : <strong>${countAtteintes}</strong></span>
              <span>🟢 Initiatives : <strong>${countInit}</strong></span>
              <span>🟣 Fact-check : <strong>${countFake}</strong></span>
              ${edition === "operationnel" ? `<span>🔴 Risques/Sabotages (Ops) : <strong>${countOps}</strong></span>` : ""}
            </div>
            <div class="btn-row" style="margin-bottom:10px;">
              <button type="button" id="briefSpeakBtn" class="btn btn-sm btn-primary" ${top.length ? "" : "disabled"}>🔊 Écouter le briefing complet</button>
              <button type="button" id="briefStopSpeakBtn" class="btn btn-sm btn-secondary">⏹ Arrêter audio</button>
              ${edition === "operationnel" ? `<button type="button" id="briefExportBtn" class="btn btn-sm btn-secondary">🗺️ Exporter la carte & synthèse</button>` : ""}
              ${!useFallback && !top.length && safeFallback.length ? `<button type="button" id="briefShowGlobalBtn" class="btn btn-sm btn-cyan">🌍 Voir le briefing Monde (${safeFallback.length} fiches)</button>` : ""}
            </div>
            <div class="cards-stack">
              ${top.length ? top.map((it, idx) => {
                const rel = getSourceReliability(it);
                return `
                  <article class="card border-${it.category}">
                    <div class="card-meta">
                      <span class="badge badge-${it.category}">#${idx + 1} • ${escapeHtml(it.tactical_type || it.category)}</span>
                      <span class="badge badge-cyan">Fiabilité ${escapeHtml(rel.grade)}</span>
                      <span>${escapeHtml(it.date || "")} • ${escapeHtml(it.geo?.departement || it.geo?.pays || "Monde")}</span>
                    </div>
                    <h4>${escapeHtml(it.title_fr || it.title)}</h4>
                    <p>${escapeHtml(it.summary_fr || it.summary || "")}</p>
                    <div class="btn-row">
                      <a href="${escapeHtml(it.url || "#")}" target="_blank" rel="noopener" class="btn btn-xs btn-secondary">🔗 ${escapeHtml(it.source || "Source")} ↗</a>
                      ${typeof it.lat === "number" ? `<button type="button" class="btn btn-xs btn-cyan" data-brief-focus="${escapeHtml(it.id)}">🗺️ Voir sur la carte</button>` : ""}
                    </div>
                  </article>
                `;
              }).join("") : `<p class="muted">Aucun événement OSINT recensé sur <strong>${escapeHtml(activeZone)}</strong> pour les dates sélectionnées.</p>`}
            </div>
          </div>
        </div>
      `;

      const close = () => modal.remove();
      modal.querySelector("[data-close]")?.addEventListener("click", close);
      modal.querySelector("#briefSpeakBtn")?.addEventListener("click", () => {
        if (!top.length) return;
        const speech = `Briefing BegiBerde pour ${activeZone}. ` +
          top.map((it, i) => `Point ${i + 1} : ${it.title_fr || it.title}. ${it.summary_fr || it.summary || ""}`).join(" ");
        window.BegiApp?.speakText(speech);
      });
      modal.querySelector("#briefStopSpeakBtn")?.addEventListener("click", () => {
        window.BegiApp?.speakText("");
      });
      modal.querySelector("#briefExportBtn")?.addEventListener("click", () => {
        close();
        window.BegiApp?.openMapExport?.();
      });
      modal.querySelector("#briefShowGlobalBtn")?.addEventListener("click", () => {
        useFallback = true;
        renderBrief();
      });
      modal.querySelectorAll("[data-brief-focus]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const it = top.find((x) => x.id === btn.dataset.briefFocus);
          if (it) {
            close();
            if (typeof onSelectItem === "function") onSelectItem(it);
            else if (typeof it.lat === "number") window.BegiApp?.focusCoordinates?.(it.lat, it.lng, 10);
          }
        });
      });
    }

    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
    renderBrief();
  }

  function escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  return {
    getSourceReliability,
    deduplicateItems,
    openMapExportModal,
    openSpotlightModal,
    openMorningBriefingModal,
    getFavoriteZones,
    pinCurrentZone,
    startVoiceDictation,
    getExportAuditLogs,
    getCustomSources,
    openCustomSourcesModal
  };
})();

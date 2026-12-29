/**
 * BegiBerde — Contrôleur applicatif principal (app.js)
 * - Gestion de l'édition (Citoyen vs Opérationnel / Modérateur)
 * - Reprise de session figée (beforeunload / visibilitychange) + rafraîchissement manuel par F5
 * - Cartographie interactive (Google Maps API mode sombre + fallback automatique Leaflet / CartoDB DarkMatter)
 * - Masque grisé GeoJSON dynamique autour de la zone géographique sélectionnée
 * - Marqueurs colorés + triangles rouges #DC2626 de sabotage (réservés Opérationnel)
 * - 5 menus géographiques en cascade + sélecteur Faune/Flore + filtres tactiques (Ops)
 * - Deux boutons d'alerte officiels superposés (Urgence absolue A / Alerte faune F uniquement au niveau départemental)
 * - Touche Criblage de modes opératoires (Onglet 4 — Ops uniquement)
 * - Synthèse vocale Web Speech API, traduction auto FR, raccourcis clavier complets, PWA install & SW
 */

window.BegiUI = {
  toast(message, type = "info") {
    const root = document.getElementById("toastContainer");
    if (!root) return;
    const el = document.createElement("div");
    el.className = `toast toast-${type}`;
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => el.remove(), 4800);
  }
};

window.BegiApp = (() => {
  const FROZEN_STATE_KEY = "begiberde_frozen_session_v1";

  // Hiérarchie géographique 5 niveaux avec emprises (bounds) pour le masque grisé GeoJSON
  const GEO_TREE = {
    "Europe": {
      bounds: [[35, -11], [71, 40]],
      center: [48.5, 5.0],
      zoom: 4,
      pays: {
        "France": {
          bounds: [[41.2, -5.3], [51.2, 9.7]],
          center: [46.5, 2.2],
          zoom: 6,
          regions: {
            "Nouvelle-Aquitaine": {
              bounds: [[42.7, -1.9], [47.2, 2.6]],
              center: [44.8, -0.3],
              zoom: 7,
              departements: {
                "Pyrénées-Atlantiques (64)": { bounds: [[42.78, -1.80], [43.60, 0.03]], center: [43.33, -0.95], zoom: 9 },
                "Gironde (33)": { bounds: [[44.19, -1.26], [45.57, 0.32]], center: [44.84, -0.58], zoom: 9 },
                "Landes (40)": { bounds: [[43.49, -1.52], [44.53, 0.14]], center: [43.96, -0.75], zoom: 9 },
                "Deux-Sèvres (79)": { bounds: [[45.97, -0.90], [47.11, 0.22]], center: [46.45, -0.35], zoom: 9 }
              }
            },
            "Occitanie": {
              bounds: [[42.3, -0.3], [45.0, 4.8]],
              center: [43.7, 2.0],
              zoom: 7,
              departements: {
                "Haute-Garonne (31)": { bounds: [[42.69, 0.44], [43.92, 2.04]], center: [43.5, 1.3], zoom: 9 },
                "Tarn (81)": { bounds: [[43.38, 1.54], [44.20, 2.94]], center: [43.8, 2.2], zoom: 9 }
              }
            },
            "Bretagne": {
              bounds: [[47.2, -5.2], [48.9, -1.0]],
              center: [48.2, -2.9],
              zoom: 8,
              departements: {
                "Finistère (29)": { bounds: [[47.70, -5.15], [48.75, -3.38]], center: [48.20, -4.15], zoom: 9 }
              }
            },
            "Île-de-France": {
              bounds: [[48.1, 1.4], [49.2, 3.6]],
              center: [48.85, 2.35],
              zoom: 9,
              departements: {
                "Paris (75)": { bounds: [[48.81, 2.22], [48.91, 2.47]], center: [48.856, 2.352], zoom: 12 }
              }
            },
            "Auvergne-Rhône-Alpes": {
              bounds: [[44.1, 2.0], [46.8, 7.2]],
              center: [45.5, 4.8],
              zoom: 7,
              departements: {
                "Rhône (69)": { bounds: [[45.45, 4.24], [46.31, 5.16]], center: [45.76, 4.83], zoom: 10 }
              }
            }
          }
        },
        "Espagne": {
          bounds: [[36.0, -9.5], [43.8, 3.4]],
          center: [40.4, -3.7],
          zoom: 6,
          regions: {
            "Pays Basque (Euskadi)": {
              bounds: [[42.47, -3.45], [43.46, -1.73]],
              center: [43.05, -2.55],
              zoom: 9,
              departements: {
                "Gipuzkoa": { bounds: [[42.89, -2.60], [43.40, -1.73]], center: [43.18, -2.08], zoom: 10 }
              }
            }
          }
        }
      }
    },
    "Amérique du Nord": {
      bounds: [[15, -168], [72, -52]],
      center: [42, -98],
      zoom: 3,
      pays: {
        "États-Unis": {
          bounds: [[24.5, -125], [49.4, -66.9]],
          center: [39.5, -98.3],
          zoom: 4,
          regions: {
            "District of Columbia": {
              bounds: [[38.79, -77.12], [38.99, -76.90]],
              center: [38.907, -77.036],
              zoom: 11,
              departements: { "Washington": { bounds: [[38.80, -77.12], [38.99, -76.90]], center: [38.907, -77.036], zoom: 11 } }
            }
          }
        }
      }
    },
    "Amérique du Sud": {
      bounds: [[-56, -82], [13, -34]],
      center: [-15, -60],
      zoom: 3,
      pays: {
        "Brésil": {
          bounds: [[-33.8, -74.0], [5.3, -34.8]],
          center: [-10.8, -53.2],
          zoom: 4,
          regions: {
            "Rondônia": {
              bounds: [[-13.7, -66.8], [-7.9, -59.7]],
              center: [-10.8, -63.0],
              zoom: 6,
              departements: { "Porto Velho": { bounds: [[-9.8, -65.5], [-8.0, -62.5]], center: [-8.76, -63.90], zoom: 8 } }
            }
          }
        }
      }
    },
    "Afrique": {
      bounds: [[-35, -18], [38, 52]],
      center: [2, 20],
      zoom: 3,
      pays: {
        "Kenya": {
          bounds: [[-4.7, 33.9], [5.0, 41.9]],
          center: [-0.2, 37.9],
          zoom: 6,
          regions: {
            "Côte": {
              bounds: [[-4.6, 38.5], [-1.6, 41.6]],
              center: [-2.8, 40.3],
              zoom: 7,
              departements: { "Lamu": { bounds: [[-2.55, 40.2], [-1.75, 41.4]], center: [-2.27, 40.90], zoom: 9 } }
            }
          }
        }
      }
    }
  };

  // Contacts faune/animaux/vétérinaires spécifiques par département (+ annuaire national)
  const FAUNE_LOCAL_CONTACTS = {
    "Pyrénées-Atlantiques (64)": {
      fauneSauvage: "Centre de soins Hegalaldia (Ustaritz) — 05 59 43 08 51",
      spa: "SPA Côte Basque (Bayonne) / Refuge de Pau",
      ddpp: "DDPP Pyrénées-Atlantiques (Pau) — 05 47 41 33 80"
    },
    "Gironde (33)": {
      fauneSauvage: "LPO Aquitaine — Centre de soins Audenge — 06 28 01 39 48",
      spa: "SPA de Bordeaux & du Sud-Ouest (Mérignac)",
      ddpp: "DDPP Gironde — 05 56 69 27 27"
    },
    "Landes (40)": {
      fauneSauvage: "Alca Torda (Pouydesseaux) — 06 76 11 49 69",
      spa: "SPA des Landes (Saint-Pierre-du-Mont)",
      ddpp: "DDETSPP Landes — 05 58 05 76 30"
    }
  };

  let state = {
    user: null,
    edition: "citoyen",
    activeTab: "atteintes",
    filters: {
      continent: "",
      pays: "",
      region: "",
      departement: "",
      domain: "all",
      tactical: "all"
    },
    mapView: { lat: 44.6, lng: 0.5, zoom: 5 },
    publicItems: [],
    opsItems: [],
    rssHealth: null,
    tickerPaused: false,
    translatedCards: {},
    deferredInstallPrompt: null
  };

  // Moteur carte (Leaflet par défaut, Google Maps si clé fournie)
  let leafletMap = null;
  let markersLayer = null;
  let maskLayer = null;
  let googleMap = null;
  let googleMarkers = [];
  let useGoogleMaps = false;

  // ---------- INITIALISATION ----------
  async function boot() {
    registerServiceWorker();
    setupInstallPrompt();
    applyEditionMeta();

    const user = window.BegiAuth.initSession();
    if (!user) {
      window.BegiAuth.renderAuthOverlay((authed) => onAuthReady(authed));
      return;
    }
    onAuthReady(user);
  }

  function applyEditionMeta() {
    const cfg = window.BEGIBERDE_CONFIG || {};
    const robots = document.getElementById("metaRobots");
    if (robots) {
      robots.setAttribute("content", cfg.edition === "operationnel" ? "noindex, nofollow" : "index, follow");
    }
  }

  async function onAuthReady(user) {
    state.user = user;
    state.edition = user.edition || "citoyen";
    applyRoleVisibility();
    bindUIEvents();
    populateGeoDropdowns();

    // Tenter de restaurer la session figée (sans rafraîchissement auto si présente)
    const restored = restoreFrozenSession();

    initMap();

    if (restored) {
      document.getElementById("frozenSessionBanner").hidden = false;
      renderAll();
    } else {
      await fetchAllData(false);
    }

    // Sauvegarde automatique à la fermeture / perte de visibilité
    window.addEventListener("beforeunload", persistFrozenSession);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") persistFrozenSession();
    });
  }

  function applyRoleVisibility() {
    const isOps = state.edition === "operationnel";
    const isMod = Boolean(state.user?.isModerator);

    const badge = document.getElementById("editionBadge");
    badge.textContent = isOps ? "Édition Opérationnelle" : "Édition Citoyen";
    badge.className = `badge ${isOps ? "badge-danger" : "badge-emerald"}`;

    const statusLine = document.getElementById("userStatusLine");
    statusLine.textContent = `${state.user?.email || ""} • ${isMod ? "Modérateur habilité" : isOps ? "Forces de l'ordre" : "Citoyen"}`;

    const modBtn = document.getElementById("moderatorHealthBtn");
    if (modBtn) modBtn.hidden = !isMod;

    // Dissimuler totalement l'onglet 4, les filtres tactiques et la légende sabotage en édition Citoyen
    document.querySelectorAll(".ops-only").forEach((el) => {
      el.hidden = !isOps;
    });
    const tacWrap = document.getElementById("tacticalFilterWrap");
    if (tacWrap) tacWrap.hidden = !isOps;

    if (!isOps && state.activeTab === "activisme") {
      state.activeTab = "atteintes";
    }
  }

  // ---------- SESSION FIGÉE & F5 ----------
  function persistFrozenSession() {
    if (!state.user) return;
    const center = getMapCenterZoom();
    const snapshot = {
      savedAt: new Date().toISOString(),
      email: state.user.email,
      edition: state.edition,
      activeTab: state.activeTab,
      filters: state.filters,
      mapView: center,
      publicItems: state.publicItems,
      opsItems: state.edition === "operationnel" ? state.opsItems : [],
      rssHealth: state.user.isModerator ? state.rssHealth : null
    };
    try {
      localStorage.setItem(FROZEN_STATE_KEY + "_" + state.user.email, JSON.stringify(snapshot));
    } catch {
      // quota
    }
  }

  function restoreFrozenSession() {
    try {
      const raw = localStorage.getItem(FROZEN_STATE_KEY + "_" + state.user.email);
      if (!raw) return false;
      const snap = JSON.parse(raw);
      if (!snap || !Array.isArray(snap.publicItems) || snap.publicItems.length === 0) return false;
      state.activeTab = snap.activeTab || "atteintes";
      if (state.edition !== "operationnel" && state.activeTab === "activisme") {
        state.activeTab = "atteintes";
      }
      state.filters = Object.assign(state.filters, snap.filters || {});
      state.mapView = snap.mapView || state.mapView;
      state.publicItems = snap.publicItems;
      state.opsItems = state.edition === "operationnel" ? (snap.opsItems || []) : [];
      state.rssHealth = state.user.isModerator ? snap.rssHealth : null;
      syncFilterControlsFromState();
      window.BegiScience?.load().then(() => window.BegiScience.render());
      return true;
    } catch {
      return false;
    }
  }

  async function fetchAllData(isManualF5 = false) {
    const bust = `?t=${Date.now()}`;
    try {
      const pubResp = await fetch("data/veille_data.json" + bust);
      if (pubResp.ok) {
        const pubJson = await pubResp.json();
        state.publicItems = pubJson.items || [];
      }
    } catch {
      window.BegiUI.toast("Mode hors-ligne actif : lecture depuis le cache PWA (7 jours).", "warning");
    }

    // Séparation stricte : veille_ops.json n'est JAMAIS chargé en édition Citoyen
    if (state.edition === "operationnel") {
      try {
        const opsResp = await fetch("data/veille_ops.json" + bust);
        if (opsResp.ok) {
          const opsJson = await opsResp.json();
          state.opsItems = opsJson.items || [];
        }
      } catch {
        // ignore if absent
      }
    } else {
      state.opsItems = [];
    }

    if (state.user?.isModerator) {
      try {
        const hResp = await fetch("data/rss_health.json" + bust);
        if (hResp.ok) state.rssHealth = await hResp.json();
      } catch {
        // ignore
      }
    }

    await window.BegiScience?.load();
    await window.BegiSearch?.loadArchives();

    if (isManualF5) {
      document.getElementById("frozenSessionBanner").hidden = true;
      window.BegiUI.toast("Flux OSINT, carte, ticker et revue de presse actualisés.", "success");
    }

    renderAll();
    persistFrozenSession();
  }

  // ---------- CARTOGRAPHIE (Google Maps Dark + Fallback Leaflet OSM Dark) ----------
  function initMap() {
    const apiKey = window.BEGIBERDE_CONFIG?.googleMapsApiKey;
    if (apiKey) {
      loadGoogleMaps(apiKey).catch(() => initLeafletMap());
    } else {
      initLeafletMap();
    }
  }

  function loadGoogleMaps(apiKey) {
    return new Promise((resolve, reject) => {
      if (window.google && window.google.maps) {
        initGoogleMap();
        return resolve();
      }
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
      script.async = true;
      script.onload = () => {
        initGoogleMap();
        resolve();
      };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function initGoogleMap() {
    useGoogleMaps = true;
    const darkStyle = [
      { elementType: "geometry", stylers: [{ color: "#0F172A" }] },
      { elementType: "labels.text.stroke", stylers: [{ color: "#0B1120" }] },
      { elementType: "labels.text.fill", stylers: [{ color: "#94A3B8" }] },
      { featureType: "water", elementType: "geometry", stylers: [{ color: "#071324" }] },
      { featureType: "road", elementType: "geometry", stylers: [{ color: "#1E293B" }] }
    ];
    googleMap = new google.maps.Map(document.getElementById("mapCanvas"), {
      center: { lat: state.mapView.lat, lng: state.mapView.lng },
      zoom: state.mapView.zoom,
      styles: darkStyle,
      mapTypeControl: false,
      streetViewControl: false
    });
    document.getElementById("mapEngineBadge").textContent = "Moteur : Google Maps Sombre";
    renderMapMarkers();
  }

  function initLeafletMap() {
    useGoogleMaps = false;
    if (leafletMap) return;
    if (!window.L) {
      document.getElementById("mapCanvas").innerHTML = `<div style="padding:20px;color:#94A3B8;">Carte hors-ligne en attente de tuiles réseau.</div>`;
      return;
    }
    leafletMap = L.map("mapCanvas", {
      center: [state.mapView.lat, state.mapView.lng],
      zoom: state.mapView.zoom,
      zoomControl: true
    });
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      attribution: "&copy; OpenStreetMap &copy; CARTO",
      subdomains: "abcd",
      maxZoom: 19
    }).addTo(leafletMap);

    markersLayer = L.layerGroup().addTo(leafletMap);
    maskLayer = L.layerGroup().addTo(leafletMap);
    document.getElementById("mapEngineBadge").textContent = "Moteur : Leaflet / OSM Sombre";
    renderMapMarkers();
    updateGeoJsonMask();
  }

  function getMapCenterZoom() {
    if (useGoogleMaps && googleMap) {
      const c = googleMap.getCenter();
      return { lat: c.lat(), lng: c.lng(), zoom: googleMap.getZoom() };
    }
    if (leafletMap) {
      const c = leafletMap.getCenter();
      return { lat: c.lat, lng: c.lng, zoom: leafletMap.getZoom() };
    }
    return state.mapView;
  }

  function focusCoordinates(lat, lng, zoom = 9) {
    if (useGoogleMaps && googleMap) {
      googleMap.setCenter({ lat, lng });
      googleMap.setZoom(zoom);
    } else if (leafletMap) {
      leafletMap.flyTo([lat, lng], zoom, { duration: 0.7 });
    }
  }

  // Masque grisé GeoJSON : couvre le globe entier avec un "trou" sur la zone géographique sélectionnée
  function updateGeoJsonMask() {
    if (!leafletMap || !maskLayer) return;
    maskLayer.clearLayers();
    const sel = getSelectedGeoNode();
    if (!sel || !sel.bounds) return;

    const [[s, w], [n, e]] = sel.bounds;
    const worldRing = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
    const holeRing = [[w, s], [w, n], [e, n], [e, s], [w, s]];

    const maskFeature = {
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [worldRing, holeRing]
      }
    };

    L.geoJSON(maskFeature, {
      style: {
        color: "#06B6D4",
        weight: 2,
        fillColor: "#020617",
        fillOpacity: 0.58
      },
      interactive: false
    }).addTo(maskLayer);
  }

  function getMarkerColor(item) {
    if (item.category === "atteintes") return "#F97316";
    if (item.category === "initiatives") return "#10B981";
    if (item.category === "fakenews") return "#A855F7";
    if (item.category === "activisme") {
      return (item.tactical_type === "sabotage" || item.tactical_type === "ecoterrorisme") ? "#DC2626" : "#EF4444";
    }
    return "#38BDF8";
  }

  function renderMapMarkers() {
    const items = getFilteredItems();
    document.getElementById("mapCounterBadge").textContent = `${items.length} événement(s) affiché(s)`;

    if (useGoogleMaps && googleMap) {
      googleMarkers.forEach((m) => m.setMap(null));
      googleMarkers = [];
      items.forEach((item) => {
        if (typeof item.lat !== "number" || typeof item.lng !== "number") return;
        const isSabotage = state.edition === "operationnel" &&
          item.category === "activisme" &&
          (item.tactical_type === "sabotage" || item.tactical_type === "ecoterrorisme");
        const marker = new google.maps.Marker({
          position: { lat: item.lat, lng: item.lng },
          map: googleMap,
          title: item.title_fr || item.title,
          icon: {
            path: isSabotage ? "M 0,-10 L 9,8 L -9,8 Z" : google.maps.SymbolPath.CIRCLE,
            scale: isSabotage ? 1 : 8,
            fillColor: getMarkerColor(item),
            fillOpacity: 0.92,
            strokeColor: "#F8FAFC",
            strokeWeight: 1.5
          }
        });
        const info = new google.maps.InfoWindow({ content: buildPopupHtml(item) });
        marker.addListener("click", () => info.open(googleMap, marker));
        googleMarkers.push(marker);
      });
      return;
    }

    if (!leafletMap || !markersLayer) return;
    markersLayer.clearLayers();

    items.forEach((item) => {
      if (typeof item.lat !== "number" || typeof item.lng !== "number") return;
      const color = getMarkerColor(item);
      const isSabotage = state.edition === "operationnel" &&
        item.category === "activisme" &&
        (item.tactical_type === "sabotage" || item.tactical_type === "ecoterrorisme");

      let marker;
      if (isSabotage) {
        // Triangle rouge #DC2626 réservé à l'édition Opérationnelle
        const triIcon = L.divIcon({
          className: "sabotage-triangle-marker",
          html: `<svg width="24" height="24" viewBox="0 0 24 24"><polygon points="12,2 22,20 2,20" fill="#DC2626" stroke="#FACC15" stroke-width="2"/></svg>`,
          iconSize: [24, 24],
          iconAnchor: [12, 18]
        });
        marker = L.marker([item.lat, item.lng], { icon: triIcon });
      } else {
        marker = L.circleMarker([item.lat, item.lng], {
          radius: 8,
          fillColor: color,
          color: "#F8FAFC",
          weight: 1.5,
          opacity: 1,
          fillOpacity: 0.9
        });
      }
      marker.bindPopup(buildPopupHtml(item));
      marker.addTo(markersLayer);
    });
  }

  function buildPopupHtml(item) {
    return `
      <div style="max-width:260px;">
        <div style="font-size:11px;color:#94A3B8;margin-bottom:3px;">${escapeHtml(item.date)} • ${escapeHtml(item.source)}</div>
        <strong style="font-size:13px;display:block;margin-bottom:5px;">${escapeHtml(item.title_fr || item.title)}</strong>
        <p style="margin:0 0 6px;font-size:12px;color:#CBD5E1;">${escapeHtml((item.summary_fr || item.summary || "").slice(0, 170))}...</p>
        <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener" style="color:#38BDF8;font-size:12px;">Ouvrir la source OSINT ↗</a>
      </div>
    `;
  }

  // ---------- FILTRES GÉOGRAPHIQUES EN CASCADE ----------
  function populateGeoDropdowns() {
    const contSel = document.getElementById("geoContinent");
    contSel.innerHTML = `<option value="">Tous continents</option>` +
      Object.keys(GEO_TREE).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  }

  function syncFilterControlsFromState() {
    const f = state.filters;
    const contSel = document.getElementById("geoContinent");
    const paysSel = document.getElementById("geoPays");
    const regSel = document.getElementById("geoRegion");
    const depSel = document.getElementById("geoDepartement");

    contSel.value = f.continent || "";
    updateCascadePays();
    paysSel.value = f.pays || "";
    updateCascadeRegion();
    regSel.value = f.region || "";
    updateCascadeDepartement();
    depSel.value = f.departement || "";

    document.getElementById("filterDomain").value = f.domain || "all";
    const tac = document.getElementById("filterTactical");
    if (tac) tac.value = f.tactical || "all";
    updateFauneAlertButtonVisibility();
  }

  function updateCascadePays() {
    const paysSel = document.getElementById("geoPays");
    const node = GEO_TREE[state.filters.continent];
    if (!node) {
      paysSel.innerHTML = `<option value="">Tous pays</option>`;
      paysSel.disabled = true;
      return;
    }
    paysSel.disabled = false;
    paysSel.innerHTML = `<option value="">Tous pays</option>` +
      Object.keys(node.pays).map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");
  }

  function updateCascadeRegion() {
    const regSel = document.getElementById("geoRegion");
    const node = GEO_TREE[state.filters.continent]?.pays?.[state.filters.pays];
    if (!node) {
      regSel.innerHTML = `<option value="">Toutes régions</option>`;
      regSel.disabled = true;
      return;
    }
    regSel.disabled = false;
    regSel.innerHTML = `<option value="">Toutes régions</option>` +
      Object.keys(node.regions).map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
  }

  function updateCascadeDepartement() {
    const depSel = document.getElementById("geoDepartement");
    const node = GEO_TREE[state.filters.continent]?.pays?.[state.filters.pays]?.regions?.[state.filters.region];
    if (!node) {
      depSel.innerHTML = `<option value="">Tous départements</option>`;
      depSel.disabled = true;
      return;
    }
    depSel.disabled = false;
    depSel.innerHTML = `<option value="">Tous départements</option>` +
      Object.keys(node.departements).map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
  }

  function getSelectedGeoNode() {
    const f = state.filters;
    if (f.departement) return GEO_TREE[f.continent]?.pays?.[f.pays]?.regions?.[f.region]?.departements?.[f.departement];
    if (f.region) return GEO_TREE[f.continent]?.pays?.[f.pays]?.regions?.[f.region];
    if (f.pays) return GEO_TREE[f.continent]?.pays?.[f.pays];
    if (f.continent) return GEO_TREE[f.continent];
    return null;
  }

  function updateFauneAlertButtonVisibility() {
    // Bouton "Alerte faune / divagation" affiché UNIQUEMENT au niveau départemental
    const btn = document.getElementById("btnAlerteFaune");
    if (btn) {
      btn.hidden = !Boolean(state.filters.departement);
    }
  }

  function focusSelectedGeo() {
    const node = getSelectedGeoNode();
    if (node && node.center) {
      focusCoordinates(node.center[0], node.center[1], node.zoom || 7);
    } else {
      focusCoordinates(44.6, 0.5, 4);
    }
    updateGeoJsonMask();
  }

  function getFilteredItems() {
    const combined = state.edition === "operationnel"
      ? [...state.publicItems, ...state.opsItems]
      : [...state.publicItems];

    const f = state.filters;
    return combined.filter((it) => {
      if (f.continent && it.geo?.continent !== f.continent) return false;
      if (f.pays && it.geo?.pays !== f.pays) return false;
      if (f.region && it.geo?.region !== f.region) return false;
      if (f.departement && it.geo?.departement !== f.departement) return false;
      if (f.domain !== "all" && it.domain !== f.domain) return false;
      if (state.edition === "operationnel" && f.tactical !== "all" && it.category === "activisme") {
        if (it.tactical_type !== f.tactical) return false;
      }
      return true;
    });
  }

  // ---------- RENDU GLOBAL ----------
  function renderAll() {
    switchTab(state.activeTab, false);
    const items = getFilteredItems();
    renderCategoryTab("tab-atteintes", items.filter((i) => i.category === "atteintes"), "Atteintes au climat", "atteintes");
    renderCategoryTab("tab-initiatives", items.filter((i) => i.category === "initiatives"), "Initiatives pour le climat", "initiatives");
    renderCategoryTab("tab-fakenews", items.filter((i) => i.category === "fakenews"), "Fake news & Désinformation", "fakenews");
    if (state.edition === "operationnel") {
      renderOpsTab(items.filter((i) => i.category === "activisme"));
    }
    window.BegiNewsletter?.render(items, state.edition);
    window.BegiDossiers?.render();
    window.BegiScience?.render();
    renderTicker(items);
    renderMapMarkers();
    updateGeoJsonMask();
  }

  function renderTicker(items) {
    const track = document.getElementById("newsTickerTrack");
    if (!track) return;
    if (!items.length) {
      track.textContent = "Aucune alerte sur la zone filtrée — appuyez sur R pour élargir au monde.";
      return;
    }
    track.innerHTML = items.map((it) => {
      const tag = it.category === "activisme" ? "[OPS]" : it.category === "initiatives" ? "[INITIATIVE]" : it.category === "fakenews" ? "[FACT-CHECK]" : "[CLIMAT]";
      return `<span style="margin-right:34px;"><strong>${tag}</strong> ${escapeHtml(it.title_fr || it.title)} (${escapeHtml(it.geo?.departement || it.geo?.pays || "Monde")})</span>`;
    }).join("");
  }

  function renderCategoryTab(containerId, items, heading, catKey) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = `
      <div class="panel-section">
        <div class="section-header-row">
          <h3>${heading}</h3>
          <span class="badge badge-${catKey}">${items.length} fiche(s)</span>
        </div>
        <div class="cards-stack">
          ${items.length ? items.map((it) => renderItemCard(it)).join("") : `<p class="muted">Aucune fiche pour la zone et les filtres sélectionnés.</p>`}
        </div>
      </div>
    `;
    bindCardActions(el, items);
  }

  function renderOpsTab(items) {
    const el = document.getElementById("tab-activisme");
    if (!el) return;
    el.innerHTML = `
      <div class="panel-section">
        <div class="section-header-row">
          <h3>Activisme, Sabotages & Risques</h3>
          <button type="button" id="btnCriblageOps" class="btn btn-xs btn-danger">🎯 Criblage modes opératoires</button>
        </div>
        <div class="alert-box alert-danger small">
          <strong>Accès restreint (Forces de l'ordre & Modérateur)</strong> — Synthèses OSINT uniquement. Aucune géolocalisation temps réel des dispositifs policiers ou de secours.
        </div>
        <div class="cards-stack">
          ${items.length ? items.map((it) => renderItemCard(it, true)).join("") : `<p class="muted">Aucun signalement OSINT opérationnel sur la zone sélectionnée.</p>`}
        </div>
      </div>
    `;
    el.querySelector("#btnCriblageOps")?.addEventListener("click", () => openCriblageModal(items));
    bindCardActions(el, items);
  }

  function renderItemCard(it, isOps = false) {
    const showOrig = Boolean(state.translatedCards[it.id]);
    const title = showOrig ? it.title : (it.title_fr || it.title);
    const summary = showOrig ? it.summary : (it.summary_fr || it.summary);
    const isForeign = it.lang && it.lang !== "fr";

    return `
      <article class="card border-${it.category}">
        <div class="card-meta">
          <span class="badge badge-${it.category}">
            ${isOps && it.tactical_type ? escapeHtml(it.tactical_type.toUpperCase()) : escapeHtml(it.domain || it.category)}
          </span>
          <span>${escapeHtml(it.date)} • ${escapeHtml(it.geo?.departement || it.geo?.pays || "")}</span>
        </div>
        <h4>${escapeHtml(title)}</h4>
        <p>${escapeHtml(summary)}</p>
        ${isOps && it.modus_operandi ? `
          <div class="small muted" style="margin-bottom:6px;">
            <strong>Vecteur :</strong> ${escapeHtml(it.modus_operandi.vecteur)} •
            <strong>Cible :</strong> ${escapeHtml(it.modus_operandi.cible)} •
            <strong>Criticité :</strong> ${it.modus_operandi.criticite}/5
          </div>
        ` : ""}
        <div class="muted small">Source : <a href="${escapeHtml(it.url)}" target="_blank" rel="noopener">${escapeHtml(it.source)} ↗</a></div>
        <div class="btn-row">
          <button type="button" class="btn btn-xs btn-secondary" data-card-map="${it.id}">🗺️ Carte</button>
          <button type="button" class="btn btn-xs btn-secondary" data-card-speak="${it.id}">🔊 Lire</button>
          <button type="button" class="btn btn-xs btn-secondary" data-card-dossier="${it.id}">📁 + Dossier</button>
          ${isForeign ? `<button type="button" class="btn btn-xs btn-secondary" data-card-tr="${it.id}">${showOrig ? "🇫🇷 Traduire FR" : "🌐 VO (" + escapeHtml(it.lang) + ")"}</button>` : ""}
        </div>
      </article>
    `;
  }

  function bindCardActions(container, items) {
    container.querySelectorAll("[data-card-map]").forEach((b) => {
      b.addEventListener("click", () => {
        const it = items.find((x) => x.id === b.dataset.cardMap);
        if (it && typeof it.lat === "number") focusCoordinates(it.lat, it.lng, 10);
      });
    });
    container.querySelectorAll("[data-card-speak]").forEach((b) => {
      b.addEventListener("click", () => {
        const it = items.find((x) => x.id === b.dataset.cardSpeak);
        if (it) speakText(`${it.title_fr || it.title}. ${it.summary_fr || it.summary}`);
      });
    });
    container.querySelectorAll("[data-card-dossier]").forEach((b) => {
      b.addEventListener("click", () => {
        const it = items.find((x) => x.id === b.dataset.cardDossier);
        if (it) window.BegiDossiers?.addItemToActiveDossier(it);
      });
    });
    container.querySelectorAll("[data-card-tr]").forEach((b) => {
      b.addEventListener("click", () => {
        const id = b.dataset.cardTr;
        state.translatedCards[id] = !state.translatedCards[id];
        renderAll();
      });
    });
  }

  // ---------- MODALES : ALERTES OFFICIELLES, CRIBLAGE, PARTAGE, SANTÉ RSS, RACCOURCIS ----------
  function openUrgenceAbsolueModal() {
    openDynamicModal(`
      <div class="modal-card modal-danger" style="max-width:740px;">
        <div class="modal-header danger-header">
          <div>
            <span class="badge badge-danger">URGENCE ABSOLUE • RACCOURCI A</span>
            <h2 style="color:#FACC15;">Lancer une alerte — Secours & Portails officiels d'État</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal>✕</button>
        </div>
        <div class="modal-body">
          <div class="alert-box alert-danger small">
            Articles 3 & 6 de la Charte : réservé au contact direct avec les services officiels de secours et de l'État. Ne diffusez jamais la position temps réel d'un dispositif de secours ou de forces de l'ordre.
          </div>
          <h4>Numéros d'urgence cliquables</h4>
          <div class="emergency-grid">
            <a href="tel:112" class="emergency-call"><strong>112</strong><span>Urgence Européenne</span></a>
            <a href="tel:18" class="emergency-call"><strong>18</strong><span>Sapeurs-Pompiers</span></a>
            <a href="tel:17" class="emergency-call"><strong>17</strong><span>Police / Gendarmerie</span></a>
            <a href="tel:15" class="emergency-call"><strong>15</strong><span>SAMU — Urgence médicale</span></a>
            <a href="tel:114" class="emergency-call"><strong>114</strong><span>Urgence SMS (sourds/malentendants)</span></a>
            <a href="tel:196" class="emergency-call"><strong>196</strong><span>Secours en mer (CROSS)</span></a>
            <a href="tel:191" class="emergency-call"><strong>191</strong><span>Urgence aéronautique</span></a>
          </div>
          <h4>Portails étatiques officiels</h4>
          <div class="links-grid">
            <a class="official-link" href="https://www.masecurite.interieur.gouv.fr/" target="_blank" rel="noopener">Ma Sécurité (Intérieur)<small>masecurite.interieur.gouv.fr</small></a>
            <a class="official-link" href="https://vigilance.meteofrance.fr/" target="_blank" rel="noopener">Vigilance Météo-France<small>vigilance.meteofrance.fr</small></a>
            <a class="official-link" href="https://www.vigicrues.gouv.fr/" target="_blank" rel="noopener">Vigicrues<small>vigicrues.gouv.fr</small></a>
            <a class="official-link" href="https://www.feux-foret.fr/" target="_blank" rel="noopener">Feux de Forêt<small>feux-foret.fr</small></a>
            <a class="official-link" href="https://www.georisques.gouv.fr/" target="_blank" rel="noopener">Géorisques<small>georisques.gouv.fr</small></a>
            <a class="official-link" href="https://www.ofb.gouv.fr/" target="_blank" rel="noopener">OFB — Police de l'environnement<small>ofb.gouv.fr</small></a>
            <a class="official-link" href="https://wwz.cedre.fr/" target="_blank" rel="noopener">CEDRE — Pollutions maritimes<small>wwz.cedre.fr</small></a>
            <a class="official-link" href="https://www.ecologie.gouv.fr/dreal" target="_blank" rel="noopener">DREAL<small>ecologie.gouv.fr/dreal</small></a>
            <a class="official-link" href="https://www.prefectures-regions.gouv.fr/" target="_blank" rel="noopener">Préfectures de France<small>prefectures-regions.gouv.fr</small></a>
          </div>
        </div>
      </div>
    `);
  }

  function openAlerteFauneModal() {
    const dep = state.filters.departement;
    if (!dep) {
      window.BegiUI.toast("Sélectionnez d'abord un Département pour afficher l'alerte faune / divagation.", "info");
      return;
    }
    const local = FAUNE_LOCAL_CONTACTS[dep] || {
      fauneSauvage: "Réseau UFCS / LPO — Annuaire des centres de soins départementaux",
      spa: "SPA & refuges locaux du département " + dep,
      ddpp: "DDPP / DDETSPP de la préfecture — " + dep
    };

    openDynamicModal(`
      <div class="modal-card" style="max-width:720px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">URGENCE RELATIVE • ${escapeHtml(dep)} • RACCOURCI F</span>
            <h2>Alerte faune, animaux domestiques et divagation</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal>✕</button>
        </div>
        <div class="modal-body">
          <div class="links-grid" style="margin-bottom:12px;">
            <div class="card">
              <h4>🐶 Secours animaux de compagnie</h4>
              <p class="small">${escapeHtml(local.spa)}</p>
              <a href="https://www.la-spa.fr/" target="_blank" rel="noopener">La SPA ↗</a> •
              <a href="https://www.i-cad.fr/" target="_blank" rel="noopener">I-CAD (Identification) ↗</a>
            </div>
            <div class="card">
              <h4>🩺 Vétérinaires d'urgence / DDPP</h4>
              <p class="small">${escapeHtml(local.ddpp)}</p>
              <a href="https://www.veterinaire.fr/" target="_blank" rel="noopener">Annuaire Ordre Vétérinaire ↗</a>
            </div>
            <div class="card">
              <h4>🦅 Faune sauvage en détresse</h4>
              <p class="small">${escapeHtml(local.fauneSauvage)}</p>
              <a href="https://www.reseau-soins-faune-sauvage.com/" target="_blank" rel="noopener">UFCS ↗</a> •
              <a href="https://www.hegalaldia.org/" target="_blank" rel="noopener">Hegalaldia ↗</a> •
              <a href="https://www.lpo.fr/" target="_blank" rel="noopener">LPO ↗</a>
            </div>
            <div class="card border-atteintes">
              <h4>🚧 Divagation sur voie publique</h4>
              <p class="small">En cas de danger immédiat pour la circulation (animal errant sur route/autoroute) : contactez sans délai le 17.</p>
              <a href="tel:17" class="btn btn-sm btn-danger" style="margin-top:4px;">📞 Appeler le 17 (Gendarmerie / Police)</a>
            </div>
          </div>
        </div>
      </div>
    `);
  }

  function openCriblageModal(opsItems) {
    if (state.edition !== "operationnel") return;
    openDynamicModal(`
      <div class="modal-card modal-danger" style="max-width:860px;">
        <div class="modal-header danger-header">
          <div>
            <span class="badge badge-danger">ÉDITION OPÉRATIONNELLE UNIQUEMENT</span>
            <h2>Criblage de modes opératoires (OSINT)</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal>✕</button>
        </div>
        <div class="modal-body">
          <p class="small muted">Matrice comparative des vecteurs, cibles, créneaux et niveaux de criticité issus exclusivement de sources ouvertes (presse, communiqués préfectoraux et judiciaires).</p>
          <table class="criblage-table">
            <thead>
              <tr>
                <th>Typologie</th>
                <th>Zone</th>
                <th>Vecteur / Mode opératoire</th>
                <th>Cible</th>
                <th>Créneau</th>
                <th>Récurrence</th>
                <th>Criticité</th>
              </tr>
            </thead>
            <tbody>
              ${opsItems.map((it) => `
                <tr>
                  <td><span class="badge badge-danger">${escapeHtml((it.tactical_type || "").toUpperCase())}</span></td>
                  <td>${escapeHtml(it.geo?.departement || it.geo?.pays || "")}</td>
                  <td>${escapeHtml(it.modus_operandi?.vecteur || "—")}</td>
                  <td>${escapeHtml(it.modus_operandi?.cible || "—")}</td>
                  <td>${escapeHtml(it.modus_operandi?.creneau || "—")}</td>
                  <td>${escapeHtml(it.modus_operandi?.recurrence || "—")}</td>
                  <td><strong>${it.modus_operandi?.criticite || "-"}/5</strong></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `);
  }

  function openShareModal() {
    const publicUrl = window.BEGIBERDE_CONFIG?.urls?.citoyen || location.origin;
    openDynamicModal(`
      <div class="modal-card" style="max-width:560px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-emerald">PARTAGE PUBLIC UNIQUEMENT</span>
            <h2>Partager BegiBerde (Édition Citoyen)</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal>✕</button>
        </div>
        <div class="modal-body">
          <div class="alert-box alert-info small">
            <strong>Rappel Article 4 de la Charte :</strong> Le bouton de partage diffuse exclusivement le lien public <strong>BegiBerde Citoyen</strong>. Le lien de l'édition Opérationnelle est strictement personnel et ne doit jamais être transféré à un tiers non habilité.
          </div>
          <div class="form-group">
            <label for="shareUrlInput">Lien public BegiBerde Citoyen :</label>
            <div class="inline-form">
              <input type="text" id="shareUrlInput" value="${escapeHtml(publicUrl)}" readonly>
              <button type="button" id="copyShareUrlBtn" class="btn btn-primary">Copier</button>
            </div>
          </div>
          <div class="form-group">
            <label for="shareNoteInput">Message d'accompagnement optionnel (contrôlé par safety_guard.js) :</label>
            <textarea id="shareNoteInput" rows="2" placeholder="Ex : Découvre BegiBerde, plateforme de veille écologique en sources ouvertes."></textarea>
          </div>
          <div class="btn-row">
            <button type="button" id="sendShareMailBtn" class="btn btn-emerald">✉️ Partager par e-mail</button>
            <button type="button" id="openCharterFromShareBtn" class="btn btn-secondary">📜 Relire la Charte</button>
          </div>
        </div>
      </div>
    `);

    const root = document.getElementById("dynamicModalRoot");
    root.querySelector("#copyShareUrlBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(publicUrl);
        window.BegiUI.toast("Lien BegiBerde Citoyen copié dans le presse-papiers.", "success");
      } catch {
        window.BegiUI.toast("Copiez le lien manuellement dans le champ ci-dessus.", "info");
      }
    });
    root.querySelector("#openCharterFromShareBtn").addEventListener("click", () => window.BegiAuth.openCharterModal());
    root.querySelector("#sendShareMailBtn").addEventListener("click", async () => {
      const note = root.querySelector("#shareNoteInput").value.trim();
      if (note) {
        const check = await window.SafetyGuard.inspectAndEnforce(note, "partage de l'application");
        if (!check.approved) return;
      }
      const subject = encodeURIComponent("Découvrir BegiBerde — Veille écologique en sources ouvertes");
      const body = encodeURIComponent(`${note || "Je vous partage la plateforme de veille écologique BegiBerde (Édition Citoyen)."}\n\nAccès : ${publicUrl}`);
      window.location.href = `mailto:?subject=${subject}&body=${body}`;
    });
  }

  function openModeratorRssHealthModal() {
    if (!state.user?.isModerator) return;
    const h = state.rssHealth || { summary: {}, feeds: [] };
    openDynamicModal(`
      <div class="modal-card" style="max-width:780px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">MODÉRATEUR • data/rss_health.json</span>
            <h2>Santé et auto-réparation des flux RSS OSINT</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal>✕</button>
        </div>
        <div class="modal-body">
          <div class="alert-box alert-info small">
            Dernière exécution : <strong>${escapeHtml(h.generated_at || "—")}</strong> •
            Sains : <strong>${h.summary?.healthy ?? 0}</strong> •
            Bascule miroir : <strong>${h.summary?.fallback_active ?? 0}</strong> •
            En veille (≥3 échecs) : <strong>${h.summary?.paused_cooldown ?? 0}</strong>
          </div>
          <table class="criblage-table">
            <thead>
              <tr><th>Flux</th><th>Statut</th><th>Latence</th><th>Échecs</th><th>URL active</th></tr>
            </thead>
            <tbody>
              ${(h.feeds || []).map((f) => `
                <tr>
                  <td><strong>${escapeHtml(f.name)}</strong></td>
                  <td><span class="badge ${f.status === "ok" ? "badge-emerald" : f.status === "fallback" ? "badge-orange" : "badge-danger"}">${escapeHtml(f.status)}</span></td>
                  <td>${f.latency_ms ?? "—"} ms</td>
                  <td>${f.consecutive_failures ?? 0}</td>
                  <td class="small"><a href="${escapeHtml(f.active_url || "#")}" target="_blank" rel="noopener">${escapeHtml(f.active_url || "")}</a></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `);
  }

  function openSyncModal() {
    openDynamicModal(`
      <div class="modal-card" style="max-width:520px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">SYNCHRONISATION MULTI-APPAREILS</span>
            <h2>Exporter / Importer mes préférences et favoris (.json)</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal>✕</button>
        </div>
        <div class="modal-body">
          <p class="small muted">Sauvegardez vos listes BCC/Cci, dossiers locaux, notes et favoris dans un fichier JSON portable, puis importez-le sur un autre appareil.</p>
          <div class="btn-row">
            <button type="button" id="doExportSyncBtn" class="btn btn-primary">⬇ Exporter (.json)</button>
            <button type="button" id="doImportSyncBtn" class="btn btn-emerald">⬆ Importer (.json)</button>
          </div>
        </div>
      </div>
    `);
    const root = document.getElementById("dynamicModalRoot");
    root.querySelector("#doExportSyncBtn").addEventListener("click", () => window.BegiAuth.exportUserPrefsJson());
    root.querySelector("#doImportSyncBtn").addEventListener("click", () => {
      document.getElementById("hiddenSyncFileInput").click();
    });
  }

  function openShortcutsModal() {
    openDynamicModal(`
      <div class="modal-card" style="max-width:560px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">ERGONOMIE & ACCESSIBILITÉ</span>
            <h2>Raccourcis clavier BegiBerde</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal>✕</button>
        </div>
        <div class="modal-body">
          <table class="criblage-table">
            <tbody>
              <tr><td><kbd>1</kbd> à <kbd>7</kbd></td><td>Naviguer directement vers l'onglet correspondant (4 réservé Opérationnel)</td></tr>
              <tr><td><kbd>H</kbd></td><td>Ouvrir Recherche et Archives OSINT</td></tr>
              <tr><td><kbd>A</kbd></td><td>Ouvrir le panneau d'urgence absolue (« Lancer une alerte »)</td></tr>
              <tr><td><kbd>F</kbd></td><td>Ouvrir « Alerte faune / divagation » (au niveau départemental)</td></tr>
              <tr><td><kbd>Z</kbd></td><td>Centrer / zoomer sur la sélection géographique et le masque GeoJSON</td></tr>
              <tr><td><kbd>M</kbd></td><td>Basculer l'affichage étendu de la carte</td></tr>
              <tr><td><kbd>S</kbd></td><td>Lancer ou arrêter la synthèse vocale (Web Speech API)</td></tr>
              <tr><td><kbd>D</kbd></td><td>Basculer le contraste sombre renforcé</td></tr>
              <tr><td><kbd>R</kbd></td><td>Réinitialiser tous les filtres géographiques et thématiques</td></tr>
              <tr><td><kbd>Espace</kbd></td><td>Mettre en pause / reprendre le News Ticker</td></tr>
              <tr><td><kbd>F5</kbd></td><td>Recharger veille_data.json, la carte, le ticker et la revue de presse</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `);
  }

  function openDynamicModal(innerHtml) {
    const root = document.getElementById("dynamicModalRoot");
    root.innerHTML = `<div class="modal-backdrop open">${innerHtml}</div>`;
    const backdrop = root.firstElementChild;
    const close = () => { root.innerHTML = ""; };
    backdrop.querySelectorAll("[data-close-modal]").forEach((b) => b.addEventListener("click", close));
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
  }

  // ---------- SYNTHÈSE VOCALE (Web Speech API) ----------
  function speakText(text) {
    if (!("speechSynthesis" in window)) {
      window.BegiUI.toast("Synthèse vocale non prise en charge par ce navigateur.", "warning");
      return;
    }
    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      if (!text) {
        window.BegiUI.toast("Lecture audio interrompue.", "info");
        return;
      }
    }
    if (!text) return;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "fr-FR";
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
    window.BegiUI.toast("Lecture audio en cours (appuyez sur S pour arrêter).", "info");
  }

  // ---------- NAVIGATION ONGLETS & ÉVÉNEMENTS ----------
  function switchTab(tabKey, persist = true) {
    if (tabKey === "activisme" && state.edition !== "operationnel") return;
    state.activeTab = tabKey;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabKey);
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabKey}`);
    });
    if (persist) persistFrozenSession();
  }

  let eventsBound = false;
  function bindUIEvents() {
    if (eventsBound) return;
    eventsBound = true;

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.getElementById("manualF5Btn").addEventListener("click", () => fetchAllData(true));
    document.getElementById("btnSearchArchives").addEventListener("click", () => window.BegiSearch.openModal(state.edition));
    document.getElementById("btnShareApp").addEventListener("click", openShareModal);
    document.getElementById("btnSyncJson").addEventListener("click", openSyncModal);
    document.getElementById("btnShortcutsHelp").addEventListener("click", openShortcutsModal);
    document.getElementById("moderatorHealthBtn").addEventListener("click", openModeratorRssHealthModal);
    document.getElementById("btnUrgenceAbsolue").addEventListener("click", openUrgenceAbsolueModal);
    document.getElementById("btnAlerteFaune").addEventListener("click", openAlerteFauneModal);
    document.getElementById("btnLogout").addEventListener("click", () => window.BegiAuth.logout(true));

    document.getElementById("btnFullscreen").addEventListener("click", () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    });

    document.getElementById("btnTickerToggle").addEventListener("click", toggleTicker);
    document.getElementById("btnToggleMapFocus").addEventListener("click", toggleMapExpanded);

    document.getElementById("toggleLegendBtn").addEventListener("click", () => {
      const body = document.getElementById("legendBody");
      const collapsed = body.classList.toggle("collapsed");
      document.getElementById("toggleLegendBtn").textContent = collapsed ? "Légende ▸" : "Légende ▾";
    });

    document.getElementById("hiddenSyncFileInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) {
        window.BegiAuth.importUserPrefsJson(file, () => renderAll());
      }
      e.target.value = "";
    });

    // Filtres géographiques en cascade
    document.getElementById("geoContinent").addEventListener("change", (e) => {
      state.filters.continent = e.target.value;
      state.filters.pays = "";
      state.filters.region = "";
      state.filters.departement = "";
      syncFilterControlsFromState();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("geoPays").addEventListener("change", (e) => {
      state.filters.pays = e.target.value;
      state.filters.region = "";
      state.filters.departement = "";
      syncFilterControlsFromState();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("geoRegion").addEventListener("change", (e) => {
      state.filters.region = e.target.value;
      state.filters.departement = "";
      syncFilterControlsFromState();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("geoDepartement").addEventListener("change", (e) => {
      state.filters.departement = e.target.value;
      updateFauneAlertButtonVisibility();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("filterDomain").addEventListener("change", (e) => {
      state.filters.domain = e.target.value;
      renderAll();
    });
    document.getElementById("filterTactical").addEventListener("change", (e) => {
      state.filters.tactical = e.target.value;
      renderAll();
    });

    document.getElementById("btnZoomGeo").addEventListener("click", focusSelectedGeo);
    document.getElementById("btnResetFilters").addEventListener("click", resetFilters);

    // Raccourcis clavier globaux (1-7, H, A, F, Z, M, S, D, R, Espace, F5)
    window.addEventListener("keydown", (e) => {
      if (e.key === "F5") {
        e.preventDefault();
        fetchAllData(true);
        return;
      }
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (document.getElementById("authOverlay") && !document.getElementById("authOverlay").hidden) return;

      const key = e.key.toLowerCase();
      const tabByKey = {
        "1": "atteintes", "2": "initiatives", "3": "fakenews",
        "4": "activisme", "5": "newsletter", "6": "dossiers", "7": "idees"
      };
      if (tabByKey[key]) {
        switchTab(tabByKey[key]);
      } else if (key === "h") {
        window.BegiSearch.openModal(state.edition);
      } else if (key === "a") {
        openUrgenceAbsolueModal();
      } else if (key === "f") {
        openAlerteFauneModal();
      } else if (key === "z") {
        focusSelectedGeo();
      } else if (key === "m") {
        toggleMapExpanded();
      } else if (key === "s") {
        if (window.speechSynthesis?.speaking) {
          speakText("");
        } else {
          const items = getFilteredItems();
          const summary = items.slice(0, 3).map((i) => i.title_fr || i.title).join(". ");
          speakText("Synthèse BegiBerde. " + (summary || "Aucune fiche sélectionnée."));
        }
      } else if (key === "d") {
        document.body.classList.toggle("high-contrast");
        window.BegiUI.toast("Contraste d'affichage ajusté.", "info");
      } else if (key === "r") {
        resetFilters();
      } else if (e.code === "Space") {
        e.preventDefault();
        toggleTicker();
      } else if (e.key === "Escape") {
        document.getElementById("dynamicModalRoot").innerHTML = "";
      }
    });
  }

  function resetFilters() {
    state.filters = { continent: "", pays: "", region: "", departement: "", domain: "all", tactical: "all" };
    syncFilterControlsFromState();
    focusSelectedGeo();
    renderAll();
    window.BegiUI.toast("Filtres réinitialisés (vue Monde).", "info");
  }

  function toggleTicker() {
    state.tickerPaused = !state.tickerPaused;
    const track = document.getElementById("newsTickerTrack");
    track.classList.toggle("paused", state.tickerPaused);
    document.getElementById("btnTickerToggle").textContent = state.tickerPaused ? "▶ Espace" : "⏸ Espace";
  }

  function toggleMapExpanded() {
    document.querySelector(".workspace-split").classList.toggle("map-expanded");
    setTimeout(() => leafletMap?.invalidateSize(), 200);
  }

  // ---------- PWA & SERVICE WORKER ----------
  function registerServiceWorker() {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }

  function setupInstallPrompt() {
    const btn = document.getElementById("btnPwaInstall");
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (btn) btn.hidden = false;
    });
    btn?.addEventListener("click", async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      btn.hidden = true;
    });
  }

  function escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  document.addEventListener("DOMContentLoaded", boot);

  return {
    onAuthReady,
    focusCoordinates,
    speakText,
    fetchAllData
  };
})();

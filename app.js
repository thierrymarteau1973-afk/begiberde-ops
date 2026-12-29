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
                "Rhône (69)": { bounds: [[45.45, 4.24], [46.31, 5.16]], center: [45.76, 4.83], zoom: 10 },
                "Isère (38)": { bounds: [[44.70, 4.74], [45.88, 6.36]], center: [45.26, 5.58], zoom: 9 }
              }
            },
            "Provence-Alpes-Côte d'Azur": {
              bounds: [[42.98, 4.23], [45.13, 7.72]],
              center: [43.95, 6.0],
              zoom: 7,
              departements: {
                "Bouches-du-Rhône (13)": { bounds: [[43.16, 4.23], [43.92, 5.82]], center: [43.53, 5.09], zoom: 9 },
                "Var (83)": { bounds: [[42.98, 5.65], [43.80, 6.94]], center: [43.40, 6.24], zoom: 9 },
                "Alpes-Maritimes (06)": { bounds: [[43.48, 6.63], [44.36, 7.72]], center: [43.93, 7.12], zoom: 9 }
              }
            },
            "Pays de la Loire": {
              bounds: [[46.27, -2.56], [48.57, 0.92]],
              center: [47.48, -0.82],
              zoom: 7,
              departements: {
                "Loire-Atlantique (44)": { bounds: [[46.86, -2.56], [47.84, -0.92]], center: [47.35, -1.70], zoom: 9 },
                "Vendée (85)": { bounds: [[46.27, -2.40], [47.09, -0.54]], center: [46.67, -1.43], zoom: 9 }
              }
            },
            "Normandie": {
              bounds: [[48.18, -1.95], [50.07, 1.80]],
              center: [49.18, 0.0],
              zoom: 7,
              departements: {
                "Seine-Maritime (76)": { bounds: [[49.24, 0.07], [50.07, 1.79]], center: [49.65, 1.03], zoom: 9 },
                "Calvados (14)": { bounds: [[48.75, -1.16], [49.43, 0.45]], center: [49.10, -0.37], zoom: 9 }
              }
            },
            "Hauts-de-France": {
              bounds: [[48.84, 1.38], [51.09, 4.26]],
              center: [49.97, 2.82],
              zoom: 7,
              departements: {
                "Nord (59)": { bounds: [[49.97, 2.07], [51.09, 4.23]], center: [50.53, 3.15], zoom: 9 },
                "Pas-de-Calais (62)": { bounds: [[50.02, 1.55], [51.01, 3.19]], center: [50.50, 2.35], zoom: 9 }
              }
            },
            "Grand Est": {
              bounds: [[47.42, 3.38], [49.61, 8.23]],
              center: [48.68, 5.80],
              zoom: 7,
              departements: {
                "Bas-Rhin (67)": { bounds: [[48.12, 6.94], [49.08, 8.23]], center: [48.60, 7.60], zoom: 9 },
                "Moselle (57)": { bounds: [[48.53, 5.89], [49.52, 7.64]], center: [49.04, 6.66], zoom: 9 }
              }
            },
            "Bourgogne-Franche-Comté": {
              bounds: [[46.16, 2.84], [48.40, 7.14]],
              center: [47.28, 4.99],
              zoom: 7,
              departements: {
                "Côte-d'Or (21)": { bounds: [[46.90, 4.06], [48.03, 5.52]], center: [47.42, 4.78], zoom: 9 }
              }
            },
            "Centre-Val de Loire": {
              bounds: [[46.35, 0.05], [48.94, 3.13]],
              center: [47.65, 1.65],
              zoom: 7,
              departements: {
                "Loiret (45)": { bounds: [[47.48, 1.51], [48.34, 3.13]], center: [47.91, 2.32], zoom: 9 }
              }
            },
            "Corse": {
              bounds: [[41.33, 8.54], [43.03, 9.56]],
              center: [42.15, 9.05],
              zoom: 8,
              departements: {
                "Corse-du-Sud (2A)": { bounds: [[41.33, 8.54], [42.38, 9.41]], center: [41.86, 8.98], zoom: 9 },
                "Haute-Corse (2B)": { bounds: [[41.85, 8.57], [43.03, 9.56]], center: [42.44, 9.21], zoom: 9 }
              }
            },
            "Guadeloupe (DOM)": {
              bounds: [[15.80, -61.85], [16.52, -61.00]],
              center: [16.25, -61.55],
              zoom: 9,
              departements: {
                "Guadeloupe (971)": { bounds: [[15.80, -61.85], [16.52, -61.00]], center: [16.25, -61.55], zoom: 10 }
              }
            },
            "Martinique (DOM)": {
              bounds: [[14.38, -61.24], [14.89, -60.80]],
              center: [14.64, -61.02],
              zoom: 10,
              departements: {
                "Martinique (972)": { bounds: [[14.38, -61.24], [14.89, -60.80]], center: [14.64, -61.02], zoom: 10 }
              }
            },
            "Guyane (DOM)": {
              bounds: [[2.10, -54.62], [5.76, -51.60]],
              center: [3.93, -53.13],
              zoom: 7,
              departements: {
                "Guyane (973)": { bounds: [[2.10, -54.62], [5.76, -51.60]], center: [3.93, -53.13], zoom: 7 }
              }
            },
            "La Réunion (DOM)": {
              bounds: [[-21.40, 55.20], [-20.86, 55.85]],
              center: [-21.11, 55.53],
              zoom: 10,
              departements: {
                "La Réunion (974)": { bounds: [[-21.40, 55.20], [-20.86, 55.85]], center: [-21.11, 55.53], zoom: 10 }
              }
            },
            "Mayotte (DOM)": {
              bounds: [[-13.02, 45.01], [-12.63, 45.32]],
              center: [-12.83, 45.17],
              zoom: 11,
              departements: {
                "Mayotte (976)": { bounds: [[-13.02, 45.01], [-12.63, 45.32]], center: [-12.83, 45.17], zoom: 11 }
              }
            },
            "Outre-mer — Collectivités (COM / TOM)": {
              bounds: [[-27.90, -178.20], [47.15, 168.20]],
              center: [-17.68, -149.41],
              zoom: 3,
              departements: {
                "Saint-Pierre-et-Miquelon (975)": { bounds: [[46.74, -56.42], [47.15, -56.12]], center: [46.89, -56.32], zoom: 10 },
                "Saint-Barthélemy (977)": { bounds: [[17.87, -62.88], [17.93, -62.78]], center: [17.90, -62.83], zoom: 12 },
                "Saint-Martin (978)": { bounds: [[18.04, -63.16], [18.13, -63.00]], center: [18.08, -63.06], zoom: 12 },
                "Wallis-et-Futuna (986)": { bounds: [[-14.37, -178.20], [-13.18, -176.10]], center: [-13.77, -177.15], zoom: 8 },
                "Polynésie française (987)": { bounds: [[-27.90, -154.80], [-7.80, -134.90]], center: [-17.68, -149.41], zoom: 6 },
                "Nouvelle-Calédonie (988)": { bounds: [[-22.75, 163.50], [-19.50, 168.20]], center: [-21.25, 165.45], zoom: 7 },
                "Terres australes et antarctiques françaises (984)": { bounds: [[-50.10, 50.00], [-37.70, 77.70]], center: [-49.35, 69.35], zoom: 5 }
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
      tactical: "all",
      periodDays: "all"
    },
    mapView: { lat: 46.6, lng: 2.2, zoom: 6 },
    publicItems: [],
    opsItems: [],
    rssHealth: null,
    tickerPaused: false,
    heatmapActive: false,
    highlightedItemId: null,
    translatedCards: {},
    deferredInstallPrompt: null
  };

  // Moteur carte (Leaflet par défaut, Google Maps si clé fournie)
  let leafletMap = null;
  let markersLayer = null;
  let heatmapLayer = null;
  let maskLayer = null;
  let markerById = new Map();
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
      const mv = snap.mapView;
      if (mv && Number.isFinite(mv.lat) && Number.isFinite(mv.lng) && Number.isFinite(mv.zoom) &&
          mv.lat >= -80 && mv.lat <= 80 && mv.lng >= -180 && mv.lng <= 180 && mv.zoom >= 2 && mv.zoom <= 18) {
        state.mapView = mv;
      } else {
        state.mapView = { lat: 46.6, lng: 2.2, zoom: 6 };
      }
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

  let leafletFallbackLoading = false;
  let mapResizeObserver = null;

  function loadLeafletFallbackFromJsDelivr() {
    if (leafletFallbackLoading) return;
    leafletFallbackLoading = true;
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(css);

    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
    script.crossOrigin = "";
    script.onload = () => {
      leafletFallbackLoading = false;
      initLeafletMap();
    };
    script.onerror = () => {
      leafletFallbackLoading = false;
      const el = document.getElementById("mapCanvas");
      if (el) {
        el.innerHTML = `<div style="padding:20px;color:#F8FAFC;font-size:14px;">⚠️ Impossible de charger la librairie cartographique (mode hors-ligne ou réseau bloqué). Vérifiez votre connexion puis appuyez sur <strong>F5</strong>.</div>`;
      }
    };
    document.head.appendChild(script);
  }

  function scheduleMapSizeRefresh() {
    if (!leafletMap) return;
    requestAnimationFrame(() => leafletMap?.invalidateSize({ animate: false }));
    setTimeout(() => leafletMap?.invalidateSize({ animate: false }), 160);
    setTimeout(() => leafletMap?.invalidateSize({ animate: false }), 600);
  }

  function initLeafletMap() {
    useGoogleMaps = false;
    if (leafletMap) {
      scheduleMapSizeRefresh();
      return;
    }
    const mapEl = document.getElementById("mapCanvas");
    if (!mapEl) return;
    if (!window.L) {
      mapEl.innerHTML = `<div style="padding:20px;color:#94A3B8;">Chargement de la carte de France (miroir de secours)...</div>`;
      loadLeafletFallbackFromJsDelivr();
      return;
    }
    mapEl.innerHTML = "";
    const lat = Number.isFinite(state.mapView?.lat) ? state.mapView.lat : 46.6;
    const lng = Number.isFinite(state.mapView?.lng) ? state.mapView.lng : 2.2;
    const zoom = Number.isFinite(state.mapView?.zoom) ? state.mapView.zoom : 6;

    leafletMap = L.map("mapCanvas", {
      center: [lat, lng],
      zoom,
      minZoom: 2,
      maxZoom: 18,
      zoomControl: true,
      scrollWheelZoom: true,
      wheelDebounceTime: 25,
      wheelPxPerZoomLevel: 40,
      zoomDelta: 1,
      zoomSnap: 0.5,
      worldCopyJump: true
    });
    leafletMap.scrollWheelZoom.enable();

    // Tuiles OpenStreetMap 100 % gratuites sans clé API (CARTO exige désormais une clé API payante)
    mapEl.classList.add("osm-dark-fallback");
    const primaryOsmLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(leafletMap);

    // Bascule automatique vers le miroir OpenStreetMap France si le serveur OSM principal échoue
    let osmLoaded = 0;
    let osmErrors = 0;
    let switchedToOsmFr = false;
    primaryOsmLayer.on("tileload", () => { osmLoaded += 1; });
    primaryOsmLayer.on("tileerror", () => {
      osmErrors += 1;
      if (!switchedToOsmFr && osmLoaded === 0 && osmErrors >= 4) {
        switchedToOsmFr = true;
        leafletMap.removeLayer(primaryOsmLayer);
        L.tileLayer("https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap France",
          subdomains: "abc",
          maxZoom: 19
        }).addTo(leafletMap);
        const badge = document.getElementById("mapEngineBadge");
        if (badge) badge.textContent = "Moteur : OpenStreetMap France Sombre";
      }
    });

    // Clustering intelligent si Leaflet.markercluster est chargé, sinon LayerGroup standard
    markersLayer = (typeof L.markerClusterGroup === "function")
      ? L.markerClusterGroup({ maxClusterRadius: 42, spiderfyOnMaxZoom: true }).addTo(leafletMap)
      : L.layerGroup().addTo(leafletMap);
    heatmapLayer = L.layerGroup().addTo(leafletMap);
    maskLayer = L.layerGroup().addTo(leafletMap);
    document.getElementById("mapEngineBadge").textContent = "Moteur : OpenStreetMap Sombre (Gratuit)";

    if (typeof ResizeObserver === "function" && !mapResizeObserver) {
      mapResizeObserver = new ResizeObserver(() => {
        leafletMap?.invalidateSize({ animate: false });
      });
      mapResizeObserver.observe(mapEl);
    }
    window.addEventListener("resize", () => leafletMap?.invalidateSize({ animate: false }));

    renderMapMarkers();
    updateGeoJsonMask();
    scheduleMapSizeRefresh();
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
    if (heatmapLayer) heatmapLayer.clearLayers();
    markerById.clear();

    items.forEach((item) => {
      if (typeof item.lat !== "number" || typeof item.lng !== "number") return;
      const color = getMarkerColor(item);
      const isSabotage = state.edition === "operationnel" &&
        item.category === "activisme" &&
        (item.tactical_type === "sabotage" || item.tactical_type === "ecoterrorisme");

      let marker;
      if (isSabotage) {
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
      // Lien bidirectionnel Carte -> Panneau de droite
      marker.on("click", () => highlightItemInPanel(item));
      marker.addTo(markersLayer);
      markerById.set(item.id, marker);

      // Couche Carte de chaleur (Heatmap Ops)
      if (state.heatmapActive && state.edition === "operationnel" && heatmapLayer) {
        const radMeters = item.category === "activisme" ? 28000 : 16000;
        L.circle([item.lat, item.lng], {
          radius: radMeters,
          color: "transparent",
          fillColor: item.category === "activisme" ? "#DC2626" : "#F97316",
          fillOpacity: item.category === "activisme" ? 0.34 : 0.2,
          interactive: false
        }).addTo(heatmapLayer);
      }
    });
  }

  function highlightItemInPanel(item) {
    if (!item) return;
    const targetTab = item.category === "activisme" ? "activisme"
      : item.category === "initiatives" ? "initiatives"
      : item.category === "fakenews" ? "fakenews" : "atteintes";
    if (targetTab === "activisme" && state.edition !== "operationnel") return;
    state.highlightedItemId = item.id;
    switchTab(targetTab);
    setTimeout(() => {
      document.querySelectorAll(".card-highlight").forEach((c) => c.classList.remove("card-highlight"));
      const card = document.querySelector(`[data-card-id="${CSS.escape(item.id)}"]`);
      if (card) {
        card.classList.add("card-highlight");
        card.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);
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

  // ---------- FILTRES GÉOGRAPHIQUES EN CASCADE (TOUJOURS ACCESSIBLES, SANS VERROUILLAGE) ----------
  function findGeoParents({ pays = "", region = "", departement = "" }) {
    for (const [cName, cNode] of Object.entries(GEO_TREE)) {
      for (const [pName, pNode] of Object.entries(cNode.pays || {})) {
        if (pays && pName === pays) {
          return { continent: cName, pays: pName };
        }
        for (const [rName, rNode] of Object.entries(pNode.regions || {})) {
          if (region && rName === region) {
            return { continent: cName, pays: pName, region: rName };
          }
          for (const dName of Object.keys(rNode.departements || {})) {
            if (departement && dName === departement) {
              return { continent: cName, pays: pName, region: rName, departement: dName };
            }
          }
        }
      }
    }
    return {};
  }

  function populateGeoDropdowns() {
    const contSel = document.getElementById("geoContinent");
    contSel.innerHTML = `<option value="">Tous continents</option>` +
      Object.keys(GEO_TREE).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    syncFilterControlsFromState();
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
    paysSel.disabled = false;
    const list = [];
    const continents = state.filters.continent ? [state.filters.continent] : Object.keys(GEO_TREE);
    continents.forEach((cName) => {
      const cNode = GEO_TREE[cName];
      if (!cNode?.pays) return;
      Object.keys(cNode.pays).forEach((p) => {
        if (!list.includes(p)) list.push(p);
      });
    });
    paysSel.innerHTML = `<option value="">Tous pays</option>` +
      list.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");
  }

  function updateCascadeRegion() {
    const regSel = document.getElementById("geoRegion");
    regSel.disabled = false;
    const list = [];
    const continents = state.filters.continent ? [state.filters.continent] : Object.keys(GEO_TREE);
    continents.forEach((cName) => {
      const cNode = GEO_TREE[cName];
      const paysList = state.filters.pays
        ? (cNode?.pays?.[state.filters.pays] ? [state.filters.pays] : [])
        : Object.keys(cNode?.pays || {});
      paysList.forEach((pName) => {
        const pNode = cNode.pays[pName];
        Object.keys(pNode?.regions || {}).forEach((r) => {
          if (!list.includes(r)) list.push(r);
        });
      });
    });
    regSel.innerHTML = `<option value="">Toutes régions</option>` +
      list.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
  }

  function updateCascadeDepartement() {
    const depSel = document.getElementById("geoDepartement");
    depSel.disabled = false;
    const list = [];
    const continents = state.filters.continent ? [state.filters.continent] : Object.keys(GEO_TREE);
    continents.forEach((cName) => {
      const cNode = GEO_TREE[cName];
      const paysList = state.filters.pays
        ? (cNode?.pays?.[state.filters.pays] ? [state.filters.pays] : [])
        : Object.keys(cNode?.pays || {});
      paysList.forEach((pName) => {
        const pNode = cNode.pays[pName];
        const regList = state.filters.region
          ? (pNode?.regions?.[state.filters.region] ? [state.filters.region] : [])
          : Object.keys(pNode?.regions || {});
        regList.forEach((rName) => {
          const rNode = pNode.regions[rName];
          Object.keys(rNode?.departements || {}).forEach((d) => {
            if (!list.includes(d)) list.push(d);
          });
        });
      });
    });
    depSel.innerHTML = `<option value="">Tous départements</option>` +
      list.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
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
      // Cadrage par défaut sur la France entière
      focusCoordinates(46.6, 2.2, 6);
    }
    updateGeoJsonMask();
  }

  function getFilteredItems() {
    const rawCombined = state.edition === "operationnel"
      ? [...state.publicItems, ...state.opsItems]
      : [...state.publicItems];
    const combined = window.BegiOpsTools ? window.BegiOpsTools.deduplicateItems(rawCombined) : rawCombined;

    const f = state.filters;
    const nowMs = Date.now();
    const maxDays = f.periodDays && f.periodDays !== "all" ? Number(f.periodDays) : null;

    return combined.filter((it) => {
      if (f.continent && it.geo?.continent !== f.continent) return false;
      if (f.pays && it.geo?.pays !== f.pays) return false;
      if (f.region && it.geo?.region !== f.region) return false;
      if (f.departement && it.geo?.departement !== f.departement) return false;
      if (f.domain !== "all" && it.domain !== f.domain) return false;
      if (state.edition === "operationnel" && f.tactical !== "all" && it.category === "activisme") {
        if (it.tactical_type !== f.tactical) return false;
      }
      if (maxDays && it.date) {
        const dMs = Date.parse(it.date);
        if (!Number.isNaN(dMs) && (nowMs - dMs) > maxDays * 86400000) return false;
      }
      return true;
    });
  }

  function getCurrentZoneLabel() {
    const f = state.filters;
    return f.departement || f.region || f.pays || f.continent || "Monde entier";
  }

  function renderFavoriteZonesBar() {
    const bar = document.getElementById("favZonesBar");
    if (!bar || !window.BegiOpsTools) return;
    const zones = window.BegiOpsTools.getFavoriteZones();
    bar.innerHTML = `<span class="fav-label">ZONES FAVORITES :</span>` +
      zones.map((z, idx) => `<button type="button" class="fav-chip" data-fav-idx="${idx}">${escapeHtml(z.label)}</button>`).join("");
    bar.querySelectorAll("[data-fav-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const z = zones[Number(btn.dataset.favIdx)];
        if (z) applyGeoShortcut(z.filters);
      });
    });
  }

  function applyGeoShortcut(geoFilters) {
    state.filters.continent = geoFilters.continent || "";
    state.filters.pays = geoFilters.pays || "";
    state.filters.region = geoFilters.region || "";
    state.filters.departement = geoFilters.departement || "";
    syncFilterControlsFromState();
    focusSelectedGeo();
    renderAll();
  }

  function updateTabBadges(items) {
    const counts = {
      atteintes: items.filter((i) => i.category === "atteintes").length,
      initiatives: items.filter((i) => i.category === "initiatives").length,
      fakenews: items.filter((i) => i.category === "fakenews").length,
      activisme: items.filter((i) => i.category === "activisme").length
    };
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const tab = btn.dataset.tab;
      let badge = btn.querySelector(".tab-count");
      if (counts[tab] !== undefined) {
        if (!badge) {
          badge = document.createElement("span");
          badge.className = "tab-count";
          btn.appendChild(badge);
        }
        badge.textContent = String(counts[tab]);
      }
    });
  }

  // ---------- RENDU GLOBAL ----------
  function renderAll() {
    switchTab(state.activeTab, false);
    renderFavoriteZonesBar();
    const items = getFilteredItems();
    updateTabBadges(items);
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
    scheduleMapSizeRefresh();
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
    const customCount = window.BegiOpsTools?.getCustomSources()?.length || 0;
    el.innerHTML = `
      <div class="panel-section">
        <div class="section-header-row">
          <h3>Activisme, Sabotages & Risques</h3>
        </div>
        <div class="btn-row" style="margin:0 0 10px;">
          <button type="button" id="btnCriblageOps" class="btn btn-xs btn-danger">🎯 Criblage & Frise</button>
          <button type="button" id="btnCustomUrlsOps" class="btn btn-xs btn-cyan">➕ Sources URL (${customCount})</button>
          <button type="button" id="btnTabExportMapOps" class="btn btn-xs btn-secondary">🗺️ Exporter carte / SIG</button>
        </div>
        <div class="alert-box alert-danger small">
          <strong>Accès restreint (Forces de l'ordre & Modérateur)</strong> — Veille OSINT uniquement. Aucune géolocalisation temps réel des forces de l'ordre ou des secours.
        </div>
        <div class="cards-stack">
          ${items.length ? items.map((it) => renderItemCard(it, true)).join("") : `<p class="muted">Aucun signalement OSINT opérationnel sur la zone sélectionnée.</p>`}
        </div>
      </div>
    `;
    el.querySelector("#btnCriblageOps")?.addEventListener("click", () => openCriblageModal(items));
    el.querySelector("#btnCustomUrlsOps")?.addEventListener("click", () => window.BegiOpsTools?.openCustomSourcesModal());
    el.querySelector("#btnTabExportMapOps")?.addEventListener("click", openMapExport);
    bindCardActions(el, items);
  }

  function renderItemCard(it, isOps = false) {
    const showOrig = Boolean(state.translatedCards[it.id]);
    const title = showOrig ? it.title : (it.title_fr || it.title);
    const summary = showOrig ? it.summary : (it.summary_fr || it.summary);
    const isForeign = it.lang && it.lang !== "fr";
    const rel = window.BegiOpsTools?.getSourceReliability(it) || { grade: "B", label: "OSINT" };

    return `
      <article class="card border-${it.category} ${state.highlightedItemId === it.id ? "card-highlight" : ""}" data-card-id="${escapeHtml(it.id)}">
        <div class="card-meta">
          <div style="display:flex;gap:4px;align-items:center;">
            <span class="badge badge-${it.category}">
              ${isOps && it.tactical_type ? escapeHtml(it.tactical_type.toUpperCase()) : escapeHtml(it.domain || it.category)}
            </span>
            <span class="badge badge-cyan" title="${escapeHtml(rel.label)}">Fiab. ${escapeHtml(rel.grade)}</span>
          </div>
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
        if (it && typeof it.lat === "number") {
          focusCoordinates(it.lat, it.lng, 10);
          const mk = markerById.get(it.id);
          if (mk && mk.openPopup) setTimeout(() => mk.openPopup(), 400);
        }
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
      <div class="modal-card modal-danger" style="max-width:880px;">
        <div class="modal-header danger-header">
          <div>
            <span class="badge badge-danger">ÉDITION OPÉRATIONNELLE UNIQUEMENT</span>
            <h2>Criblage de modes opératoires & Frise chronologique (OSINT)</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal>✕</button>
        </div>
        <div class="modal-body">
          <div class="section-header-row" style="flex-wrap:wrap;">
            <p class="small muted" style="margin:0;">Matrice comparative des vecteurs, cibles, créneaux et niveaux de criticité (sources ouvertes uniquement).</p>
            <div class="btn-row" style="margin:0;">
              <select id="criblageWindowSel" style="font-size:12px;">
                <option value="all">Frise : Toute période</option>
                <option value="30">30 derniers jours</option>
                <option value="90">90 derniers jours</option>
                <option value="365">12 derniers mois</option>
              </select>
              <button type="button" id="criblageHeatBtn" class="btn btn-xs btn-secondary">🔥 Basculer Heatmap</button>
              <button type="button" id="criblageExportBtn" class="btn btn-xs btn-primary">🗺️ Exporter Carte / SIG</button>
            </div>
          </div>
          <div id="criblageTableWrap"></div>
        </div>
      </div>
    `);

    const root = document.getElementById("dynamicModalRoot");
    const renderTable = () => {
      const win = root.querySelector("#criblageWindowSel").value;
      const nowMs = Date.now();
      const rows = opsItems.filter((it) => {
        if (win === "all" || !it.date) return true;
        const dMs = Date.parse(it.date);
        return Number.isNaN(dMs) || (nowMs - dMs) <= Number(win) * 86400000;
      });
      root.querySelector("#criblageTableWrap").innerHTML = `
        <table class="criblage-table">
          <thead>
            <tr>
              <th>Date</th><th>Typologie</th><th>Fiab.</th><th>Zone</th>
              <th>Vecteur / Mode opératoire</th><th>Cible</th><th>Créneau</th><th>Criticité</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((it) => {
              const rel = window.BegiOpsTools?.getSourceReliability(it) || { grade: "B" };
              return `<tr>
                <td>${escapeHtml(it.date || "")}</td>
                <td><span class="badge badge-danger">${escapeHtml((it.tactical_type || "").toUpperCase())}</span></td>
                <td><span class="badge badge-cyan">${escapeHtml(rel.grade)}</span></td>
                <td>${escapeHtml(it.geo?.departement || it.geo?.pays || "")}</td>
                <td>${escapeHtml(it.modus_operandi?.vecteur || "—")}</td>
                <td>${escapeHtml(it.modus_operandi?.cible || "—")}</td>
                <td>${escapeHtml(it.modus_operandi?.creneau || "—")}</td>
                <td><strong>${it.modus_operandi?.criticite || "-"}/5</strong></td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      `;
    };
    root.querySelector("#criblageWindowSel").addEventListener("change", renderTable);
    root.querySelector("#criblageHeatBtn").addEventListener("click", () => toggleHeatmap());
    root.querySelector("#criblageExportBtn").addEventListener("click", () => {
      root.innerHTML = "";
      openMapExport();
    });
    renderTable();
  }

  function openMapExport() {
    if (state.edition !== "operationnel") return;
    const centerZoom = getMapCenterZoom();
    let bounds = null;
    if (leafletMap) {
      const b = leafletMap.getBounds();
      bounds = { south: b.getSouth(), north: b.getNorth(), west: b.getWest(), east: b.getEast() };
    }
    window.BegiOpsTools?.openMapExportModal({
      items: getFilteredItems(),
      bounds,
      center: { lat: centerZoom.lat, lng: centerZoom.lng },
      zoom: centerZoom.zoom,
      zoneLabel: getCurrentZoneLabel(),
      edition: state.edition,
      showHeatmap: state.heatmapActive
    });
  }

  function toggleHeatmap() {
    if (state.edition !== "operationnel") return;
    state.heatmapActive = !state.heatmapActive;
    const btn = document.getElementById("btnToggleHeatmap");
    btn?.classList.toggle("active-heat", state.heatmapActive);
    renderMapMarkers();
    window.BegiUI.toast(state.heatmapActive ? "Carte de chaleur (Heatmap Ops) activée." : "Carte de chaleur désactivée.", "info");
  }

  function initSplitResizer() {
    const resizer = document.getElementById("splitResizer");
    const grid = document.getElementById("workspaceSplit");
    if (!resizer || !grid) return;
    let dragging = false;
    resizer.addEventListener("mousedown", () => {
      dragging = true;
      resizer.classList.add("dragging");
      document.body.style.cursor = "col-resize";
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const pct = Math.min(82, Math.max(38, (e.clientX / window.innerWidth) * 100));
      grid.style.gridTemplateColumns = `${pct.toFixed(1)}% 6px calc(${(100 - pct).toFixed(1)}% - 6px)`;
      leafletMap?.invalidateSize();
    });
    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove("dragging");
      document.body.style.cursor = "";
      leafletMap?.invalidateSize();
    });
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
              <tr><td><kbd>S</kbd></td><td>Activer / désactiver l'annonce vocale au survol de la souris</td></tr>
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

  // ---------- SYNTHÈSE VOCALE NATURELLE & ACCESSIBILITÉ HAUT-PARLEUR (Web Speech API) ----------
  const A11Y_HOVER_STORAGE_KEY = "begiberde_a11y_hover_v1";
  let a11yHoverMode = false;
  try {
    a11yHoverMode = localStorage.getItem(A11Y_HOVER_STORAGE_KEY) === "1";
  } catch { /* ignore */ }
  let lastHoveredEl = null;
  let hoverSpeakTimer = null;
  let preferredFrVoice = null;
  let preferredLocalFrVoice = null;
  const activeUtterances = new Set();

  function pickNaturalFrenchVoice(preferLocal = false) {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const frVoices = voices.filter((v) => /^fr(-|_)?/i.test(v.lang));
    if (!frVoices.length) return null;

    const localFrVoices = frVoices.filter((v) => v.localService);
    const searchPools = preferLocal && localFrVoices.length ? [localFrVoices, frVoices] : [frVoices];

    const priorityPatterns = preferLocal
      ? [
          /natural|neural/i,
          /denise|henri|vivienne|remy|eloise|brigitte/i,
          /hortense|paul|julie|claude|thomas|am[eé]lie|audrey/i
        ]
      : [
          /natural|neural/i,
          /denise|henri|vivienne|remy|eloise|brigitte/i,
          /hortense|paul|julie|claude|thomas|am[eé]lie|audrey/i,
          /google\s+fran[cç]ais/i
        ];

    for (const pool of searchPools) {
      for (const pat of priorityPatterns) {
        const found = pool.find((v) => pat.test(v.name));
        if (found) {
          if (preferLocal) preferredLocalFrVoice = found;
          else preferredFrVoice = found;
          return found;
        }
      }
      if (pool.length) {
        if (preferLocal) preferredLocalFrVoice = pool[0];
        else preferredFrVoice = pool[0];
        return pool[0];
      }
    }
    return frVoices[0];
  }

  if ("speechSynthesis" in window) {
    pickNaturalFrenchVoice(true);
    pickNaturalFrenchVoice(false);
    window.speechSynthesis.onvoiceschanged = () => {
      preferredLocalFrVoice = null;
      preferredFrVoice = null;
      pickNaturalFrenchVoice(true);
      pickNaturalFrenchVoice(false);
    };
  }

  function updateSpeakerButtonUi(isActive) {
    const btn = document.getElementById("btnA11ySpeaker");
    const ico = document.getElementById("a11ySpeakerIcon");
    const lbl = document.getElementById("a11ySpeakerLabel");
    if (!btn || !ico) return;
    btn.classList.toggle("speaking", Boolean(isActive));
    btn.setAttribute("aria-pressed", String(Boolean(isActive)));
    ico.textContent = isActive ? "🔊" : "🔇";
    if (lbl) lbl.textContent = isActive ? "Survol actif" : "Survol";
  }

  function splitIntoFluentChunks(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const sentences = clean.match(/[^.!?]+[.!?]*|[^.!?]+$/g) || [clean];
    const chunks = [];
    let current = "";
    for (const s of sentences) {
      if ((current + " " + s).length > 210 && current) {
        chunks.push(current.trim());
        current = s;
      } else {
        current = current ? `${current} ${s}` : s;
      }
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks;
  }

  let speakDelayTimer = null;

  function speakText(text, quiet = false, options = {}) {
    if (!("speechSynthesis" in window)) {
      if (!quiet) window.BegiUI.toast("Synthèse vocale non prise en charge par ce navigateur.", "warning");
      return;
    }
    clearTimeout(speakDelayTimer);
    const synth = window.speechSynthesis;
    const wasSpeaking = synth.speaking || synth.pending;
    if (wasSpeaking) {
      try { synth.cancel(); } catch { /* ignore */ }
      activeUtterances.clear();
      if (!text) {
        updateSpeakerButtonUi(a11yHoverMode);
        if (!quiet) window.BegiUI.toast("Lecture audio interrompue.", "info");
        return;
      }
    }
    if (!text) return;

    const preferLocal = Boolean(options.preferLocal);

    const startSpeak = (allowVoice = true) => {
      try {
        if (synth.paused) synth.resume();
      } catch { /* ignore */ }

      const voice = allowVoice
        ? (preferLocal
          ? (preferredLocalFrVoice || pickNaturalFrenchVoice(true))
          : (preferredFrVoice || pickNaturalFrenchVoice(false)))
        : null;

      const chunks = splitIntoFluentChunks(text);
      for (const chunk of chunks) {
        const utter = new SpeechSynthesisUtterance(chunk);
        utter.lang = "fr-FR";
        if (voice) utter.voice = voice;
        // Volume moyen confortable par défaut (65 %) + débit naturel fluide
        utter.volume = 0.65;
        utter.rate = 0.98;
        utter.pitch = 1.0;

        // Maintenir une référence forte évite le garbage collection prématuré sous Chrome Windows
        activeUtterances.add(utter);
        utter.onend = () => { activeUtterances.delete(utter); };
        utter.onerror = (ev) => {
          activeUtterances.delete(utter);
          const err = ev?.error || "";
          if (allowVoice && err && err !== "interrupted" && err !== "canceled") {
            // Repli immédiat sur la voix système par défaut si la voix choisie échoue
            startSpeak(false);
          }
        };
        synth.speak(utter);
      }
    };

    speakDelayTimer = setTimeout(() => startSpeak(true), wasSpeaking ? 35 : 0);
  }

  function cleanLabelText(raw) {
    return String(raw || "")
      .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function getAccessibleHoverLabel(el) {
    if (!el) return "";
    if (el.id === "btnA11ySpeaker") {
      return a11yHoverMode
        ? "Bouton accessibilité : annonce vocale au survol active. Cliquez pour désactiver."
        : "Bouton accessibilité : annonce vocale au survol désactivée. Cliquez pour activer.";
    }
    if (el.classList.contains("tab-btn")) {
      const clone = el.cloneNode(true);
      const countEl = clone.querySelector(".tab-count");
      const countTxt = countEl ? countEl.textContent.trim() : "";
      if (countEl) countEl.remove();
      const baseName = cleanLabelText(clone.textContent);
      return countTxt ? `Onglet ${baseName}, ${countTxt} fiches` : `Onglet ${baseName}`;
    }
    if (el.tagName === "SELECT") {
      const lbl = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : "";
      const selTxt = el.options?.[el.selectedIndex]?.text || "";
      if (el.disabled) {
        return `Menu ${lbl || "filtre"}, désactivé. Choisissez d'abord le niveau supérieur.`;
      }
      return `Menu ${lbl || "filtre"} : ${selTxt}`;
    }
    const clone = el.cloneNode(true);
    clone.querySelectorAll?.("kbd").forEach((k) => k.remove());
    const txt = cleanLabelText(clone.textContent);
    const aria = cleanLabelText(el.getAttribute("aria-label") || el.getAttribute("title"));
    return txt || aria;
  }

  function toggleAccessibilitySpeaker() {
    a11yHoverMode = !a11yHoverMode;
    try {
      localStorage.setItem(A11Y_HOVER_STORAGE_KEY, a11yHoverMode ? "1" : "0");
    } catch { /* ignore */ }
    updateSpeakerButtonUi(a11yHoverMode);
    if (a11yHoverMode) {
      speakText("Annonce vocale au survol activée. Passez la souris sur les onglets, les boutons ou ouvrez un menu déroulant pour les entendre.", true, { preferLocal: true });
      window.BegiUI.toast("🔊 Annonce vocale au survol activée (onglets, boutons et menus déroulants).", "success");
    } else {
      closeA11ySelectPopup();
      if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending) {
        window.speechSynthesis.cancel();
      }
      activeUtterances.clear();
      window.BegiUI.toast("🔇 Annonce vocale au survol désactivée.", "info");
    }
  }

  // Menu déroulant accessible dédié pour que le survol de CHAQUE option (départements, régions, filtres...) parle réellement sous Chrome
  let activeA11yPopup = null;
  function closeA11ySelectPopup() {
    if (activeA11yPopup) {
      activeA11yPopup.remove();
      activeA11yPopup = null;
    }
  }

  function openA11ySelectPopup(selectEl) {
    closeA11ySelectPopup();
    if (!selectEl || selectEl.disabled) return;
    const rect = selectEl.getBoundingClientRect();
    const popup = document.createElement("div");
    popup.className = "a11y-select-popup";
    popup.setAttribute("role", "listbox");
    const lbl = selectEl.id ? document.querySelector(`label[for="${selectEl.id}"]`)?.textContent : "Liste";
    popup.setAttribute("aria-label", lbl || "Options");

    const topPos = Math.min(window.innerHeight - 260, rect.bottom + 4);
    const leftPos = Math.min(window.innerWidth - Math.max(rect.width, 240) - 10, Math.max(8, rect.left));
    popup.style.top = `${Math.max(8, topPos)}px`;
    popup.style.left = `${leftPos}px`;
    popup.style.minWidth = `${Math.max(rect.width, 240)}px`;

    Array.from(selectEl.options).forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "a11y-select-opt";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(opt.selected));
      btn.textContent = opt.textContent;
      const announceOpt = () => {
        clearTimeout(hoverSpeakTimer);
        hoverSpeakTimer = setTimeout(() => speakText(opt.textContent, true, { preferLocal: true }), 80);
      };
      btn.addEventListener("mouseenter", announceOpt);
      btn.addEventListener("focus", announceOpt);
      btn.addEventListener("click", () => {
        selectEl.value = opt.value;
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
        closeA11ySelectPopup();
        speakText(`Sélectionné : ${opt.textContent}`, true, { preferLocal: true });
      });
      popup.appendChild(btn);
    });

    document.body.appendChild(popup);
    activeA11yPopup = popup;
    speakText(`Menu ${lbl || "déroulant"} ouvert. Survolez les choix avec la souris.`, true, { preferLocal: true });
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
    document.getElementById("btnA11ySpeaker")?.addEventListener("click", toggleAccessibilitySpeaker);
    updateSpeakerButtonUi(a11yHoverMode);

    // Annonce vocale au survol de la souris ET au focus clavier (onglets, boutons, menus, zones favorites, alertes)
    const triggerHoverSpeak = (rawTarget) => {
      if (!a11yHoverMode) return;
      const target = rawTarget?.closest?.(".tab-btn, button, a, select, .fav-chip, .pill, .map-pill-btn");
      if (!target || target === lastHoveredEl || target.classList.contains("a11y-select-opt")) return;
      lastHoveredEl = target;
      clearTimeout(hoverSpeakTimer);
      hoverSpeakTimer = setTimeout(() => {
        const label = getAccessibleHoverLabel(target);
        if (label) speakText(label, true, { preferLocal: true });
      }, 110);
    };
    document.addEventListener("mouseover", (e) => triggerHoverSpeak(e.target));
    document.addEventListener("focusin", (e) => triggerHoverSpeak(e.target));
    document.addEventListener("mouseout", (e) => {
      if (lastHoveredEl && !lastHoveredEl.contains(e.relatedTarget)) {
        lastHoveredEl = null;
      }
    });
    // Interception de tous les menus déroulants (<select>) en mode survol vocal pour annoncer chaque option (départements, régions, filtres...)
    document.addEventListener("mousedown", (e) => {
      if (!a11yHoverMode) return;
      const sel = e.target.closest?.("select");
      if (sel && !sel.disabled) {
        e.preventDefault();
        openA11ySelectPopup(sel);
        return;
      }
      if (activeA11yPopup && !activeA11yPopup.contains(e.target)) {
        closeA11ySelectPopup();
      }
    });
    document.addEventListener("change", (e) => {
      if (!a11yHoverMode) return;
      const sel = e.target.closest?.("select");
      if (sel && !activeA11yPopup) {
        const txt = sel.options?.[sel.selectedIndex]?.text || "";
        if (txt) speakText(`Sélectionné : ${txt}`, true, { preferLocal: true });
      }
    });
    document.getElementById("btnSpotlightSearch")?.addEventListener("click", () => {
      window.BegiOpsTools?.openSpotlightModal(getFilteredItems(), (it) => {
        if (typeof it.lat === "number") focusCoordinates(it.lat, it.lng, 10);
        highlightItemInPanel(it);
      }, applyGeoShortcut);
    });
    document.getElementById("btnMorningBrief")?.addEventListener("click", () => {
      window.BegiOpsTools?.openMorningBriefingModal(getFilteredItems(), getCurrentZoneLabel(), state.edition);
    });
    document.getElementById("btnPinFavZone")?.addEventListener("click", () => {
      window.BegiOpsTools?.pinCurrentZone(state.filters);
      renderFavoriteZonesBar();
    });
    document.getElementById("btnToggleHeatmap")?.addEventListener("click", toggleHeatmap);
    document.getElementById("btnExportMapOps")?.addEventListener("click", openMapExport);
    document.getElementById("btnZoomOutMap")?.addEventListener("click", () => {
      if (leafletMap) leafletMap.zoomOut(1);
      else if (googleMap) googleMap.setZoom(googleMap.getZoom() - 1);
    });
    document.getElementById("btnZoomInMap")?.addEventListener("click", () => {
      if (leafletMap) leafletMap.zoomIn(1);
      else if (googleMap) googleMap.setZoom(googleMap.getZoom() + 1);
    });
    document.getElementById("btnCenterFrance")?.addEventListener("click", () => {
      focusCoordinates(46.6, 2.2, 6);
    });
    document.getElementById("filterPeriod")?.addEventListener("change", (e) => {
      state.filters.periodDays = e.target.value;
      renderAll();
    });
    initSplitResizer();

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
      const val = e.target.value;
      if (val) {
        const parents = findGeoParents({ pays: val });
        if (parents.continent) state.filters.continent = parents.continent;
      }
      state.filters.pays = val;
      state.filters.region = "";
      state.filters.departement = "";
      syncFilterControlsFromState();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("geoRegion").addEventListener("change", (e) => {
      const val = e.target.value;
      if (val) {
        const parents = findGeoParents({ region: val });
        if (parents.continent) state.filters.continent = parents.continent;
        if (parents.pays) state.filters.pays = parents.pays;
      }
      state.filters.region = val;
      state.filters.departement = "";
      syncFilterControlsFromState();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("geoDepartement").addEventListener("change", (e) => {
      const val = e.target.value;
      if (val) {
        const parents = findGeoParents({ departement: val });
        if (parents.continent) state.filters.continent = parents.continent;
        if (parents.pays) state.filters.pays = parents.pays;
        if (parents.region) state.filters.region = parents.region;
      }
      state.filters.departement = val;
      syncFilterControlsFromState();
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

    // Raccourcis clavier globaux (Ctrl+K, 1-7, H, A, F, Z, M, S, D, R, Espace, F5)
    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("btnSpotlightSearch")?.click();
        return;
      }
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
      } else if (key === "+" || key === "=") {
        if (leafletMap) leafletMap.zoomIn(1);
        else if (googleMap) googleMap.setZoom(googleMap.getZoom() + 1);
      } else if (key === "-") {
        if (leafletMap) leafletMap.zoomOut(1);
        else if (googleMap) googleMap.setZoom(googleMap.getZoom() - 1);
      } else if (key === "m") {
        toggleMapExpanded();
      } else if (key === "s") {
        toggleAccessibilitySpeaker();
      } else if (key === "d") {
        document.body.classList.toggle("high-contrast");
        window.BegiUI.toast("Contraste d'affichage ajusté.", "info");
      } else if (key === "r") {
        resetFilters();
      } else if (e.code === "Space") {
        e.preventDefault();
        toggleTicker();
      } else if (e.key === "Escape") {
        closeA11ySelectPopup();
        document.getElementById("dynamicModalRoot").innerHTML = "";
      }
    });
  }

  function resetFilters() {
    state.filters = { continent: "", pays: "", region: "", departement: "", domain: "all", tactical: "all", periodDays: "all" };
    const pSel = document.getElementById("filterPeriod");
    if (pSel) pSel.value = "all";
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
      navigator.serviceWorker.register("sw.js").then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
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
    fetchAllData,
    openMapExport
  };
})();

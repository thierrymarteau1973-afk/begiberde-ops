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
  const FROZEN_STATE_KEY = "begiberde_frozen_session_v2";
  const RETENTION_DAYS = 15;
  const DEMO_ID_PREFIXES = [
    "att-64-", "att-33-", "att-40-", "att-29-", "att-br-",
    "ini-64-", "ini-es-", "ini-31-", "ini-ke-",
    "fak-fr-", "fak-us-", "fak-64-",
    "ops-sab-", "ops-zad-", "ops-eco-", "ops-act-",
    "arch-2026-"
  ];
  function isDemoItem(it) {
    const id = String(it?.id || "");
    return DEMO_ID_PREFIXES.some((p) => id.startsWith(p));
  }

  // Catalogue géographique complet et indépendant (6 continents, 28 pays, 19 régions FR/OM, 101 départements + 7 COM/TOM)
  const GEO_CATALOG = {
    continents: [
      { name: "Europe", center: [50.0, 10.0], zoom: 4, bounds: [[35, -12], [71, 45]] },
      { name: "Amérique du Nord", center: [44.0, -100.0], zoom: 3, bounds: [[15, -168], [72, -52]] },
      { name: "Amérique du Sud", center: [-15.0, -60.0], zoom: 3, bounds: [[-56, -82], [13, -34]] },
      { name: "Afrique", center: [2.0, 20.0], zoom: 3, bounds: [[-35, -18], [38, 52]] },
      { name: "Asie", center: [34.0, 95.0], zoom: 3, bounds: [[-10, 40], [72, 150]] },
      { name: "Océanie", center: [-22.0, 140.0], zoom: 4, bounds: [[-48, 110], [0, 180]] }
    ],
    pays: [
      { name: "France", continent: "Europe", center: [46.6, 2.2], zoom: 6, aliases: ["france"] },
      { name: "Allemagne", continent: "Europe", center: [51.16, 10.45], zoom: 6, aliases: ["germany", "allemagne"] },
      { name: "Belgique", continent: "Europe", center: [50.5, 4.47], zoom: 7, aliases: ["belgium", "belgique"] },
      { name: "Espagne", continent: "Europe", center: [40.4, -3.7], zoom: 6, aliases: ["spain", "espagne"] },
      { name: "Grèce", continent: "Europe", center: [39.07, 21.82], zoom: 6, aliases: ["greece", "grece"] },
      { name: "Italie", continent: "Europe", center: [42.5, 12.57], zoom: 6, aliases: ["italy", "italie"] },
      { name: "Norvège", continent: "Europe", center: [62.5, 10.0], zoom: 5, aliases: ["norway", "norvege"] },
      { name: "Pays-Bas", continent: "Europe", center: [52.13, 5.29], zoom: 7, aliases: ["netherlands", "pays bas"] },
      { name: "Pologne", continent: "Europe", center: [51.92, 19.15], zoom: 6, aliases: ["poland", "pologne"] },
      { name: "Portugal", continent: "Europe", center: [39.4, -8.22], zoom: 6, aliases: ["portugal"] },
      { name: "Royaume-Uni", continent: "Europe", center: [54.5, -2.5], zoom: 6, aliases: ["united kingdom", "great britain", "royaume uni"] },
      { name: "Russie", continent: "Europe", center: [61.5, 95.0], zoom: 3, aliases: ["russia", "russian federation", "russie"] },
      { name: "Suède", continent: "Europe", center: [62.0, 15.0], zoom: 5, aliases: ["sweden", "suede"] },
      { name: "Suisse", continent: "Europe", center: [46.82, 8.23], zoom: 7, aliases: ["switzerland", "suisse"] },
      { name: "Ukraine", continent: "Europe", center: [48.38, 31.17], zoom: 6, aliases: ["ukraine"] },
      { name: "Canada", continent: "Amérique du Nord", center: [56.13, -106.35], zoom: 4, aliases: ["canada"] },
      { name: "États-Unis", continent: "Amérique du Nord", center: [39.5, -98.35], zoom: 4, aliases: ["united states of america", "united states", "usa", "etats unis"] },
      { name: "Mexique", continent: "Amérique du Nord", center: [23.63, -102.55], zoom: 5, aliases: ["mexico", "mexique"] },
      { name: "Argentine", continent: "Amérique du Sud", center: [-38.42, -63.62], zoom: 4, aliases: ["argentina", "argentine"] },
      { name: "Brésil", continent: "Amérique du Sud", center: [-10.8, -53.2], zoom: 4, aliases: ["brazil", "bresil"] },
      { name: "Colombie", continent: "Amérique du Sud", center: [4.57, -74.3], zoom: 5, aliases: ["colombia", "colombie"] },
      { name: "Pérou", continent: "Amérique du Sud", center: [-9.19, -75.02], zoom: 5, aliases: ["peru", "perou"] },
      { name: "Afrique du Sud", continent: "Afrique", center: [-30.56, 22.94], zoom: 5, aliases: ["south africa", "afrique du sud"] },
      { name: "Kenya", continent: "Afrique", center: [-0.02, 37.91], zoom: 6, aliases: ["kenya"] },
      { name: "Maroc", continent: "Afrique", center: [31.79, -7.09], zoom: 6, aliases: ["morocco", "maroc"] },
      { name: "République démocratique du Congo", continent: "Afrique", center: [-2.88, 23.66], zoom: 5, aliases: ["democratic republic of the congo", "dem rep congo", "congo"] },
      { name: "Chine", continent: "Asie", center: [35.86, 104.2], zoom: 4, aliases: ["china", "chine"] },
      { name: "Inde", continent: "Asie", center: [20.59, 78.96], zoom: 5, aliases: ["india", "inde"] },
      { name: "Indonésie", continent: "Asie", center: [-0.79, 113.92], zoom: 5, aliases: ["indonesia", "indonesie"] },
      { name: "Japon", continent: "Asie", center: [36.2, 138.25], zoom: 5, aliases: ["japan", "japon"] },
      { name: "Australie", continent: "Océanie", center: [-25.27, 133.78], zoom: 4, aliases: ["australia", "australie"] }
    ],
    regions: [
      { name: "Auvergne-Rhône-Alpes", code: "84", center: [45.5, 4.8], zoom: 7 },
      { name: "Bourgogne-Franche-Comté", code: "27", center: [47.28, 4.99], zoom: 7 },
      { name: "Bretagne", code: "53", center: [48.2, -2.9], zoom: 8 },
      { name: "Centre-Val de Loire", code: "24", center: [47.55, 1.65], zoom: 7 },
      { name: "Corse", code: "94", center: [42.15, 9.05], zoom: 8 },
      { name: "Grand Est", code: "44", center: [48.68, 5.8], zoom: 7 },
      { name: "Hauts-de-France", code: "32", center: [49.97, 2.82], zoom: 7 },
      { name: "Île-de-France", code: "11", center: [48.85, 2.35], zoom: 9 },
      { name: "Normandie", code: "28", center: [49.18, 0.0], zoom: 7 },
      { name: "Nouvelle-Aquitaine", code: "75", center: [44.8, -0.3], zoom: 7 },
      { name: "Occitanie", code: "76", center: [43.7, 2.0], zoom: 7 },
      { name: "Pays de la Loire", code: "52", center: [47.48, -0.82], zoom: 7 },
      { name: "Provence-Alpes-Côte d'Azur", code: "93", center: [43.95, 6.0], zoom: 7 },
      { name: "Guadeloupe (DOM)", code: "01", center: [16.25, -61.55], zoom: 9 },
      { name: "Martinique (DOM)", code: "02", center: [14.64, -61.02], zoom: 10 },
      { name: "Guyane (DOM)", code: "03", center: [3.93, -53.13], zoom: 7 },
      { name: "La Réunion (DOM)", code: "04", center: [-21.11, 55.53], zoom: 10 },
      { name: "Mayotte (DOM)", code: "06", center: [-12.83, 45.17], zoom: 11 },
      { name: "Outre-mer — Collectivités (COM / TOM)", code: "COM", center: [-17.68, -149.41], zoom: 3 }
    ],
    departements: [
      { code: "01", name: "Ain (01)", region: "Auvergne-Rhône-Alpes", center: [46.10, 5.35], zoom: 9 },
      { code: "02", name: "Aisne (02)", region: "Hauts-de-France", center: [49.56, 3.56], zoom: 9 },
      { code: "03", name: "Allier (03)", region: "Auvergne-Rhône-Alpes", center: [46.39, 3.19], zoom: 9 },
      { code: "04", name: "Alpes-de-Haute-Provence (04)", region: "Provence-Alpes-Côte d'Azur", center: [44.11, 6.24], zoom: 9 },
      { code: "05", name: "Hautes-Alpes (05)", region: "Provence-Alpes-Côte d'Azur", center: [44.66, 6.26], zoom: 9 },
      { code: "06", name: "Alpes-Maritimes (06)", region: "Provence-Alpes-Côte d'Azur", center: [43.94, 7.12], zoom: 9 },
      { code: "07", name: "Ardèche (07)", region: "Auvergne-Rhône-Alpes", center: [44.75, 4.43], zoom: 9 },
      { code: "08", name: "Ardennes (08)", region: "Grand Est", center: [49.62, 4.64], zoom: 9 },
      { code: "09", name: "Ariège (09)", region: "Occitanie", center: [42.92, 1.50], zoom: 9 },
      { code: "10", name: "Aube (10)", region: "Grand Est", center: [48.30, 4.16], zoom: 9 },
      { code: "11", name: "Aude (11)", region: "Occitanie", center: [43.10, 2.41], zoom: 9 },
      { code: "12", name: "Aveyron (12)", region: "Occitanie", center: [44.28, 2.68], zoom: 9 },
      { code: "13", name: "Bouches-du-Rhône (13)", region: "Provence-Alpes-Côte d'Azur", center: [43.54, 5.09], zoom: 9 },
      { code: "14", name: "Calvados (14)", region: "Normandie", center: [49.10, -0.36], zoom: 9 },
      { code: "15", name: "Cantal (15)", region: "Auvergne-Rhône-Alpes", center: [45.05, 2.67], zoom: 9 },
      { code: "16", name: "Charente (16)", region: "Nouvelle-Aquitaine", center: [45.72, 0.20], zoom: 9 },
      { code: "17", name: "Charente-Maritime (17)", region: "Nouvelle-Aquitaine", center: [45.78, -0.82], zoom: 9 },
      { code: "18", name: "Cher (18)", region: "Centre-Val de Loire", center: [47.07, 2.49], zoom: 9 },
      { code: "19", name: "Corrèze (19)", region: "Nouvelle-Aquitaine", center: [45.36, 1.88], zoom: 9 },
      { code: "2A", name: "Corse-du-Sud (2A)", region: "Corse", center: [41.86, 8.99], zoom: 9 },
      { code: "2B", name: "Haute-Corse (2B)", region: "Corse", center: [42.39, 9.21], zoom: 9 },
      { code: "21", name: "Côte-d'Or (21)", region: "Bourgogne-Franche-Comté", center: [47.43, 4.77], zoom: 9 },
      { code: "22", name: "Côtes-d'Armor (22)", region: "Bretagne", center: [48.44, -2.86], zoom: 9 },
      { code: "23", name: "Creuse (23)", region: "Nouvelle-Aquitaine", center: [46.09, 2.02], zoom: 9 },
      { code: "24", name: "Dordogne (24)", region: "Nouvelle-Aquitaine", center: [45.10, 0.74], zoom: 9 },
      { code: "25", name: "Doubs (25)", region: "Bourgogne-Franche-Comté", center: [47.17, 6.36], zoom: 9 },
      { code: "26", name: "Drôme (26)", region: "Auvergne-Rhône-Alpes", center: [44.68, 5.17], zoom: 9 },
      { code: "27", name: "Eure (27)", region: "Normandie", center: [49.11, 1.00], zoom: 9 },
      { code: "28", name: "Eure-et-Loir (28)", region: "Centre-Val de Loire", center: [48.39, 1.37], zoom: 9 },
      { code: "29", name: "Finistère (29)", region: "Bretagne", center: [48.26, -4.06], zoom: 9 },
      { code: "30", name: "Gard (30)", region: "Occitanie", center: [43.99, 4.18], zoom: 9 },
      { code: "31", name: "Haute-Garonne (31)", region: "Occitanie", center: [43.36, 1.17], zoom: 9 },
      { code: "32", name: "Gers (32)", region: "Occitanie", center: [43.69, 0.45], zoom: 9 },
      { code: "33", name: "Gironde (33)", region: "Nouvelle-Aquitaine", center: [44.83, -0.58], zoom: 9 },
      { code: "34", name: "Hérault (34)", region: "Occitanie", center: [43.58, 3.37], zoom: 9 },
      { code: "35", name: "Ille-et-Vilaine (35)", region: "Bretagne", center: [48.15, -1.64], zoom: 9 },
      { code: "36", name: "Indre (36)", region: "Centre-Val de Loire", center: [46.78, 1.58], zoom: 9 },
      { code: "37", name: "Indre-et-Loire (37)", region: "Centre-Val de Loire", center: [47.26, 0.69], zoom: 9, aliases: ["tours", "touraine", "chinon"] },
      { code: "38", name: "Isère (38)", region: "Auvergne-Rhône-Alpes", center: [45.26, 5.58], zoom: 9 },
      { code: "39", name: "Jura (39)", region: "Bourgogne-Franche-Comté", center: [46.73, 5.70], zoom: 9 },
      { code: "40", name: "Landes (40)", region: "Nouvelle-Aquitaine", center: [43.97, -0.78], zoom: 9 },
      { code: "41", name: "Loir-et-Cher (41)", region: "Centre-Val de Loire", center: [47.62, 1.43], zoom: 9 },
      { code: "42", name: "Loire (42)", region: "Auvergne-Rhône-Alpes", center: [45.73, 4.17], zoom: 9 },
      { code: "43", name: "Haute-Loire (43)", region: "Auvergne-Rhône-Alpes", center: [45.13, 3.81], zoom: 9 },
      { code: "44", name: "Loire-Atlantique (44)", region: "Pays de la Loire", center: [47.36, -1.68], zoom: 9 },
      { code: "45", name: "Loiret (45)", region: "Centre-Val de Loire", center: [47.91, 2.34], zoom: 9, aliases: ["orleans", "orléans"] },
      { code: "46", name: "Lot (46)", region: "Occitanie", center: [44.62, 1.61], zoom: 9 },
      { code: "47", name: "Lot-et-Garonne (47)", region: "Nouvelle-Aquitaine", center: [44.37, 0.46], zoom: 9 },
      { code: "48", name: "Lozère (48)", region: "Occitanie", center: [44.52, 3.50], zoom: 9 },
      { code: "49", name: "Maine-et-Loire (49)", region: "Pays de la Loire", center: [47.39, -0.56], zoom: 9 },
      { code: "50", name: "Manche (50)", region: "Normandie", center: [49.08, -1.33], zoom: 9 },
      { code: "51", name: "Marne (51)", region: "Grand Est", center: [48.95, 4.24], zoom: 9 },
      { code: "52", name: "Haute-Marne (52)", region: "Grand Est", center: [48.11, 5.23], zoom: 9 },
      { code: "53", name: "Mayenne (53)", region: "Pays de la Loire", center: [48.15, -0.66], zoom: 9 },
      { code: "54", name: "Meurthe-et-Moselle (54)", region: "Grand Est", center: [48.79, 6.17], zoom: 9 },
      { code: "55", name: "Meuse (55)", region: "Grand Est", center: [48.99, 5.38], zoom: 9 },
      { code: "56", name: "Morbihan (56)", region: "Bretagne", center: [47.85, -2.81], zoom: 9 },
      { code: "57", name: "Moselle (57)", region: "Grand Est", center: [49.04, 6.66], zoom: 9 },
      { code: "58", name: "Nièvre (58)", region: "Bourgogne-Franche-Comté", center: [47.12, 3.50], zoom: 9 },
      { code: "59", name: "Nord (59)", region: "Hauts-de-France", center: [50.45, 3.22], zoom: 9 },
      { code: "60", name: "Oise (60)", region: "Hauts-de-France", center: [49.41, 2.43], zoom: 9 },
      { code: "61", name: "Orne (61)", region: "Normandie", center: [48.62, 0.13], zoom: 9 },
      { code: "62", name: "Pas-de-Calais (62)", region: "Hauts-de-France", center: [50.49, 2.29], zoom: 9 },
      { code: "63", name: "Puy-de-Dôme (63)", region: "Auvergne-Rhône-Alpes", center: [45.73, 3.14], zoom: 9 },
      { code: "64", name: "Pyrénées-Atlantiques (64)", region: "Nouvelle-Aquitaine", center: [43.26, -0.76], zoom: 9, aliases: ["bayonne", "pau", "biarritz", "pays basque"] },
      { code: "65", name: "Hautes-Pyrénées (65)", region: "Occitanie", center: [43.05, 0.16], zoom: 9 },
      { code: "66", name: "Pyrénées-Orientales (66)", region: "Occitanie", center: [42.60, 2.52], zoom: 9 },
      { code: "67", name: "Bas-Rhin (67)", region: "Grand Est", center: [48.67, 7.55], zoom: 9 },
      { code: "68", name: "Haut-Rhin (68)", region: "Grand Est", center: [47.86, 7.27], zoom: 9 },
      { code: "69", name: "Rhône (69)", region: "Auvergne-Rhône-Alpes", center: [45.87, 4.64], zoom: 10 },
      { code: "70", name: "Haute-Saône (70)", region: "Bourgogne-Franche-Comté", center: [47.64, 6.09], zoom: 9 },
      { code: "71", name: "Saône-et-Loire (71)", region: "Bourgogne-Franche-Comté", center: [46.64, 4.54], zoom: 9 },
      { code: "72", name: "Sarthe (72)", region: "Pays de la Loire", center: [47.99, 0.22], zoom: 9 },
      { code: "73", name: "Savoie (73)", region: "Auvergne-Rhône-Alpes", center: [45.48, 6.44], zoom: 9 },
      { code: "74", name: "Haute-Savoie (74)", region: "Auvergne-Rhône-Alpes", center: [46.03, 6.43], zoom: 9 },
      { code: "75", name: "Paris (75)", region: "Île-de-France", center: [48.856, 2.352], zoom: 12 },
      { code: "76", name: "Seine-Maritime (76)", region: "Normandie", center: [49.66, 1.03], zoom: 9 },
      { code: "77", name: "Seine-et-Marne (77)", region: "Île-de-France", center: [48.63, 2.93], zoom: 9 },
      { code: "78", name: "Yvelines (78)", region: "Île-de-France", center: [48.82, 1.84], zoom: 10 },
      { code: "79", name: "Deux-Sèvres (79)", region: "Nouvelle-Aquitaine", center: [46.56, -0.32], zoom: 9 },
      { code: "80", name: "Somme (80)", region: "Hauts-de-France", center: [49.96, 2.28], zoom: 9 },
      { code: "81", name: "Tarn (81)", region: "Occitanie", center: [43.78, 2.20], zoom: 9 },
      { code: "82", name: "Tarn-et-Garonne (82)", region: "Occitanie", center: [44.09, 1.28], zoom: 9 },
      { code: "83", name: "Var (83)", region: "Provence-Alpes-Côte d'Azur", center: [43.44, 6.24], zoom: 9 },
      { code: "84", name: "Vaucluse (84)", region: "Provence-Alpes-Côte d'Azur", center: [44.01, 5.18], zoom: 9 },
      { code: "85", name: "Vendée (85)", region: "Pays de la Loire", center: [46.68, -1.30], zoom: 9 },
      { code: "86", name: "Vienne (86)", region: "Nouvelle-Aquitaine", center: [46.56, 0.46], zoom: 9 },
      { code: "87", name: "Haute-Vienne (87)", region: "Nouvelle-Aquitaine", center: [45.89, 1.24], zoom: 9 },
      { code: "88", name: "Vosges (88)", region: "Grand Est", center: [48.20, 6.38], zoom: 9 },
      { code: "89", name: "Yonne (89)", region: "Bourgogne-Franche-Comté", center: [47.84, 3.56], zoom: 9 },
      { code: "90", name: "Territoire de Belfort (90)", region: "Bourgogne-Franche-Comté", center: [47.63, 6.93], zoom: 10 },
      { code: "91", name: "Essonne (91)", region: "Île-de-France", center: [48.52, 2.24], zoom: 10 },
      { code: "92", name: "Hauts-de-Seine (92)", region: "Île-de-France", center: [48.85, 2.25], zoom: 11 },
      { code: "93", name: "Seine-Saint-Denis (93)", region: "Île-de-France", center: [48.92, 2.48], zoom: 11 },
      { code: "94", name: "Val-de-Marne (94)", region: "Île-de-France", center: [48.78, 2.47], zoom: 11 },
      { code: "95", name: "Val-d'Oise (95)", region: "Île-de-France", center: [49.08, 2.13], zoom: 10 },
      { code: "971", name: "Guadeloupe (971)", region: "Guadeloupe (DOM)", center: [16.25, -61.55], zoom: 10 },
      { code: "972", name: "Martinique (972)", region: "Martinique (DOM)", center: [14.64, -61.02], zoom: 10 },
      { code: "973", name: "Guyane (973)", region: "Guyane (DOM)", center: [3.93, -53.13], zoom: 7 },
      { code: "974", name: "La Réunion (974)", region: "La Réunion (DOM)", center: [-21.11, 55.53], zoom: 10 },
      { code: "975", name: "Saint-Pierre-et-Miquelon (975)", region: "Outre-mer — Collectivités (COM / TOM)", center: [46.89, -56.32], zoom: 10 },
      { code: "976", name: "Mayotte (976)", region: "Mayotte (DOM)", center: [-12.83, 45.17], zoom: 11 },
      { code: "977", name: "Saint-Barthélemy (977)", region: "Outre-mer — Collectivités (COM / TOM)", center: [17.90, -62.83], zoom: 12 },
      { code: "978", name: "Saint-Martin (978)", region: "Outre-mer — Collectivités (COM / TOM)", center: [18.08, -63.06], zoom: 12 },
      { code: "984", name: "Terres australes et antarctiques françaises (984)", region: "Outre-mer — Collectivités (COM / TOM)", center: [-49.35, 69.35], zoom: 5 },
      { code: "986", name: "Wallis-et-Futuna (986)", region: "Outre-mer — Collectivités (COM / TOM)", center: [-13.77, -177.15], zoom: 8 },
      { code: "987", name: "Polynésie française (987)", region: "Outre-mer — Collectivités (COM / TOM)", center: [-17.68, -149.41], zoom: 8 },
      { code: "988", name: "Nouvelle-Calédonie (988)", region: "Outre-mer — Collectivités (COM / TOM)", center: [-21.25, 165.45], zoom: 7 }
    ]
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
      dateStart: "",
      dateEnd: ""
    },
    mapView: { lat: 46.6, lng: 2.2, zoom: 6 },
    publicItems: [],
    opsItems: [],
    archiveItems: [],
    rssHealth: null,
    tickerPaused: false,
    heatmapActive: false,
    contoursActive: true,
    legendExpandedInPanel: false,
    basemapId: "dark",
    mapCustom: {
      brightness: 100,
      contrast: 100,
      saturate: 100,
      tileOpacity: 100,
      contourColor: "#22D3EE",
      contourWeight: 1.0,
      maskOpacity: 66,
      markerRadius: 8,
      showSatelliteLabels: true
    },
    highlightedItemId: null,
    translatedCards: {},
    deferredInstallPrompt: null
  };

  const MAP_PREFS_STORAGE_KEY = "begiberde_map_prefs_v1";
  const DEFAULT_MAP_CUSTOM = {
    brightness: 100,
    contrast: 100,
    saturate: 100,
    tileOpacity: 100,
    contourColor: "#22D3EE",
    contourWeight: 1.0,
    maskOpacity: 66,
    markerRadius: 8,
    showSatelliteLabels: true
  };

  // Catalogue de fonds de carte 100 % gratuits (sans clé API) avec aperçus et miroirs de secours automatiques
  const MAP_BASEMAPS = [
    {
      id: "dark",
      name: "Obsidienne Sombre",
      desc: "Mode nuit haute lisibilité",
      isDark: true,
      previewBg: "linear-gradient(135deg, #0b1325 0%, #16243d 52%, #08101f 100%)",
      previewUrl: "https://a.basemaps.cartocdn.com/dark_all/5/16/11.png",
      previewFallbackUrl: "https://b.basemaps.cartocdn.com/dark_all/5/16/11.png",
      sources: [
        {
          url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
          options: { attribution: "&copy; OpenStreetMap &copy; CARTO", subdomains: "abcd", maxZoom: 20, crossOrigin: "anonymous" },
          baseFilter: ""
        },
        {
          url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          options: { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19, crossOrigin: "anonymous" },
          baseFilter: "invert(100%) hue-rotate(180deg) brightness(95%) contrast(98%) saturate(85%)"
        },
        {
          url: "https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png",
          options: { attribution: "&copy; OpenStreetMap France", subdomains: "abc", maxZoom: 19 },
          baseFilter: "invert(100%) hue-rotate(180deg) brightness(95%) contrast(98%) saturate(85%)"
        }
      ]
    },
    {
      id: "voyager",
      name: "Voyager Couleur",
      desc: "Routes, villes et reliefs clairs",
      isDark: false,
      previewBg: "linear-gradient(135deg, #d7e7f2 0%, #ebe7d8 55%, #c5dfb8 100%)",
      previewUrl: "https://a.basemaps.cartocdn.com/rastertiles/voyager/5/16/11.png",
      previewFallbackUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/5/11/16",
      sources: [
        {
          url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
          options: { attribution: "&copy; OpenStreetMap &copy; CARTO", subdomains: "abcd", maxZoom: 20, crossOrigin: "anonymous" },
          baseFilter: ""
        },
        {
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
          options: { attribution: "Tiles &copy; Esri", maxZoom: 19, crossOrigin: "anonymous" },
          baseFilter: ""
        }
      ]
    },
    {
      id: "light",
      name: "Clair Épuré",
      desc: "Fond clair sobre (jour / export)",
      isDark: false,
      previewBg: "linear-gradient(135deg, #e2e8f0 0%, #f8fafc 55%, #cbd5e1 100%)",
      previewUrl: "https://a.basemaps.cartocdn.com/light_all/5/16/11.png",
      previewFallbackUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/5/11/16",
      sources: [
        {
          url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
          options: { attribution: "&copy; OpenStreetMap &copy; CARTO", subdomains: "abcd", maxZoom: 20, crossOrigin: "anonymous" },
          baseFilter: ""
        },
        {
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
          options: { attribution: "Tiles &copy; Esri", maxZoom: 16, crossOrigin: "anonymous" },
          baseFilter: ""
        }
      ]
    },
    {
      id: "satellite",
      name: "Satellite HD",
      desc: "Imagerie aérienne & repères",
      isDark: true,
      previewBg: "linear-gradient(135deg, #1b3626 0%, #284734 45%, #12263a 100%)",
      previewUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/5/11/16",
      previewFallbackUrl: "https://a.basemaps.cartocdn.com/rastertiles/voyager/5/16/11.png",
      labelOverlayUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      sources: [
        {
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          options: { attribution: "Tiles &copy; Esri &mdash; World Imagery", maxZoom: 19, crossOrigin: "anonymous" },
          baseFilter: ""
        },
        {
          url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
          options: { attribution: "&copy; OpenStreetMap &copy; CARTO", subdomains: "abcd", maxZoom: 20, crossOrigin: "anonymous" },
          baseFilter: ""
        }
      ]
    },
    {
      id: "topo",
      name: "Relief & Topo",
      desc: "Montagnes, forêts & cours d'eau",
      isDark: false,
      previewBg: "linear-gradient(135deg, #c9d9be 0%, #dfd7bf 50%, #9ec2d8 100%)",
      previewUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/5/11/16",
      previewFallbackUrl: "https://a.tile.opentopomap.org/5/16/11.png",
      sources: [
        {
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
          options: { attribution: "Tiles &copy; Esri &mdash; World Topo", maxZoom: 19, crossOrigin: "anonymous" },
          baseFilter: ""
        },
        {
          url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
          options: { attribution: "&copy; OpenTopoMap (CC-BY-SA)", subdomains: "abc", maxZoom: 17, crossOrigin: "anonymous" },
          baseFilter: ""
        }
      ]
    },
    {
      id: "osm",
      name: "OpenStreetMap",
      desc: "Carte routière et locale détaillée",
      isDark: false,
      previewBg: "linear-gradient(135deg, #d8e5c8 0%, #f2efe9 55%, #aad3df 100%)",
      previewUrl: "https://tile.openstreetmap.org/5/16/11.png",
      previewFallbackUrl: "https://a.basemaps.cartocdn.com/rastertiles/voyager/5/16/11.png",
      sources: [
        {
          url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          options: { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19, crossOrigin: "anonymous" },
          baseFilter: ""
        },
        {
          url: "https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png",
          options: { attribution: "&copy; OpenStreetMap France", subdomains: "abc", maxZoom: 19 },
          baseFilter: ""
        },
        {
          url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
          options: { attribution: "&copy; OpenStreetMap &copy; CARTO", subdomains: "abcd", maxZoom: 20, crossOrigin: "anonymous" },
          baseFilter: ""
        }
      ]
    }
  ];

  // Moteur carte (Leaflet par défaut, Google Maps si clé fournie)
  let leafletMap = null;
  let currentTileLayer = null;
  let currentLabelOverlayLayer = null;
  let activeSourceBaseFilter = "";
  let basemapLoadToken = 0;
  let markersLayer = null;
  let heatmapLayer = null;
  let maskLayer = null;
  let contoursLayer = null;
  let selectedBorderLayer = null;
  let geoBordersCache = { countries: null, regions: null, departements: null };
  let markerById = new Map();
  let googleMap = null;
  let googleMarkers = [];
  let useGoogleMaps = false;

  function loadMapPreferences() {
    try {
      const raw = localStorage.getItem(MAP_PREFS_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved.basemapId === "string" && MAP_BASEMAPS.some((b) => b.id === saved.basemapId)) {
        state.basemapId = saved.basemapId;
      }
      if (saved && saved.mapCustom && typeof saved.mapCustom === "object") {
        const merged = Object.assign({}, DEFAULT_MAP_CUSTOM, saved.mapCustom);
        const clampNum = (v, min, max, fb) => {
          const n = Number(v);
          return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
        };
        merged.brightness = clampNum(merged.brightness, 60, 150, 100);
        merged.contrast = clampNum(merged.contrast, 60, 160, 100);
        merged.saturate = clampNum(merged.saturate, 0, 180, 100);
        merged.tileOpacity = clampNum(merged.tileOpacity, 35, 100, 100);
        merged.contourWeight = clampNum(merged.contourWeight, 0.5, 3.0, 1.0);
        merged.maskOpacity = clampNum(merged.maskOpacity, 0, 85, 66);
        merged.markerRadius = clampNum(merged.markerRadius, 5, 14, 8);
        state.mapCustom = merged;
      }
    } catch {
      // ignore
    }
  }

  function saveMapPreferences() {
    try {
      localStorage.setItem(MAP_PREFS_STORAGE_KEY, JSON.stringify({
        basemapId: state.basemapId,
        mapCustom: state.mapCustom
      }));
    } catch {
      // ignore
    }
  }

  function getActiveBasemapMeta() {
    return MAP_BASEMAPS.find((b) => b.id === state.basemapId) || MAP_BASEMAPS[0];
  }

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
    loadMapPreferences();
    applyRoleVisibility();
    bindUIEvents();
    populateGeoDropdowns();
    renderBasemapMenu();
    renderMapCustomizePanel();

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

    // Vérification non bloquante d'Ollama (Llama 3) à l'ouverture de l'application
    checkAndDisplayOllamaNotice();
  }

  async function checkAndDisplayOllamaNotice() {
    const banner = document.getElementById("ollamaNoticeBanner");
    const btn = document.getElementById("btnOllamaConfig");
    if (!window.BegiOllama) return;
    const status = await window.BegiOllama.checkConnection();
    if (btn) {
      btn.textContent = status.online ? `🤖 Ollama (${status.model.split(":")[0]})` : "🤖 Ollama";
      btn.classList.toggle("btn-emerald", Boolean(status.online));
      btn.classList.toggle("btn-secondary", !status.online);
    }
    if (banner) {
      const dismissed = localStorage.getItem("begiberde_ollama_banner_dismissed") === "1";
      banner.hidden = status.online || dismissed;
    }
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
    renderMapCustomizePanel();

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
      const cleanPub = snap.publicItems.filter((it) => !isDemoItem(it));
      if (cleanPub.length === 0) return false;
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
      state.publicItems = cleanPub;
      state.opsItems = state.edition === "operationnel" ? (snap.opsItems || []).filter((it) => !isDemoItem(it)) : [];
      state.rssHealth = state.user.isModerator ? snap.rssHealth : null;
      syncFilterControlsFromState();
      window.BegiScience?.load().then(() => window.BegiScience.render());
      window.BegiSearch?.loadArchives().then((recs) => {
        state.archiveItems = (recs || []).filter((r) => !isDemoItem(r) && (state.edition === "operationnel" || (r.visibility !== "operationnel" && r.category !== "activisme")));
      });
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
        state.publicItems = (pubJson.items || []).filter((it) => !isDemoItem(it));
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
          state.opsItems = (opsJson.items || []).filter((it) => !isDemoItem(it));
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
    const archRecords = await window.BegiSearch?.loadArchives();
    state.archiveItems = (archRecords || []).filter(
      (r) => !isDemoItem(r) && (state.edition === "operationnel" || (r.visibility !== "operationnel" && r.category !== "activisme"))
    );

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
    const engineBadge = document.getElementById("mapEngineBadge");
    if (engineBadge) engineBadge.textContent = "Moteur : Google Maps Sombre";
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
      zoomControl: false,
      scrollWheelZoom: false,
      zoomDelta: 1,
      zoomSnap: 1,
      worldCopyJump: true
    });

    // Gestionnaire de molette dédié (zoom avant ET dézoom arrière garantis à chaque cran sous Chrome Windows)
    let lastWheelZoomAt = 0;
    mapEl.addEventListener("wheel", (ev) => {
      if (ev.target.closest?.(".leaflet-popup-content, .map-legend, .basemap-dropdown, .map-customize-panel")) return;
      ev.preventDefault();
      ev.stopPropagation();
      const now = Date.now();
      if (now - lastWheelZoomAt < 110) return;
      const dy = ev.deltaY;
      if (!dy) return;
      lastWheelZoomAt = now;
      const curZoom = leafletMap.getZoom();
      const step = dy < 0 ? 1 : -1;
      const nextZoom = Math.max(2, Math.min(18, Math.round(curZoom) + step));
      if (nextZoom === curZoom) return;
      const latLng = leafletMap.mouseEventToLatLng(ev);
      leafletMap.setZoomAround(latLng, nextZoom, { animate: true });
    }, { passive: false, capture: true });

    // Couches vectorielles & marqueurs (avant chargement du fond actif)
    markersLayer = (typeof L.markerClusterGroup === "function")
      ? L.markerClusterGroup({ maxClusterRadius: 42, spiderfyOnMaxZoom: true }).addTo(leafletMap)
      : L.layerGroup().addTo(leafletMap);
    heatmapLayer = L.layerGroup().addTo(leafletMap);
    contoursLayer = L.layerGroup().addTo(leafletMap);
    selectedBorderLayer = L.layerGroup().addTo(leafletMap);
    maskLayer = L.layerGroup().addTo(leafletMap);

    // Chargement du fond de carte sélectionné (avec miroirs automatiques sans clé API)
    applyBasemapLayer(state.basemapId, { silent: true });

    if (typeof ResizeObserver === "function" && !mapResizeObserver) {
      mapResizeObserver = new ResizeObserver(() => {
        leafletMap?.invalidateSize({ animate: false });
      });
      mapResizeObserver.observe(mapEl);
    }
    window.addEventListener("resize", () => leafletMap?.invalidateSize({ animate: false }));

    loadAdministrativeContours();
    renderMapMarkers();
    updateGeoJsonMask();
    scheduleMapSizeRefresh();
  }

  function applyBasemapLayer(basemapId, options = {}) {
    const meta = MAP_BASEMAPS.find((b) => b.id === basemapId) || MAP_BASEMAPS[0];
    state.basemapId = meta.id;
    saveMapPreferences();

    const badge = document.getElementById("mapEngineBadge");
    if (badge) badge.textContent = `Fond : ${meta.name}`;
    const btnMenu = document.getElementById("btnBasemapMenu");
    if (btnMenu) btnMenu.textContent = `🗺️ ${meta.name} ▾`;

    renderBasemapMenu();
    updateCustomizePanelHeader();

    if (!leafletMap) return;

    const mapEl = document.getElementById("mapCanvas");
    if (mapEl) {
      mapEl.classList.remove("osm-dark-fallback");
      mapEl.style.background = meta.isDark ? "#060B16" : "#CBD5E1";
    }

    const token = ++basemapLoadToken;
    const isHttpOrigin = location.protocol === "http:" || location.protocol === "https:";

    const mountSource = (srcIdx, allowCors = isHttpOrigin) => {
      if (token !== basemapLoadToken || !leafletMap) return;
      const src = meta.sources[srcIdx];
      if (!src) {
        // Si tous les miroirs de ce fond ont échoué, basculer automatiquement sur un autre fond disponible
        const fallbackBasemap = MAP_BASEMAPS.find((b) => b.id !== meta.id && (b.id === "voyager" || b.id === "dark" || b.id === "topo"));
        if (fallbackBasemap && !options.isEmergencyFallback) {
          window.BegiUI.toast(`Le serveur « ${meta.name} » ne répond pas — bascule automatique vers ${fallbackBasemap.name}.`, "warning");
          applyBasemapLayer(fallbackBasemap.id, { silent: true, isEmergencyFallback: true });
        }
        return;
      }

      if (currentTileLayer) {
        try { leafletMap.removeLayer(currentTileLayer); } catch { /* ignore */ }
        currentTileLayer = null;
      }
      if (currentLabelOverlayLayer) {
        try { leafletMap.removeLayer(currentLabelOverlayLayer); } catch { /* ignore */ }
        currentLabelOverlayLayer = null;
      }

      activeSourceBaseFilter = src.baseFilter || "";
      const tileOpts = Object.assign({ maxZoom: 19 }, src.options || {});
      if (!allowCors) {
        delete tileOpts.crossOrigin;
      }
      const layer = L.tileLayer(src.url, tileOpts);
      let loadedCount = 0;
      let errorCount = 0;
      let switched = false;

      const advanceFallback = () => {
        if (token !== basemapLoadToken || switched) return;
        switched = true;
        // Si le blocage vient du mode CORS (crossOrigin), retenter la même source sans CORS avant de changer de miroir
        if (allowCors && src.options && src.options.crossOrigin) {
          mountSource(srcIdx, false);
        } else {
          mountSource(srcIdx + 1, isHttpOrigin);
        }
      };

      const stallTimer = setTimeout(() => {
        if (token === basemapLoadToken && !switched && loadedCount === 0) {
          advanceFallback();
        }
      }, 6500);

      layer.on("tileload", () => {
        if (token !== basemapLoadToken) return;
        loadedCount += 1;
        clearTimeout(stallTimer);
      });
      layer.on("tileerror", () => {
        if (token !== basemapLoadToken || switched) return;
        errorCount += 1;
        if ((loadedCount === 0 && errorCount >= 3) || (loadedCount < 2 && errorCount >= 7)) {
          clearTimeout(stallTimer);
          advanceFallback();
        }
      });
      layer.on("remove", () => clearTimeout(stallTimer));

      layer.addTo(leafletMap);
      layer.bringToBack();
      currentTileLayer = layer;

      // Surcouche optionnelle des noms et frontières sur le fond Satellite
      syncSatelliteLabelsOverlay();
      // Appliquer immédiatement la personnalisation en cours sur le fond sélectionné
      applyMapCustomization(false);
    };

    mountSource(0, isHttpOrigin);

    if (!options.silent) {
      window.BegiUI.toast(`🗺️ Fond de carte actif : ${meta.name} (personnalisation conservée).`, "success");
    }
  }

  function syncSatelliteLabelsOverlay() {
    if (!leafletMap) return;
    const meta = getActiveBasemapMeta();
    const shouldShow = meta.id === "satellite" && Boolean(meta.labelOverlayUrl) && Boolean(state.mapCustom.showSatelliteLabels);
    if (shouldShow) {
      if (!currentLabelOverlayLayer) {
        const labelOpts = { maxZoom: 19, opacity: 0.9 };
        if (location.protocol === "http:" || location.protocol === "https:") {
          labelOpts.crossOrigin = "anonymous";
        }
        currentLabelOverlayLayer = L.tileLayer(meta.labelOverlayUrl, labelOpts).addTo(leafletMap);
      }
    } else if (currentLabelOverlayLayer) {
      try { leafletMap.removeLayer(currentLabelOverlayLayer); } catch { /* ignore */ }
      currentLabelOverlayLayer = null;
    }
  }

  function applyMapCustomization(redrawVectorLayers = true) {
    const c = state.mapCustom || DEFAULT_MAP_CUSTOM;
    const mapEl = document.getElementById("mapCanvas");
    if (mapEl) {
      const tilePane = mapEl.querySelector(".leaflet-tile-pane");
      if (tilePane) {
        const userFilter = `brightness(${c.brightness}%) contrast(${c.contrast}%) saturate(${c.saturate}%)`;
        tilePane.style.filter = activeSourceBaseFilter ? `${activeSourceBaseFilter} ${userFilter}` : userFilter;
        tilePane.style.opacity = String(Math.max(0.35, Math.min(1, Number(c.tileOpacity || 100) / 100)));
      }
    }
    syncSatelliteLabelsOverlay();
    if (redrawVectorLayers) {
      renderAdministrativeContours();
      updateGeoJsonMask(false);
      renderMapMarkers();
    }
    saveMapPreferences();
  }

  function renderBasemapMenu() {
    const menu = document.getElementById("basemapDropdownMenu");
    if (!menu) return;
    menu.innerHTML = `
      <div class="basemap-dropdown-header">
        <span>🗺️ Choisir un fond de carte</span>
        <span class="small muted">${MAP_BASEMAPS.length} styles</span>
      </div>
      <div class="basemap-grid">
        ${MAP_BASEMAPS.map((b) => {
          const isActive = b.id === state.basemapId;
          return `
            <button type="button" class="basemap-option ${isActive ? "active" : ""}" role="menuitemradio" aria-checked="${isActive}" data-basemap-id="${escapeHtml(b.id)}">
              <div class="basemap-thumb" style="background:${b.previewBg};">
                <img src="${escapeHtml(b.previewUrl)}" alt="Aperçu ${escapeHtml(b.name)}" loading="lazy" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${escapeHtml(b.previewFallbackUrl || "")}';}else{this.style.display='none';}">
                ${isActive ? `<span class="basemap-thumb-badge">Actif ✓</span>` : ""}
              </div>
              <div class="basemap-meta">
                <span class="basemap-name">${escapeHtml(b.name)}</span>
                <span class="basemap-desc">${escapeHtml(b.desc)}</span>
              </div>
            </button>
          `;
        }).join("")}
      </div>
    `;
    menu.querySelectorAll("[data-basemap-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const chosenId = btn.dataset.basemapId;
        applyBasemapLayer(chosenId, { silent: false });
        closeBasemapMenu();
      });
    });
  }

  function closeBasemapMenu() {
    const menu = document.getElementById("basemapDropdownMenu");
    const btn = document.getElementById("btnBasemapMenu");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function closeMapCustomizePanel() {
    const panel = document.getElementById("mapCustomizePanel");
    const btn = document.getElementById("btnCustomizeMap");
    if (panel) panel.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function updateCustomizePanelHeader() {
    const el = document.getElementById("mapCustActiveBasemapName");
    const meta = getActiveBasemapMeta();
    if (el) el.textContent = meta.name;
    const satRow = document.getElementById("mapCustSatLabelsRow");
    if (satRow) satRow.hidden = meta.id !== "satellite";
  }

  function renderMapCustomizePanel() {
    const panel = document.getElementById("mapCustomizePanel");
    if (!panel) return;
    const c = state.mapCustom || DEFAULT_MAP_CUSTOM;
    const meta = getActiveBasemapMeta();
    const isOps = state.edition === "operationnel";
    panel.innerHTML = `
      <div class="map-cust-header">
        <div>
          <h4>🎨 Affichage &amp; Couches</h4>
          <div class="map-cust-active-base">Fond actif : <strong id="mapCustActiveBasemapName">${escapeHtml(meta.name)}</strong></div>
        </div>
        <button type="button" id="btnCloseCustomizePanel" class="btn-icon" aria-label="Fermer">✕</button>
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><span>Couches &amp; repères</span></div>
        <div class="btn-row" style="margin-top:4px;">
          <button type="button" id="panelToggleContoursBtn" class="btn btn-xs ${state.contoursActive ? "btn-cyan" : "btn-secondary"}">
            🗺️ Contours : ${state.contoursActive ? "Activés" : "Masqués"}
          </button>
          ${isOps ? `<button type="button" id="panelToggleHeatmapBtn" class="btn btn-xs ${state.heatmapActive ? "btn-danger" : "btn-secondary"}">🔥 Heatmap : ${state.heatmapActive ? "Activée" : "Masquée"}</button>` : ""}
          <button type="button" id="panelToggleLegendBtn" class="btn btn-xs ${state.legendExpandedInPanel ? "btn-emerald" : "btn-secondary"}" aria-expanded="${state.legendExpandedInPanel ? "true" : "false"}">
            📋 Légende ${state.legendExpandedInPanel ? "▴" : "▾"}
          </button>
        </div>
        <div id="panelLegendContent" class="legend-body" style="margin-top:8px;padding:8px;border-radius:8px;background:rgba(15,23,42,0.85);border:1px solid var(--border);" ${state.legendExpandedInPanel ? "" : "hidden"}>
          <div class="legend-row"><span class="swatch swatch-orange"></span> Atteintes au climat</div>
          <div class="legend-row"><span class="swatch swatch-emerald"></span> Initiatives positives</div>
          <div class="legend-row"><span class="swatch swatch-violet"></span> Fake news / Désinfo</div>
          <div class="legend-row"><span class="swatch swatch-sky"></span> Études scientifiques</div>
          ${isOps ? `<div class="legend-row"><span class="swatch swatch-red"></span> Activisme / Risques (Ops)</div><div class="legend-row"><span class="swatch-triangle"></span> Sabotage / Écoterrorisme (Ops)</div>` : ""}
          <div class="legend-row"><span class="swatch swatch-cyan"></span> Focus géographique GeoJSON</div>
        </div>
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><span>Ambiances rapides (sur ce fond)</span></div>
        <div class="map-cust-presets">
          <button type="button" class="map-cust-preset-btn" data-cust-preset="normal">Normal</button>
          <button type="button" class="map-cust-preset-btn" data-cust-preset="vivid">Contraste +</button>
          <button type="button" class="map-cust-preset-btn" data-cust-preset="night">Nocturne doux</button>
          <button type="button" class="map-cust-preset-btn" data-cust-preset="mono">Sobre (N&amp;B)</button>
        </div>
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><label for="custBrightness">Luminosité du fond</label><span class="map-cust-val" id="valCustBrightness">${c.brightness}%</span></div>
        <input type="range" id="custBrightness" min="60" max="150" step="5" value="${c.brightness}">
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><label for="custContrast">Contraste du fond</label><span class="map-cust-val" id="valCustContrast">${c.contrast}%</span></div>
        <input type="range" id="custContrast" min="60" max="160" step="5" value="${c.contrast}">
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><label for="custSaturate">Saturation des couleurs</label><span class="map-cust-val" id="valCustSaturate">${c.saturate}%</span></div>
        <input type="range" id="custSaturate" min="0" max="180" step="5" value="${c.saturate}">
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><label for="custTileOpacity">Opacité du fond de carte</label><span class="map-cust-val" id="valCustTileOpacity">${c.tileOpacity}%</span></div>
        <input type="range" id="custTileOpacity" min="35" max="100" step="5" value="${c.tileOpacity}">
      </div>

      <div class="map-cust-group" id="mapCustSatLabelsRow" ${meta.id === "satellite" ? "" : "hidden"}>
        <label class="checkbox-label" style="font-size:12px;">
          <input type="checkbox" id="custSatLabels" ${c.showSatelliteLabels ? "checked" : ""}>
          <span>Afficher noms de villes &amp; frontières (Satellite)</span>
        </label>
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><label for="custContourColor">Contours (couleur &amp; épaisseur)</label><span class="map-cust-val" id="valCustContourWeight">${Number(c.contourWeight).toFixed(1)} px</span></div>
        <div class="map-cust-color-row">
          <input type="color" id="custContourColor" value="${escapeHtml(c.contourColor)}" title="Couleur des contours administratifs">
          <input type="range" id="custContourWeight" min="0.5" max="3.0" step="0.25" value="${c.contourWeight}">
        </div>
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><label for="custMaskOpacity">Assombrissement hors-zone</label><span class="map-cust-val" id="valCustMaskOpacity">${c.maskOpacity}%</span></div>
        <input type="range" id="custMaskOpacity" min="0" max="85" step="5" value="${c.maskOpacity}">
      </div>

      <div class="map-cust-group">
        <div class="map-cust-label-row"><label for="custMarkerRadius">Taille des marqueurs</label><span class="map-cust-val" id="valCustMarkerRadius">${c.markerRadius} px</span></div>
        <input type="range" id="custMarkerRadius" min="5" max="14" step="1" value="${c.markerRadius}">
      </div>

      <div class="map-cust-footer">
        <button type="button" id="btnResetMapCustom" class="btn btn-xs btn-secondary">↺ Réinitialiser</button>
        <button type="button" id="btnSwitchBasemapFromCust" class="btn btn-xs btn-cyan">🗺️ Changer de fond</button>
      </div>
    `;

    panel.querySelector("#btnCloseCustomizePanel")?.addEventListener("click", closeMapCustomizePanel);
    panel.querySelector("#panelToggleContoursBtn")?.addEventListener("click", () => {
      toggleContours();
      renderMapCustomizePanel();
    });
    panel.querySelector("#panelToggleHeatmapBtn")?.addEventListener("click", () => {
      toggleHeatmap();
      renderMapCustomizePanel();
    });
    panel.querySelector("#panelToggleLegendBtn")?.addEventListener("click", () => {
      state.legendExpandedInPanel = !state.legendExpandedInPanel;
      renderMapCustomizePanel();
    });

    const bindRange = (id, key, valId, suffix, redrawVectors = false) => {
      const inp = panel.querySelector(`#${id}`);
      const lbl = panel.querySelector(`#${valId}`);
      inp?.addEventListener("input", () => {
        const num = Number(inp.value);
        state.mapCustom[key] = num;
        if (lbl) lbl.textContent = suffix === " px" && key === "contourWeight" ? `${num.toFixed(1)} px` : `${num}${suffix}`;
        applyMapCustomization(redrawVectors);
      });
    };

    bindRange("custBrightness", "brightness", "valCustBrightness", "%", false);
    bindRange("custContrast", "contrast", "valCustContrast", "%", false);
    bindRange("custSaturate", "saturate", "valCustSaturate", "%", false);
    bindRange("custTileOpacity", "tileOpacity", "valCustTileOpacity", "%", false);
    bindRange("custContourWeight", "contourWeight", "valCustContourWeight", " px", true);
    bindRange("custMaskOpacity", "maskOpacity", "valCustMaskOpacity", "%", true);
    bindRange("custMarkerRadius", "markerRadius", "valCustMarkerRadius", " px", true);

    panel.querySelector("#custContourColor")?.addEventListener("input", (e) => {
      state.mapCustom.contourColor = e.target.value;
      applyMapCustomization(true);
    });
    panel.querySelector("#custSatLabels")?.addEventListener("change", (e) => {
      state.mapCustom.showSatelliteLabels = Boolean(e.target.checked);
      applyMapCustomization(false);
    });

    const PRESETS = {
      normal: { brightness: 100, contrast: 100, saturate: 100, tileOpacity: 100 },
      vivid: { brightness: 105, contrast: 130, saturate: 120, tileOpacity: 100 },
      night: { brightness: 78, contrast: 112, saturate: 85, tileOpacity: 95 },
      mono: { brightness: 100, contrast: 115, saturate: 0, tileOpacity: 95 }
    };
    panel.querySelectorAll("[data-cust-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = PRESETS[btn.dataset.custPreset];
        if (!p) return;
        Object.assign(state.mapCustom, p);
        applyMapCustomization(false);
        renderMapCustomizePanel();
        window.BegiUI.toast(`Ambiance appliquée sur le fond « ${getActiveBasemapMeta().name} ».`, "info");
      });
    });

    panel.querySelector("#btnResetMapCustom")?.addEventListener("click", () => {
      state.mapCustom = Object.assign({}, DEFAULT_MAP_CUSTOM);
      applyMapCustomization(true);
      renderMapCustomizePanel();
      window.BegiUI.toast(`Personnalisation réinitialisée sur « ${getActiveBasemapMeta().name} ».`, "info");
    });

    panel.querySelector("#btnSwitchBasemapFromCust")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const menu = document.getElementById("basemapDropdownMenu");
      const btn = document.getElementById("btnBasemapMenu");
      if (menu && btn) {
        menu.hidden = false;
        btn.setAttribute("aria-expanded", "true");
      }
    });
  }

  function normalizeGeoName(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/[-_'’]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  async function fetchFirstJson(urls) {
    for (const url of urls) {
      try {
        const resp = await fetch(url);
        if (resp.ok) return await resp.json();
      } catch { /* essayer le miroir suivant */ }
    }
    return null;
  }

  async function loadAdministrativeContours() {
    if (!leafletMap || !contoursLayer) return;
    const [countries, regions, departements] = await Promise.all([
      geoBordersCache.countries
        ? Promise.resolve(geoBordersCache.countries)
        : fetchFirstJson([
            "data/geo/countries.geojson",
            "https://raw.githubusercontent.com/johan/world.geo.json/master/countries.geo.json"
          ]),
      geoBordersCache.regions
        ? Promise.resolve(geoBordersCache.regions)
        : fetchFirstJson([
            "data/geo/regions.geojson",
            "https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/regions-avec-outre-mer.geojson",
            "https://geo.api.gouv.fr/regions?format=geojson&geometry=contour"
          ]),
      geoBordersCache.departements
        ? Promise.resolve(geoBordersCache.departements)
        : fetchFirstJson([
            "data/geo/departements.geojson",
            "https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements-avec-outre-mer.geojson",
            "https://geo.api.gouv.fr/departements?format=geojson&geometry=contour"
          ])
    ]);
    if (countries) geoBordersCache.countries = countries;
    if (regions) geoBordersCache.regions = regions;
    if (departements) geoBordersCache.departements = departements;

    renderAdministrativeContours();
    updateGeoJsonMask();
  }

  function renderAdministrativeContours() {
    if (!leafletMap || !contoursLayer) return;
    contoursLayer.clearLayers();
    if (!state.contoursActive) return;

    const c = state.mapCustom || DEFAULT_MAP_CUSTOM;
    const depColor = c.contourColor || "#22D3EE";
    const wScale = Math.max(0.5, Math.min(3.0, Number(c.contourWeight || 1.0)));

    // 1. Contours fins des pays (monde)
    if (geoBordersCache.countries) {
      L.geoJSON(geoBordersCache.countries, {
        style: {
          color: "#94A3B8",
          weight: 0.9 * wScale,
          opacity: 0.5,
          fill: false
        },
        interactive: false
      }).addTo(contoursLayer);
    }

    // 2. Contours fins des départements de France (101 dép. + DROM-COM)
    if (geoBordersCache.departements) {
      L.geoJSON(geoBordersCache.departements, {
        style: {
          color: depColor,
          weight: 0.75 * wScale,
          opacity: 0.62,
          dashArray: "3 3",
          fillColor: depColor,
          fillOpacity: 0.01
        },
        onEachFeature: (feature, layer) => {
          const nom = feature.properties?.nom || feature.properties?.name || "";
          const code = feature.properties?.code || "";
          if (nom) {
            layer.bindTooltip(code ? `${nom} (${code})` : nom, { sticky: true, direction: "top" });
          }
        }
      }).addTo(contoursLayer);
    }

    // 3. Contours fins des régions de France (métropole + DOM)
    if (geoBordersCache.regions) {
      L.geoJSON(geoBordersCache.regions, {
        style: {
          color: depColor,
          weight: 1.2 * wScale,
          opacity: 0.78,
          fill: false
        },
        interactive: false
      }).addTo(contoursLayer);
    }
  }

  function toggleContours() {
    state.contoursActive = !state.contoursActive;
    const btn = document.getElementById("btnToggleContours");
    btn?.classList.toggle("active-contours", state.contoursActive);
    renderAdministrativeContours();
    window.BegiUI.toast(
      state.contoursActive
        ? "🗺️ Contours des pays, régions et départements affichés."
        : "Contours administratifs masqués.",
      "info"
    );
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

  // Extraction des anneaux extérieurs GeoJSON pour découper un masque inversé exact (tout l'extérieur assombri)
  function extractOuterRings(featureList) {
    const holes = [];
    for (const ft of featureList) {
      const g = ft?.geometry;
      if (!g) continue;
      if (g.type === "Polygon" && Array.isArray(g.coordinates?.[0])) {
        holes.push(g.coordinates[0]);
      } else if (g.type === "MultiPolygon" && Array.isArray(g.coordinates)) {
        for (const poly of g.coordinates) {
          if (Array.isArray(poly?.[0])) holes.push(poly[0]);
        }
      }
    }
    return holes;
  }

  function findMatchedGeoFeatures() {
    const f = state.filters;
    if (f.departement && geoBordersCache.departements?.features) {
      const codeMatch = f.departement.match(/\(([^)]+)\)/);
      const wantedCode = codeMatch ? codeMatch[1].trim().toUpperCase() : "";
      const wantedName = normalizeGeoName(f.departement);
      const found = geoBordersCache.departements.features.find((ft) => {
        const p = ft.properties || {};
        if (wantedCode && String(p.code || "").toUpperCase() === wantedCode) return true;
        return normalizeGeoName(p.nom || p.name) === wantedName;
      });
      return found ? [found] : [];
    }
    if (f.region) {
      if (f.region.includes("COM / TOM") && geoBordersCache.departements?.features) {
        const comCodes = new Set(["975", "977", "978", "984", "986", "987", "988"]);
        return geoBordersCache.departements.features.filter((ft) => comCodes.has(String(ft.properties?.code || "")));
      }
      if (geoBordersCache.regions?.features) {
        const regMeta = GEO_CATALOG.regions.find((r) => r.name === f.region);
        const wantedName = normalizeGeoName(f.region);
        const found = geoBordersCache.regions.features.find((ft) => {
          const p = ft.properties || {};
          if (regMeta?.code && String(p.code || "") === regMeta.code) return true;
          return normalizeGeoName(p.nom || p.name) === wantedName;
        });
        return found ? [found] : [];
      }
    }
    if (f.pays && geoBordersCache.countries?.features) {
      const pMeta = GEO_CATALOG.pays.find((p) => p.name === f.pays);
      const wantedKey = normalizeGeoName(f.pays);
      const candidates = pMeta?.aliases ? pMeta.aliases.map(normalizeGeoName) : [wantedKey];
      const found = geoBordersCache.countries.features.find((ft) => {
        const n = normalizeGeoName(ft.properties?.name || ft.properties?.nom);
        return candidates.includes(n);
      });
      return found ? [found] : [];
    }
    if (f.continent && geoBordersCache.countries?.features) {
      const aliasSet = new Set();
      GEO_CATALOG.pays
        .filter((p) => p.continent === f.continent)
        .forEach((p) => (p.aliases || [p.name]).forEach((a) => aliasSet.add(normalizeGeoName(a))));
      return geoBordersCache.countries.features.filter((ft) => {
        const n = normalizeGeoName(ft.properties?.name || ft.properties?.nom);
        return aliasSet.has(n);
      });
    }
    return [];
  }

  // Masque assombri sur TOUT ce qui est hors zone + trait FIN précis autour du vrai contour frontalier
  function updateGeoJsonMask(shouldFitBounds = false) {
    if (!leafletMap || !maskLayer) return;
    maskLayer.clearLayers();
    if (selectedBorderLayer) selectedBorderLayer.clearLayers();

    const f = state.filters;
    if (!f.departement && !f.region && !f.pays && !f.continent) {
      return;
    }

    const matchedFeatures = findMatchedGeoFeatures();
    if (matchedFeatures.length > 0) {
      const outerRings = extractOuterRings(matchedFeatures);
      if (outerRings.length > 0) {
        const worldRing = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
        const invertedMask = {
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [worldRing, ...outerRings]
          }
        };
        const maskAlpha = Math.max(0, Math.min(0.85, Number(state.mapCustom?.maskOpacity ?? 66) / 100));
        if (maskAlpha > 0) {
          L.geoJSON(invertedMask, {
            style: {
              stroke: false,
              fillColor: "#020617",
              fillOpacity: maskAlpha,
              fillRule: "evenodd"
            },
            interactive: false
          }).addTo(maskLayer);
        }
      }

      if (selectedBorderLayer) {
        const c = state.mapCustom || DEFAULT_MAP_CUSTOM;
        const borderLayer = L.geoJSON({ type: "FeatureCollection", features: matchedFeatures }, {
          style: {
            color: c.contourColor || "#38BDF8",
            weight: 1.35 * Math.max(0.5, Math.min(3.0, Number(c.contourWeight || 1.0))),
            opacity: 0.95,
            fill: false
          },
          interactive: false
        }).addTo(selectedBorderLayer);

        if (shouldFitBounds && matchedFeatures.length === 1) {
          try {
            const b = borderLayer.getBounds();
            if (b.isValid()) {
              const spanLng = Math.abs(b.getEast() - b.getWest());
              // Pour les pays couvrant l'antiméridien (ex: Russie), utiliser le centre catalogué
              if (spanLng > 180) {
                const node = getSelectedGeoNode();
                if (node?.center) focusCoordinates(node.center[0], node.center[1], node.zoom || 4);
              } else {
                leafletMap.fitBounds(b, { padding: [30, 30], maxZoom: f.departement ? 10 : 8 });
              }
            }
          } catch { /* ignore */ }
        }
      }
      return;
    }

    // Repli léger uniquement si le GeoJSON n'a pas encore fini de charger
    const sel = getSelectedGeoNode();
    if (!sel || !sel.bounds) return;
    const [[s, w], [n, e]] = sel.bounds;
    const worldRing = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
    const holeRing = [[w, s], [w, n], [e, n], [e, s], [w, s]];
    L.geoJSON({ type: "Feature", geometry: { type: "Polygon", coordinates: [worldRing, holeRing] } }, {
      style: { color: "#38BDF8", weight: 1.2, fillColor: "#020617", fillOpacity: 0.62 },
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
        const radius = Math.max(5, Math.min(14, Number(state.mapCustom?.markerRadius || 8)));
        marker = L.circleMarker([item.lat, item.lng], {
          radius,
          fillColor: color,
          color: "#F8FAFC",
          weight: 1.5,
          opacity: 1,
          fillOpacity: 0.9
        });
      }
      marker.bindPopup(buildPopupHtml(item), { maxWidth: 360, minWidth: 270 });
      marker.on("popupopen", (ev) => {
        const popEl = ev.popup?.getElement?.();
        if (!popEl) return;
        popEl.querySelector("[data-pop-dossier]")?.addEventListener("click", () => {
          window.BegiDossiers?.addItemToActiveDossier(item);
        });
        popEl.querySelector("[data-pop-speak]")?.addEventListener("click", () => {
          speakText(`${item.title_fr || item.title}. ${item.summary_fr || item.summary || ""}`);
        });
      });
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
    const isOps = state.edition === "operationnel" && item.category === "activisme";
    const loc = item.geo?.departement || item.geo?.region || item.geo?.pays || "France / International";
    const rel = item.source_reliability?.grade ? `Grade ${escapeHtml(item.source_reliability.grade)}` : "";
    const opsBlock = isOps && (item.tactical_type || item.modus_operandi)
      ? `<div style="margin:6px 0;padding:5px 8px;border-radius:6px;background:rgba(220,38,38,0.18);border:1px solid rgba(239,68,68,0.5);font-size:11.5px;color:#FECACA;">
           <strong>⚠️ Ops :</strong> ${escapeHtml(item.tactical_type || "action_directe")}${item.modus_operandi?.criticite ? ` • Criticité ${escapeHtml(item.modus_operandi.criticite)}/5` : ""}
         </div>`
      : "";
    return `
      <div style="max-width:340px;line-height:1.45;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:#94A3B8;margin-bottom:4px;">
          <span>${escapeHtml(item.date || "")} • ${escapeHtml(item.source || "OSINT")}</span>
          ${rel ? `<span style="padding:1px 6px;border-radius:999px;background:rgba(56,189,248,0.18);color:#7DD3FC;font-weight:700;">${rel}</span>` : ""}
        </div>
        <div style="font-size:11px;color:#67E8F9;margin-bottom:4px;">📍 ${escapeHtml(loc)}</div>
        <strong style="font-size:13.5px;display:block;margin-bottom:6px;color:#F8FAFC;">${escapeHtml(item.title_fr || item.title)}</strong>
        ${opsBlock}
        <p style="margin:0 0 8px;font-size:12.5px;color:#CBD5E1;max-height:130px;overflow-y:auto;">${escapeHtml(item.summary_fr || item.summary || "")}</p>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
          <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener" class="btn btn-xs btn-cyan" style="color:#fff;text-decoration:none;">🔗 Source ↗</a>
          <button type="button" data-pop-dossier="1" class="btn btn-xs btn-secondary">📁 + Dossier</button>
          <button type="button" data-pop-speak="1" class="btn btn-xs btn-secondary">🔊 Écouter</button>
        </div>
      </div>
    `;
  }

  // ---------- FILTRES GÉOGRAPHIQUES 100 % INDÉPENDANTS (MONDE / CONTINENT / PAYS / RÉGION / 101 DÉP. + DROM-COM) ----------
  function populateGeoDropdowns() {
    const contSel = document.getElementById("geoContinent");
    if (contSel) {
      contSel.innerHTML = `<option value="">Tous continents</option>` +
        GEO_CATALOG.continents.map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join("");
    }
    const paysSel = document.getElementById("geoPays");
    if (paysSel) {
      paysSel.innerHTML = `<option value="">Tous pays</option>` +
        GEO_CATALOG.pays.map((p) => `<option value="${escapeHtml(p.name)}">${escapeHtml(p.name)}</option>`).join("");
    }
    const regSel = document.getElementById("geoRegion");
    if (regSel) {
      regSel.innerHTML = `<option value="">Toutes régions</option>` +
        GEO_CATALOG.regions.map((r) => `<option value="${escapeHtml(r.name)}">${escapeHtml(r.name)}</option>`).join("");
    }
    renderDepartementDropdown();
    syncFilterControlsFromState();
  }

  function renderDepartementDropdown() {
    const depSel = document.getElementById("geoDepartement");
    if (!depSel) return;
    depSel.disabled = false;
    const allDeps = GEO_CATALOG.departements;
    // Liste toujours complète et dans l'ordre fixe (indépendance totale vis-à-vis de la région)
    depSel.innerHTML =
      `<option value="">Tous départements (101 + DROM-COM)</option>` +
      allDeps.map((d) => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.code)} — ${escapeHtml(d.name)}</option>`).join("");
  }

  function syncFilterControlsFromState() {
    const f = state.filters;
    const worldBtn = document.getElementById("geoMonde");
    const contSel = document.getElementById("geoContinent");
    const paysSel = document.getElementById("geoPays");
    const regSel = document.getElementById("geoRegion");
    const depSel = document.getElementById("geoDepartement");

    const isWorld = !f.continent && !f.pays && !f.region && !f.departement;
    if (worldBtn) worldBtn.classList.toggle("active-world", isWorld);
    if (contSel) contSel.value = f.continent || "";
    if (paysSel) paysSel.value = f.pays || "";
    if (regSel) regSel.value = f.region || "";
    renderDepartementDropdown();
    if (depSel) depSel.value = f.departement || "";

    const domSel = document.getElementById("filterDomain");
    if (domSel) domSel.value = f.domain || "all";
    const tac = document.getElementById("filterTactical");
    if (tac) tac.value = f.tactical || "all";
    const ds = document.getElementById("filterDateStart");
    if (ds) ds.value = f.dateStart || "";
    const de = document.getElementById("filterDateEnd");
    if (de) de.value = f.dateEnd || "";
    updateFauneAlertButtonVisibility();
  }

  function getSelectedGeoNode() {
    const f = state.filters;
    if (f.departement) return GEO_CATALOG.departements.find((d) => d.name === f.departement) || null;
    if (f.region) return GEO_CATALOG.regions.find((r) => r.name === f.region) || null;
    if (f.pays) return GEO_CATALOG.pays.find((p) => p.name === f.pays) || null;
    if (f.continent) return GEO_CATALOG.continents.find((c) => c.name === f.continent) || null;
    return null;
  }

  function updateFauneAlertButtonVisibility() {
    const btn = document.getElementById("btnAlerteFaune");
    if (btn) {
      btn.hidden = !Boolean(state.filters.departement);
    }
  }

  function focusSelectedGeo() {
    const node = getSelectedGeoNode();
    updateGeoJsonMask(true);
    const matched = findMatchedGeoFeatures();
    if (matched.length === 1 && !useGoogleMaps && leafletMap) {
      return; // fitBounds déjà exécuté sur le vrai polygone administratif
    }
    if (node && node.center) {
      focusCoordinates(node.center[0], node.center[1], node.zoom || 7);
    } else {
      focusCoordinates(46.6, 2.2, 6);
    }
  }

  function getAllActiveItemsForEdition() {
    const raw = state.edition === "operationnel"
      ? [...state.publicItems, ...state.opsItems]
      : [...state.publicItems];
    const cutoffIso = new Date(Date.now() - RETENTION_DAYS * 86400000).toISOString().slice(0, 10);
    const fresh = raw.filter((it) => !isDemoItem(it) && (!it.date || it.date >= cutoffIso));
    return window.BegiOpsTools ? window.BegiOpsTools.deduplicateItems(fresh) : fresh;
  }

  function getFilteredItems() {
    const f = state.filters;
    const hasCustomDates = Boolean(f.dateStart || f.dateEnd);

    let pool = state.edition === "operationnel"
      ? [...state.publicItems, ...state.opsItems]
      : [...state.publicItems];

    // Si l'utilisateur choisit des dates dans les grilles calendaires, inclure l'historique des archives sur la carte
    if (hasCustomDates && state.archiveItems.length) {
      const archAllowed = state.archiveItems.filter(
        (r) => state.edition === "operationnel" || (r.visibility !== "operationnel" && r.category !== "activisme")
      );
      pool = [...pool, ...archAllowed];
    }

    const deduped = (window.BegiOpsTools ? window.BegiOpsTools.deduplicateItems(pool) : pool)
      .filter((it) => !isDemoItem(it) && (!window.BegiOllama || window.BegiOllama.isValidHttpUrl(it.url)));

    // Par défaut (sans dates manuelles) : purge automatique des cartes au-delà de 15 jours glissants
    const cutoff15d = new Date(Date.now() - RETENTION_DAYS * 86400000).toISOString().slice(0, 10);

    return deduped.filter((it) => {
      if (f.departement) {
        if (normalizeGeoName(it.geo?.departement) !== normalizeGeoName(f.departement)) return false;
      } else if (f.region) {
        if (normalizeGeoName(it.geo?.region) !== normalizeGeoName(f.region)) return false;
      } else if (f.pays) {
        if (normalizeGeoName(it.geo?.pays) !== normalizeGeoName(f.pays)) return false;
      } else if (f.continent) {
        if (normalizeGeoName(it.geo?.continent) !== normalizeGeoName(f.continent)) return false;
      }

      if (f.domain !== "all" && it.domain && it.domain !== f.domain) return false;
      if (state.edition === "operationnel" && f.tactical !== "all" && it.category === "activisme") {
        if (it.tactical_type !== f.tactical) return false;
      }

      if (hasCustomDates) {
        if (f.dateStart && it.date && it.date < f.dateStart) return false;
        if (f.dateEnd && it.date && it.date > f.dateEnd) return false;
      } else {
        if (it.date && it.date < cutoff15d) return false;
      }
      return true;
    }).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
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
    // Respect de l'indépendance des 5 niveaux : seul le niveau le plus précis du raccourci est activé
    state.filters.continent = "";
    state.filters.pays = "";
    state.filters.region = "";
    state.filters.departement = "";
    if (geoFilters.departement) state.filters.departement = geoFilters.departement;
    else if (geoFilters.region) state.filters.region = geoFilters.region;
    else if (geoFilters.pays) state.filters.pays = geoFilters.pays;
    else if (geoFilters.continent) state.filters.continent = geoFilters.continent;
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
      track.style.setProperty("--ticker-duration", "90s");
      track.textContent = "Aucune alerte sur la zone et les dates filtrées — cliquez sur Monde entier ou appuyez sur R pour élargir.";
      return;
    }
    const htmlParts = items.map((it) => {
      const tag = it.category === "activisme" ? "[OPS]" : it.category === "initiatives" ? "[INITIATIVE]" : it.category === "fakenews" ? "[FACT-CHECK]" : "[CLIMAT]";
      const loc = it.geo?.departement || it.geo?.region || it.geo?.pays || "Monde";
      return `<span style="margin-right:48px;"><strong>${tag}</strong> ${escapeHtml(it.title_fr || it.title)} (${escapeHtml(loc)})</span>`;
    });
    track.innerHTML = htmlParts.join("");
    // Vitesse constante très lente et confortable (~38 px/s, sans plafond qui accélère quand il y a 350+ fiches)
    const viewportW = track.parentElement?.clientWidth || window.innerWidth || 1440;
    const totalChars = items.reduce((acc, it) => acc + (it.title_fr || it.title || "").length + 28, 0);
    const totalPx = Math.max(track.scrollWidth || 0, viewportW + totalChars * 8.5);
    const slowDurationSec = Math.max(90, Math.round(totalPx / 38));
    track.style.setProperty("--ticker-duration", `${slowDurationSec}s`);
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
            <a class="official-link" href="https://vigilance.meteofrance.fr/fr" target="_blank" rel="noopener">Vigilance Météo-France<small>vigilance.meteofrance.fr (France)</small></a>
            <a class="official-link" href="https://www.vigicrues.gouv.fr/" target="_blank" rel="noopener">Vigicrues (Crues &amp; Inondations)<small>vigicrues.gouv.fr (France)</small></a>
            <a class="official-link" href="https://meteofrance.com/meteo-des-forets" target="_blank" rel="noopener">Météo des Forêts (Vigie Incendie)<small>meteofrance.com/meteo-des-forets (France)</small></a>
            <a class="official-link" href="https://www.feux-foret.gouv.fr/" target="_blank" rel="noopener">Feux de Forêt — Prévention<small>feux-foret.gouv.fr (France)</small></a>
            <a class="official-link" href="https://vigieau.gouv.fr/" target="_blank" rel="noopener">VigiEau — Sécheresse &amp; Restrictions<small>vigieau.gouv.fr (France)</small></a>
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
            Sains : <strong>${h.summary?.healthy ?? 0}/${h.summary?.total_feeds ?? (h.feeds?.length || 0)}</strong> •
            Bascule miroir : <strong>${h.summary?.fallback_active ?? 0}</strong> •
            Relance 2h : <strong>${h.summary?.retry_scheduled ?? 0}</strong> •
            Reprise lendemain : <strong>${h.summary?.paused_cooldown ?? 0}</strong><br>
            Politique : <strong>${escapeHtml(h.summary?.retry_policy || "3 tentatives forcées toutes les 2h puis reprise le lendemain")}</strong> •
            Purge cartes : <strong>${h.summary?.retention_days ?? 15} jours glissants</strong>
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

  function openDownloadOpsOsModal() {
    const isOps = state.edition === "operationnel";
    const zipFile = isOps ? "BegiBerde-Ops-Windows.zip" : "BegiBerde-Citoyen-Windows.zip";
    const edLabel = isOps ? "Édition Opérationnelle" : "Édition Citoyen";
    openDynamicModal(`
      <div class="modal-card ${isOps ? "modal-danger" : ""}" style="max-width:580px;">
        <div class="modal-header ${isOps ? "danger-header" : ""}">
          <div>
            <span class="badge ${isOps ? "badge-danger" : "badge-emerald"}">${edLabel.toUpperCase()} • POSTE WINDOWS</span>
            <h2>Télécharger BegiBerde (${edLabel} — Windows)</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal aria-label="Fermer">✕</button>
        </div>
        <div class="modal-body">
          <div class="card border-initiatives" style="margin-bottom:12px;">
            <h4>🪟 Version autonome Windows (10 / 11) — ${edLabel}</h4>
            <p class="small">Archive <code>.zip</code> prête à l'emploi : interface ${edLabel} complète, flux OSINT réels (sans aucun mélange entre éditions), contours GeoJSON locaux, lanceur <code>Lancer_BegiBerde_Windows.bat</code>, raccourci Bureau et script <code>configurer_ollama.ps1</code>.</p>
            <a href="downloads/${zipFile}" download="${zipFile}" class="btn btn-sm btn-emerald" style="margin-top:6px;">⬇ Télécharger ${zipFile}</a>
          </div>
          <div class="alert-box alert-info small" style="margin-bottom:0;">
            🤖 <strong>Rappel IA locale :</strong> L'usage complet (rédaction automatique des rapports et newsletters) nécessite Ollama + Llama 3 (≈ 5,5 à 6 Go sur disque, dont 4,7 Go pour Llama 3). Sans Ollama, toute la veille et la cartographie restent 100 % opérationnelles.<br>
            <span class="muted">(Ollama Llama 3 est une intelligence artificielle qui fonctionne en local sur votre ordinateur et qui n'alimente aucun serveur.)</span>
          </div>
        </div>
      </div>
    `);
  }

  function openHelpGuideModal() {
    const isOps = state.edition === "operationnel";
    openDynamicModal(`
      <div class="modal-card" style="max-width:780px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">MODE D'EMPLOI COMPLET • ${isOps ? "ÉDITION OPÉRATIONNELLE" : "ÉDITION CITOYEN"}</span>
            <h2>Aide BegiBerde — Guide d'utilisation, Ollama &amp; Fonctionnement local</h2>
          </div>
          <button type="button" class="btn-icon" data-close-modal aria-label="Fermer">✕</button>
        </div>
        <div class="modal-body" id="helpGuideContent">
          <div class="btn-row" style="margin:0 0 12px;">
            <button type="button" id="btnSpeakHelpGuide" class="btn btn-sm btn-primary">🔊 Écouter le mode d'emploi</button>
            <button type="button" id="btnStopSpeakHelpGuide" class="btn btn-sm btn-secondary">⏹ Arrêter audio</button>
            <button type="button" id="btnOpenOllamaFromHelp" class="btn btn-sm btn-cyan">⚙️ Configurer Ollama</button>
            <button type="button" id="btnOpenCharterFromHelp" class="btn btn-sm btn-secondary">📜 Charte éthique</button>
          </div>

          <section class="charter-article">
            <h4>1. Veille OSINT en direct &amp; corrélation avec la carte</h4>
            <p>
              BegiBerde agrège automatiquement des sources ouvertes (organismes institutionnels français, européens et onusiens, presse nationale, presse régionale de toutes les régions de France et DROM-COM, et presse internationale).
              <strong>Corrélation totale :</strong> chaque fiche affichée dans les onglets <em>Atteintes au climat</em> (🟠), <em>Initiatives positives</em> (🟢), <em>Fake news</em> (🟣)${isOps ? " ainsi que <em>Activisme, Sabotages &amp; Risques</em> (🔴 / ▲)" : ""} correspond à un marqueur géolocalisé sur la carte. Cliquer sur un marqueur met en surbrillance la fiche associée, et cliquer sur <strong>🗺️ Carte</strong> dans une fiche centre aussitôt la carte sur le lieu de l'événement.
            </p>
            <p style="margin-top:6px;">
              <strong>Zéro hallucination :</strong> toute actualité dispose obligatoirement d'un lien cliquable vers la page officielle du média ou de l'organisme source.
              Pour garder une carte fluide et lisible, les cartes actives sont <strong>purgées automatiquement au-delà de 15 jours glissants</strong> ; tout l'historique reste accessible sur la carte via les grilles calendaires <strong>Date de début / Date de fin</strong> ou le bouton <strong>Archives (H)</strong>.
              En cas de coupure d'un flux RSS, le collecteur relance automatiquement <strong>3 fois toutes les 2 heures</strong>, active un forçage renforcé avec miroir, puis retente automatiquement le <strong>lendemain (1 jour)</strong>.
            </p>
          </section>

          <section class="charter-article">
            <h4>2. Navigation cartographique &amp; 5 niveaux géographiques indépendants</h4>
            <p>
              Les 5 commandes <strong>Monde</strong>, <strong>Continent</strong>, <strong>Pays</strong>, <strong>Région</strong> et <strong>Département (101 + DROM-COM)</strong> sont <strong>100 % indépendantes</strong>. Vous pouvez sauter directement de n'importe quel pays (ex. Russie) vers n'importe quel département français (ex. Indre-et-Loire) en un clic : la zone précédente disparaît immédiatement.
              La zone choisie est mise en valeur par ses <strong>vraies limites frontalières en trait fin</strong> tandis que l'extérieur est assombri.
              Le bandeau défilant en haut se met en pause automatiquement au survol de la souris ou avec la touche <kbd>Espace</kbd>.
            </p>
          </section>

          <section class="charter-article">
            <h4>3. Qu'est-ce qu'Ollama (Llama 3) ?</h4>
            <p>
              <strong>Ollama</strong> est un logiciel libre qui permet d'exécuter un modèle d'intelligence artificielle — ici <strong>Llama 3</strong> — <strong>directement sur votre propre ordinateur</strong>, sans abonnement et sans connexion à un serveur d'IA distant.
            </p>
            <div class="alert-box alert-info small" style="margin:8px 0;">
              <strong>Usage complet vs usage sans Ollama :</strong><br>
              • L'installation d'<strong>Ollama + Llama 3</strong> est requise pour la <strong>rédaction automatique des rapports</strong> (onglet <em>Dossiers</em>) et des <strong>newsletters</strong> (onglet <em>Revue &amp; PDF</em>), avec citations cliquables <code>[1 ↗]</code> strictement sourcées.<br>
              • <strong>Espace disque requis sur votre ordinateur :</strong> environ <strong>5,5 à 6 Go au total</strong> (<strong>4,7 Go</strong> pour le modèle <code>llama3:latest</code> + ≈ 0,8 Go pour Ollama ; 8 Go de RAM recommandés).<br>
              • <em>(Ollama Llama 3 est une intelligence artificielle qui fonctionne en local sur votre ordinateur et qui n'alimente aucun serveur.)</em><br>
              • <strong>Sans installer Ollama :</strong> toutes les fonctionnalités de veille OSINT, cartographie, filtres géographiques et calendaires, briefing, alertes et archives restent <strong>100 % opérationnelles</strong>.
            </div>
            <p class="small muted">
              Pour activer Ollama sous Windows avec Chrome ou GitHub Pages : installez Ollama depuis <code>ollama.com</code>, téléchargez Llama 3 (<code>ollama pull llama3</code>), puis lancez une fois <code>scripts/configurer_ollama.ps1</code> pour autoriser le navigateur local (<code>OLLAMA_ORIGINS=*</code>).
            </p>
          </section>

          <section class="charter-article" style="border-bottom:none;margin-bottom:0;">
            <h4>4. Fonctionnement de BegiBerde en local &amp; confidentialité</h4>
            <p>
              BegiBerde est une application web autonome (PWA) conçue pour protéger vos données :
            </p>
            <ul class="takeaway-list">
              <li><strong>Stockage 100 % local :</strong> votre session, vos zones favorites, vos listes Cci, vos dossiers et vos notes sont enregistrés uniquement sur votre ordinateur (<code>localStorage</code> et dossiers locaux via <em>File System Access API</em>). Aucune donnée utilisateur n'est transmise à un serveur externe.</li>
              <li><strong>Mode hors-ligne 7 jours :</strong> le Service Worker met en cache l'interface, les contours administratifs et les derniers flux pour continuer à travailler même sans réseau.</li>
              <li><strong>Synchronisation portable :</strong> le bouton <strong>⇄ Sync .json</strong> permet d'exporter et réimporter vos dossiers et préférences d'un poste à l'autre.</li>
              <li><strong>Accessibilité &amp; sécurité :</strong> activez le haut-parleur <strong>Survol (S)</strong> pour la lecture vocale des menus, utilisez <strong>Briefing</strong> pour une synthèse rapide, et appuyez sur <kbd>F5</kbd> pour forcer un rafraîchissement immédiat. Le module <code>safety_guard.js</code> garantit le respect permanent de la Charte (aucune géolocalisation temps réel des forces de l'ordre ou des secours).</li>
            </ul>
          </section>
        </div>
      </div>
    `);
    const root = document.getElementById("dynamicModalRoot");
    root.querySelector("#btnSpeakHelpGuide")?.addEventListener("click", () => {
      const txt = root.querySelector("#helpGuideContent")?.innerText || "";
      speakText(txt);
    });
    root.querySelector("#btnStopSpeakHelpGuide")?.addEventListener("click", () => speakText(""));
    root.querySelector("#btnOpenOllamaFromHelp")?.addEventListener("click", () => {
      root.innerHTML = "";
      window.BegiOllama?.openConfigModal(() => checkAndDisplayOllamaNotice());
    });
    root.querySelector("#btnOpenCharterFromHelp")?.addEventListener("click", () => {
      root.innerHTML = "";
      window.BegiAuth?.openCharterModal();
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
      window.BegiOpsTools?.openMorningBriefingModal(
        getFilteredItems(),
        getCurrentZoneLabel(),
        state.edition,
        getAllActiveItemsForEdition(),
        (it) => {
          if (typeof it.lat === "number") {
            focusCoordinates(it.lat, it.lng, 10);
            const mk = markerById.get(it.id);
            if (mk && mk.openPopup) setTimeout(() => mk.openPopup(), 400);
          }
          highlightItemInPanel(it);
        }
      );
    });
    // Menu déroulant Paramètres (regroupe Partager, Sync JSON, Ollama, Windows, PWA, Raccourcis, Plein écran, Déconnexion)
    const settingsBtn = document.getElementById("btnSettingsMenu");
    const settingsMenu = document.getElementById("settingsDropdownMenu");
    const closeSettingsMenu = () => {
      if (!settingsMenu || !settingsBtn) return;
      settingsMenu.hidden = true;
      settingsBtn.setAttribute("aria-expanded", "false");
    };
    settingsBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!settingsMenu) return;
      const willOpen = settingsMenu.hidden;
      settingsMenu.hidden = !willOpen;
      settingsBtn.setAttribute("aria-expanded", String(willOpen));
      if (willOpen && a11yHoverMode) {
        speakText("Menu Paramètres ouvert. Survolez les options pour les écouter.", true);
      }
    });
    settingsMenu?.addEventListener("click", (e) => {
      if (e.target.closest?.("button")) {
        closeSettingsMenu();
      }
    });
    document.addEventListener("click", (e) => {
      if (settingsMenu && !settingsMenu.hidden && !e.target.closest?.("#settingsMenuWrap")) {
        closeSettingsMenu();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && settingsMenu && !settingsMenu.hidden) {
        closeSettingsMenu();
      }
    });
    // Menu déroulant Fond de carte (avec aperçus miniatures cliquables)
    const basemapBtn = document.getElementById("btnBasemapMenu");
    const basemapMenu = document.getElementById("basemapDropdownMenu");
    basemapBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!basemapMenu) return;
      const willOpen = basemapMenu.hidden;
      basemapMenu.hidden = !willOpen;
      basemapBtn.setAttribute("aria-expanded", String(willOpen));
      if (willOpen && a11yHoverMode) {
        speakText("Menu des fonds de carte ouvert. Cliquez sur l'aperçu souhaité.", true);
      }
    });

    // Panneau flottant Personnaliser carte (appliqué directement sur le fond sélectionné)
    const customizeBtn = document.getElementById("btnCustomizeMap");
    const customizePanel = document.getElementById("mapCustomizePanel");
    customizeBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!customizePanel) return;
      const willOpen = customizePanel.hidden;
      if (willOpen) {
        closeBasemapMenu();
        renderMapCustomizePanel();
      }
      customizePanel.hidden = !willOpen;
      customizeBtn.setAttribute("aria-expanded", String(willOpen));
      if (willOpen && a11yHoverMode) {
        speakText(`Panneau personnaliser carte ouvert sur le fond ${getActiveBasemapMeta().name}.`, true);
      }
    });

    document.addEventListener("click", (e) => {
      if (basemapMenu && !basemapMenu.hidden && !e.target.closest?.("#basemapMenuWrap")) {
        closeBasemapMenu();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (basemapMenu && !basemapMenu.hidden) closeBasemapMenu();
        if (customizePanel && !customizePanel.hidden) closeMapCustomizePanel();
      }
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
    document.getElementById("btnRecenterSector")?.addEventListener("click", () => {
      focusSelectedGeo();
      const label = getCurrentZoneLabel();
      const targetName = label === "Monde entier" ? "France entière" : label;
      window.BegiUI.toast(`🎯 Carte recentrée sur : ${targetName}`, "info");
      if (a11yHoverMode) {
        speakText(`Carte recentrée sur ${targetName}`, true);
      }
    });
    document.getElementById("btnToggleContours")?.addEventListener("click", toggleContours);
    document.getElementById("filterDateStart")?.addEventListener("change", (e) => {
      state.filters.dateStart = e.target.value;
      renderAll();
    });
    document.getElementById("filterDateEnd")?.addEventListener("change", (e) => {
      state.filters.dateEnd = e.target.value;
      renderAll();
    });
    initSplitResizer();

    document.getElementById("btnSearchArchives")?.addEventListener("click", () => window.BegiSearch.openModal(state.edition));
    document.getElementById("btnShareApp").addEventListener("click", openShareModal);
    document.getElementById("btnSyncJson").addEventListener("click", openSyncModal);
    document.getElementById("btnOllamaConfig")?.addEventListener("click", () => {
      window.BegiOllama?.openConfigModal(() => checkAndDisplayOllamaNotice());
    });
    document.getElementById("btnHelpGuide")?.addEventListener("click", openHelpGuideModal);
    document.getElementById("btnDownloadOpsOs")?.addEventListener("click", openDownloadOpsOsModal);
    document.getElementById("btnBannerOllamaCfg")?.addEventListener("click", () => {
      window.BegiOllama?.openConfigModal(() => checkAndDisplayOllamaNotice());
    });
    document.getElementById("btnDismissOllamaBanner")?.addEventListener("click", () => {
      try {
        localStorage.setItem("begiberde_ollama_banner_dismissed", "1");
      } catch {
        sessionStorage.setItem("begiberde_ollama_banner_dismissed", "1");
      }
      const b = document.getElementById("ollamaNoticeBanner");
      if (b) b.hidden = true;
    });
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

    document.getElementById("toggleLegendBtn")?.addEventListener("click", () => {
      const aside = document.getElementById("mapLegend");
      if (aside) aside.hidden = true;
    });

    document.getElementById("hiddenSyncFileInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) {
        window.BegiAuth.importUserPrefsJson(file, () => renderAll());
      }
      e.target.value = "";
    });

    // Filtres géographiques 100 % indépendants : sélectionner un niveau efface immédiatement les autres
    document.getElementById("geoMonde")?.addEventListener("click", () => {
      state.filters.continent = "";
      state.filters.pays = "";
      state.filters.region = "";
      state.filters.departement = "";
      syncFilterControlsFromState();
      updateGeoJsonMask(false);
      focusCoordinates(20, 5, 2);
      renderAll();
      window.BegiUI.toast("Vue Monde entier activée.", "info");
    });
    document.getElementById("geoContinent")?.addEventListener("change", (e) => {
      state.filters.continent = e.target.value;
      state.filters.pays = "";
      state.filters.region = "";
      state.filters.departement = "";
      syncFilterControlsFromState();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("geoPays")?.addEventListener("change", (e) => {
      state.filters.pays = e.target.value;
      state.filters.continent = "";
      state.filters.region = "";
      state.filters.departement = "";
      syncFilterControlsFromState();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("geoRegion")?.addEventListener("change", (e) => {
      state.filters.region = e.target.value;
      state.filters.continent = "";
      state.filters.pays = "";
      state.filters.departement = "";
      syncFilterControlsFromState();
      focusSelectedGeo();
      renderAll();
    });
    document.getElementById("geoDepartement")?.addEventListener("change", (e) => {
      state.filters.departement = e.target.value;
      state.filters.continent = "";
      state.filters.pays = "";
      state.filters.region = "";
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
        ["morningBriefingModal", "spotlightModal", "mapExportModal", "customSourcesModal", "searchArchivesModal", "charterModal", "ollamaConfigModal"]
          .forEach((id) => document.getElementById(id)?.remove());
      }
    });
  }

  function resetFilters() {
    state.filters = { continent: "", pays: "", region: "", departement: "", domain: "all", tactical: "all", dateStart: "", dateEnd: "" };
    syncFilterControlsFromState();
    focusSelectedGeo();
    renderAll();
    window.BegiUI.toast("Filtres réinitialisés (vue Monde — 15 derniers jours actifs).", "info");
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
    openMapExport,
    getGeoCatalog: () => GEO_CATALOG
  };
})();

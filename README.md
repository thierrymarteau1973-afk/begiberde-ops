# BegiBerde — Plateforme PWA de veille écologique, réglementaire et anticipative (OSINT)

**BegiBerde** est une Progressive Web App (PWA) conçue en mode sombre obsidienne (`#0B1120`) pour Windows / Google Chrome (et responsive mobile), dédiée à la veille écologique, scientifique et anticipative 100 % sources ouvertes.

---

## Arborescence du projet

```text
BegiBerde/
├── index.html                  # Interface principale (Split View 70% carte / 30% onglets)
├── styles.css                  # Direction artistique sombre obsidienne & responsive
├── config.js                   # Paramètres d'édition (citoyen / operationnel), URLs, Google Maps API
├── app.js                      # Carte (Google Maps sombre + fallback Leaflet/OSM), GeoJSON mask, F5, raccourcis
├── auth.js                     # Double édition, Charte (7 articles), SHA-256, sessions isolées, sync JSON
├── safety_guard.js             # Anti-localisation forces de l'ordre, dissonance sémantique, levée de doute
├── dossiers.js                 # Dossiers locaux (File System Access API) & rapports numériques écoresponsables
├── newsletter.js               # Revue de presse quotidienne, Newsletter PDF & listes BCC/Cci
├── search.js                   # Recherche & Archives OSINT (double calendrier, raccourci H)
├── idees_recues.js             # Base scientifique mensuelle peer-reviewed (DOI, traduction FR, audio)
├── manifest.json               # Manifest PWA (installable en un clic)
├── sw.js                       # Service Worker avec cache hors-ligne 7 jours
├── robots.txt                  # Bloquant par défaut (différencié par build_editions.py)
├── assets/
│   ├── icon.svg                # Icône vectorielle (globe cyan + œil radar + feuille + lauburu + onde orange)
│   ├── icon-192.png            # PNG 192x192
│   ├── icon-512.png            # PNG 512x512
│   ├── icon-maskable-512.png   # PNG Maskable 512x512
│   └── icon.ico                # Icône Windows multi-tailles (16 à 256 px)
├── data/
│   ├── veille_data.json        # Flux OSINT publics (Édition Citoyen)
│   ├── veille_ops.json         # Flux tactiques Activisme/Sabotages/Risques (Édition Opérationnelle UNIQUEMENT)
│   ├── archives_osint.json     # Archives historiques interrogeables
│   ├── idees_recues.json       # Études peer-reviewed (OpenAlex, Europe PMC, PLOS, arXiv, Nature OA, GIEC)
│   └── rss_health.json         # Journal de santé et d'auto-réparation RSS (Modérateur)
├── scripts/
│   ├── collect_osint.py        # Collecteur OSINT autonome + auto-réparation RSS (backoff, miroirs, cooldown)
│   ├── build_editions.py       # Génère dist/citoyen (public) et dist/operationnel (restreint)
│   ├── installer_bureau.py     # Crée le raccourci Bureau Windows `BegiBerde` (Chrome --app + icon.ico)
│   └── installer_bureau.ps1    # Équivalent PowerShell natif
└── .github/workflows/
    └── update_osint.yml        # GitHub Actions (cron toutes les 2 heures : "0 */2 * * *")
```

---

## Guide de mise en route rapide

### 1. Déploiement sur les deux dépôts GitHub Pages (Citoyen et Opérationnel)
1. Ajustez les deux URLs GitHub Pages dans [`config.js`](config.js) (`urls.citoyen` et `urls.operationnel`).
2. Générez les deux éditions cloisonnées :
   ```powershell
   python scripts/build_editions.py
   ```
   - `dist/citoyen/` : ne contient **ni** `data/veille_ops.json`, **ni** `data/rss_health.json`, et ses archives sont expurgées de toute fiche opérationnelle (`edition: "citoyen"`). Publiez ce dossier sur le dépôt public **GitHub Pages Citoyen**.
   - `dist/operationnel/` : conserve `data/veille_ops.json`, active `<meta name="robots" content="noindex, nofollow">` et `robots.txt` bloquant (`Disallow: /`). Publiez ce dossier sur le dépôt dédié **GitHub Pages Opérationnel** (lien transmis uniquement aux adresses `@gendarmerie.interieur.gouv.fr`, `@interieur.gouv.fr` et au modérateur).
3. Sur le dépôt hébergeant la collecte, activez **GitHub Actions** : le workflow `.github/workflows/update_osint.yml` actualise automatiquement les flux toutes les 2 heures (`0 */2 * * *`).

### 2. Configuration optionnelle de la clé API Google Maps
- Par défaut, BegiBerde fonctionne immédiatement **sans clé API** grâce au moteur de secours **Leaflet + CartoDB DarkMatter (OpenStreetMap)**.
- Pour activer **Google Maps API en mode sombre**, renseignez votre clé dans [`config.js`](config.js) :
  ```js
  googleMapsApiKey: "VOTRE_CLE_GOOGLE_MAPS"
  ```

### 3. Installation du raccourci Bureau Windows (`BegiBerde`)
Depuis le dossier du projet :
```powershell
# Vers votre déploiement GitHub Pages Opérationnel (recommandé)
python scripts/installer_bureau.py --url "https://votre-compte.github.io/begiberde-ops/"

# Ou en mode fichier local pour test immédiat
python scripts/installer_bureau.py --local
```
Le raccourci **BegiBerde** apparaît sur le Bureau Windows avec son icône personnalisée (`assets/icon.ico`), ouvre Google Chrome en mode fenêtre dédiée (`--app=...`) et active automatiquement la session propriétaire complète (`thierry.marteau.1973@gmail.com`).

### 4. Test local rapide (serveur web intégré)
```powershell
python -m http.server 8080
```
Puis ouvrez `http://127.0.0.1:8080/?owner_desktop=1` dans Google Chrome.

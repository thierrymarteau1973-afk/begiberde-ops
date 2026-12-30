/**
 * BegiBerde — Configuration d'édition et déploiement
 *
 * Deux déploiements GitHub Pages distincts sont prévus :
 * - edition: "citoyen"      -> Dépôt GitHub Pages public (sans veille_ops.json, sans onglet 4 ni filtres tactiques)
 * - edition: "operationnel" -> Dépôt GitHub Pages dédié Forces de l'ordre & Modérateur (noindex, nofollow)
 *
 * Utilisez `python scripts/build_editions.py` pour générer automatiquement
 * les dossiers `dist/citoyen` et `dist/operationnel` prêts au déploiement.
 */

window.BEGIBERDE_CONFIG = {
  appName: "BegiBerde",
  version: "1.5.1",

  // "citoyen" ou "operationnel" (par défaut "operationnel" sur le poste du créateur)
  edition: "operationnel",

  // URLs des deux déploiements GitHub Pages (compte thierrymarteau1973-afk)
  urls: {
    citoyen: "https://thierrymarteau1973-afk.github.io/begiberde-citoyen/",
    operationnel: "https://thierrymarteau1973-afk.github.io/begiberde-ops/"
  },

  // Exemption modérateur / créateur
  moderatorEmail: "thierry.marteau.1973@gmail.com",

  // Domaines institutionnels habilités pour l'édition Opérationnelle
  authorizedDomains: [
    "@gendarmerie.interieur.gouv.fr",
    "@interieur.gouv.fr"
  ],

  // Clé API Google Maps optionnelle (laisser vide pour basculer automatiquement sur Leaflet / OSM sombre)
  googleMapsApiKey: "",

  // Relais optionnel d'envoi d'e-mail (EmailJS / Webhook HTTPS) pour transmettre le lien Opérationnel.
  // Si laissé vide, un envoi assisté (mailto + code d'accès léger) est utilisé.
  emailRelayEndpoint: "",

  // Mention écoresponsable obligatoire dans les rapports numériques et newsletters PDF
  ecoNotice:
    "🌿 Engagement écoresponsable BegiBerde : Avant d'imprimer ce document, pensez à l'environnement. Limitez l'impression à l'absolue nécessité et privilégiez la lecture numérique avec liens cliquables."
};

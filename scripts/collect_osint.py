#!/usr/bin/env python3
"""
BegiBerde — Moteur de veille 100 % OSINT quotidien, Purge 15 jours, Archives & Auto-réparation RSS.
Planifié via GitHub Actions (.github/workflows/update_osint.yml) et tâche planifiée Windows.

Garanties clés :
- Collecte 100 % sources ouvertes (presse, médias climat/biodiversité, organismes publics, fact-checking)
- Zéro article de démonstration (purge automatique de tout identifiant de démo historique)
- Purge automatique des cartes/flux actifs au-delà de 15 jours glissants (RETENTION_DAYS = 15)
  tout en conservant l'historique interrogeable dans data/archives_osint.json
- Géolocalisation fine par département français (101 dép. + DROM-COM), région ou pays mentionné
- Séparation physique stricte :
  * data/veille_data.json  -> Édition Citoyen (public)
  * data/veille_ops.json   -> Édition Opérationnelle (Activisme / Sabotages / Risques uniquement)
  * data/archives_osint.json -> Archives historiques dédupliquées (avec champ visibility)
  * data/idees_recues.json -> Alimentation mensuelle exclusivement peer-reviewed (OpenAlex)
  * data/rss_health.json   -> Journal technique réel de santé des flux (Modérateur)
- Garde-fou Article 3 : aucune position temps réel des forces de l'ordre ou des secours.
"""

from __future__ import annotations

import datetime as dt
import email.utils
import hashlib
import html
import json
import os
import random
import re
import ssl
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
    "BegiBerde-OSINT-Collector/2.0 (+https://github.com/thierrymarteau1973-afk/begiberde-citoyen)",
]

RETENTION_DAYS = 15
RETRY_INTERVAL_HOURS = 2
MAX_FORCED_RETRIES = 3  # 3 tentatives forcées toutes les 2 heures, puis reprise le lendemain matin (06h00 UTC)

# Préfixes des anciens articles de démonstration à purger définitivement
DEMO_ID_PREFIXES = (
    "att-64-", "att-33-", "att-40-", "att-29-", "att-br-",
    "ini-64-", "ini-es-", "ini-31-", "ini-ke-",
    "fak-fr-", "fak-us-", "fak-64-",
    "ops-sab-", "ops-zad-", "ops-eco-", "ops-act-",
    "arch-2026-",
)

# Flux RSS/Atom vérifiés — Institutionnels, Presse nationale, régionale (France & DROM-COM) et internationale
RSS_FEEDS: list[dict[str, Any]] = [
    # --- SOURCES INSTITUTIONNELLES OFFICIELLES (ÉTAT, ÉTABLISSEMENTS PUBLICS, EUROPE & ONU) ---
    {
        "id": "rss-inst-etat-france",
        "name": "Institutionnels France — Ministère Écologie, OFB, Préfectures, DREAL & ANSES",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 16,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.856, 2.352),
        "urls": [
            "https://news.google.com/rss/search?q=(site:ecologie.gouv.fr+OR+site:ofb.gouv.fr+OR+site:anses.fr+OR+site:prefectures-regions.gouv.fr+OR+site:eaufrance.fr+OR+site:georisques.gouv.fr)+when:15d&hl=fr&gl=FR&ceid=FR:fr",
            "https://infos.ademe.fr/feed/",
        ],
    },
    {
        "id": "rss-inst-recherche-publique",
        "name": "Recherche Publique France — CNRS, INRAE, IFREMER, MNHN & Météo-France",
        "category": "initiatives",
        "domain": "faune",
        "lang": "fr",
        "grade": "A",
        "limit": 14,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.842, 2.356),
        "urls": [
            "https://news.google.com/rss/search?q=(climat+OR+biodiversit%C3%A9+OR+oc%C3%A9an+OR+for%C3%AAt+OR+pollution)+(site:cnrs.fr+OR+site:inrae.fr+OR+site:ifremer.fr+OR+site:mnhn.fr+OR+site:meteofrance.com)+when:15d&hl=fr&gl=FR&ceid=FR:fr",
            "https://librairie.ademe.fr/rss",
        ],
    },
    {
        "id": "rss-inst-europe-onu",
        "name": "Institutionnels Europe & ONU — Copernicus, EEA, UNEP, GIEC & Commission UE",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 14,
        "geo": {"continent": "Europe", "pays": "Belgique", "region": "", "departement": ""},
        "coords": (50.850, 4.352),
        "urls": [
            "https://news.google.com/rss/search?q=(climat+OR+biodiversit%C3%A9+OR+environnement)+(Copernicus+OR+%22Agence+europ%C3%A9enne+pour+l%27environnement%22+OR+PNUE+OR+UNEP+OR+GIEC+OR+IPCC+OR+%22Commission+europ%C3%A9enne%22)+when:15d&hl=fr&gl=FR&ceid=FR:fr",
            "https://climate.copernicus.eu/rss.xml",
        ],
    },

    # --- PRESSE NATIONALE FRANÇAISE ---
    {
        "id": "rss-lemonde-planete",
        "name": "Le Monde — Planète",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 15,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.856, 2.352),
        "urls": ["https://www.lemonde.fr/planete/rss_full.xml"],
    },
    {
        "id": "rss-liberation-env",
        "name": "Libération — Environnement",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 15,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.862, 2.365),
        "urls": ["https://www.liberation.fr/arc/outboundfeeds/rss-all/category/environnement/?outputType=xml"],
    },
    {
        "id": "rss-lefigaro-sciences",
        "name": "Le Figaro — Sciences & Environnement",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 12,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.872, 2.337),
        "urls": ["https://www.lefigaro.fr/rss/figaro_sciences.xml"],
    },
    {
        "id": "rss-leparisien-env",
        "name": "Le Parisien — Environnement",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 15,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.840, 2.280),
        "urls": ["https://feeds.leparisien.fr/leparisien/rss/environnement"],
    },
    {
        "id": "rss-vert-eco",
        "name": "Vert — Média Écologie",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.850, 2.340),
        "urls": ["https://vert.eco/feed"],
    },
    {
        "id": "rss-20min-planete",
        "name": "20 Minutes — Planète",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 12,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.870, 2.330),
        "urls": ["https://www.20minutes.fr/feeds/rss-planete.xml"],
    },
    {
        "id": "rss-rfi-env",
        "name": "RFI — Environnement",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 12,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Hauts-de-Seine (92)"},
        "coords": (48.824, 2.273),
        "urls": ["https://www.rfi.fr/fr/environnement/rss"],
    },
    {
        "id": "rss-futura-planete",
        "name": "Futura — Planète & Sciences",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 12,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Provence-Alpes-Côte d'Azur", "departement": "Var (83)"},
        "coords": (43.425, 6.768),
        "urls": ["https://www.futura-sciences.com/rss/actualites.xml"],
    },
    {
        "id": "rss-bonpote",
        "name": "Bon Pote — Climat & Énergie",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 8,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.856, 2.352),
        "urls": ["https://bonpote.com/feed/"],
    },
    {
        "id": "rss-novethic",
        "name": "Novethic — Transition Écologique",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.860, 2.345),
        "urls": ["https://www.novethic.fr/feed"],
    },
    {
        "id": "rss-theconversation-env",
        "name": "The Conversation FR — Environnement",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 12,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.853, 2.349),
        "urls": ["https://theconversation.com/fr/environnement/articles.atom"],
    },
    {
        "id": "rss-actu-environnement",
        "name": "Actu-Environnement / ADEME",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.846, 2.374),
        "urls": [
            "https://www.actu-environnement.com/flux/rss/environnement/",
            "https://infos.ademe.fr/feed/",
        ],
    },
    {
        "id": "rss-gnews-biodiversite-fr",
        "name": "Presse Nationale France — Biodiversité, Pollution & Climat",
        "category": "atteintes",
        "domain": "faune",
        "lang": "fr",
        "grade": "B",
        "limit": 18,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(pollution+OR+biodiversit%C3%A9+OR+s%C3%A9cheresse+OR+inondation+OR+%C3%A9rosion+OR+braconnage+OR+%22faune+sauvage%22)+France+when:14d&hl=fr&gl=FR&ceid=FR:fr",
            "https://news.google.com/rss/search?q=(OFB+OR+DREAL+OR+environnement+OR+for%C3%AAt+OR+rivi%C3%A8re)+France+when:14d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-gnews-initiatives-fr",
        "name": "Presse France — Initiatives & Restauration Écologique",
        "category": "initiatives",
        "domain": "flore",
        "lang": "fr",
        "grade": "B",
        "limit": 15,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(%22transition+%C3%A9cologique%22+OR+%22restauration+%C3%A9cologique%22+OR+%22zones+humides%22+OR+reforestation+OR+%22r%C3%A9serve+naturelle%22+OR+renaturation)+France+when:14d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },

    # --- PRESSE RÉGIONALE FRANÇAISE (TOUTES RÉGIONS + DROM-COM) ---
    {
        "id": "rss-fr3-nouvelle-aquitaine",
        "name": "France 3 — Nouvelle-Aquitaine",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Nouvelle-Aquitaine", "departement": "Gironde (33)"},
        "coords": (44.837, -0.579),
        "urls": ["https://france3-regions.francetvinfo.fr/nouvelle-aquitaine/rss"],
    },
    {
        "id": "rss-fr3-centre-val-de-loire",
        "name": "France 3 — Centre-Val de Loire",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Centre-Val de Loire", "departement": "Indre-et-Loire (37)"},
        "coords": (47.390, 0.689),
        "urls": ["https://france3-regions.francetvinfo.fr/centre-val-de-loire/rss"],
    },
    {
        "id": "rss-fr3-occitanie",
        "name": "France 3 — Occitanie",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Occitanie", "departement": "Haute-Garonne (31)"},
        "coords": (43.604, 1.444),
        "urls": ["https://france3-regions.francetvinfo.fr/occitanie/rss"],
    },
    {
        "id": "rss-fr3-bretagne-pdl",
        "name": "France 3 — Bretagne & Pays de la Loire",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Bretagne", "departement": "Ille-et-Vilaine (35)"},
        "coords": (48.117, -1.678),
        "urls": [
            "https://france3-regions.francetvinfo.fr/bretagne/rss",
            "https://france3-regions.francetvinfo.fr/pays-de-la-loire/rss",
        ],
    },
    {
        "id": "rss-fr3-normandie-hdf",
        "name": "France 3 — Normandie & Hauts-de-France",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Normandie", "departement": "Seine-Maritime (76)"},
        "coords": (49.443, 1.099),
        "urls": [
            "https://france3-regions.francetvinfo.fr/normandie/rss",
            "https://france3-regions.francetvinfo.fr/hauts-de-france/rss",
        ],
    },
    {
        "id": "rss-fr3-paca-corse",
        "name": "France 3 — PACA & Corse",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Provence-Alpes-Côte d'Azur", "departement": "Bouches-du-Rhône (13)"},
        "coords": (43.296, 5.369),
        "urls": [
            "https://france3-regions.francetvinfo.fr/provence-alpes-cote-d-azur/rss",
            "https://france3-regions.francetvinfo.fr/corse/rss",
        ],
    },
    {
        "id": "rss-leprogres-env",
        "name": "Le Progrès — Environnement (Auvergne-Rhône-Alpes)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Auvergne-Rhône-Alpes", "departement": "Rhône (69)"},
        "coords": (45.764, 4.835),
        "urls": ["https://www.leprogres.fr/environnement/rss"],
    },
    {
        "id": "rss-ledauphine-env",
        "name": "Le Dauphiné Libéré — Environnement (Alpes)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Auvergne-Rhône-Alpes", "departement": "Isère (38)"},
        "coords": (45.188, 5.724),
        "urls": ["https://www.ledauphine.com/environnement/rss"],
    },
    {
        "id": "rss-dna-env",
        "name": "DNA — Environnement (Grand Est / Alsace)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Grand Est", "departement": "Bas-Rhin (67)"},
        "coords": (48.573, 7.752),
        "urls": ["https://www.dna.fr/environnement/rss"],
    },
    {
        "id": "rss-estrepublicain-env",
        "name": "L'Est Républicain — Environnement (Lorraine / Franche-Comté)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Grand Est", "departement": "Meurthe-et-Moselle (54)"},
        "coords": (48.692, 6.184),
        "urls": ["https://www.estrepublicain.fr/environnement/rss"],
    },
    {
        "id": "rss-bienpublic-env",
        "name": "Le Bien Public — Environnement (Bourgogne)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Bourgogne-Franche-Comté", "departement": "Côte-d'Or (21)"},
        "coords": (47.322, 5.041),
        "urls": ["https://www.bienpublic.com/environnement/rss"],
    },
    {
        "id": "rss-gnews-pqr-ouest-sud",
        "name": "Presse Régionale France (Ouest-France, Sud Ouest, Nouvelle République, Dépêche, Provence)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 18,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(environnement+OR+biodiversit%C3%A9+OR+pollution+OR+inondation+OR+s%C3%A9cheresse)+(site:ouest-france.fr+OR+site:sudouest.fr+OR+site:lanouvellerepublique.fr+OR+site:ladepeche.fr+OR+site:midilibre.fr+OR+site:laprovence.com+OR+site:lavoixdunord.fr)+when:14d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-gnews-drom-com",
        "name": "Presse Outre-mer DROM-COM (Guadeloupe, Martinique, Guyane, Réunion, Mayotte, Pacifique)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 14,
        "geo": {"continent": "Europe", "pays": "France", "region": "La Réunion (DOM)", "departement": "La Réunion (974)"},
        "coords": (-21.115, 55.536),
        "urls": [
            "https://news.google.com/rss/search?q=(environnement+OR+biodiversit%C3%A9+OR+sargasses+OR+cyclone+OR+corail+OR+pollution+OR+for%C3%AAt)+(Guadeloupe+OR+Martinique+OR+Guyane+OR+%22La+R%C3%A9union%22+OR+Mayotte+OR+%22Nouvelle-Cal%C3%A9donie%22+OR+%22Polyn%C3%A9sie+fran%C3%A7aise%22)+when:14d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },

    # --- PRESSE INTERNATIONALE ---
    {
        "id": "rss-guardian-env",
        "name": "The Guardian — Environment (International)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "en",
        "grade": "B",
        "limit": 12,
        "geo": {"continent": "Europe", "pays": "Royaume-Uni", "region": "", "departement": ""},
        "coords": (51.507, -0.127),
        "urls": ["https://www.theguardian.com/environment/rss"],
    },
    {
        "id": "rss-bbc-sci-env",
        "name": "BBC News — Science & Environment (International)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "en",
        "grade": "B",
        "limit": 12,
        "geo": {"continent": "Europe", "pays": "Royaume-Uni", "region": "", "departement": ""},
        "coords": (51.518, -0.143),
        "urls": ["https://feeds.bbci.co.uk/news/science_and_environment/rss.xml"],
    },
    {
        "id": "rss-inside-climate",
        "name": "Inside Climate News (Amériques / Monde)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "en",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Amérique du Nord", "pays": "États-Unis", "region": "", "departement": ""},
        "coords": (40.712, -74.006),
        "urls": ["https://insideclimatenews.org/feed/"],
    },
    {
        "id": "rss-mongabay",
        "name": "Mongabay — Biodiversité Mondiale",
        "category": "atteintes",
        "domain": "faune",
        "lang": "en",
        "grade": "B",
        "limit": 12,
        "geo": {"continent": "Amérique du Sud", "pays": "Brésil", "region": "", "departement": ""},
        "coords": (-3.119, -60.021),
        "urls": ["https://news.mongabay.com/feed/"],
    },
    {
        "id": "rss-physorg-earth",
        "name": "Phys.org — Earth & Environment (International)",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "en",
        "grade": "A",
        "limit": 12,
        "geo": {"continent": "Amérique du Nord", "pays": "États-Unis", "region": "", "departement": ""},
        "coords": (38.907, -77.036),
        "urls": ["https://phys.org/rss-feed/earth-news/environment/"],
    },
    {
        "id": "rss-sciencedaily-env",
        "name": "ScienceDaily — Environmental Issues (International)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "en",
        "grade": "A",
        "limit": 12,
        "geo": {"continent": "Amérique du Nord", "pays": "États-Unis", "region": "", "departement": ""},
        "coords": (39.084, -77.152),
        "urls": ["https://www.sciencedaily.com/rss/earth_climate/environmental_issues.xml"],
    },
    {
        "id": "rss-carbon-brief",
        "name": "Carbon Brief — Climat International",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "en",
        "grade": "A",
        "limit": 8,
        "geo": {"continent": "Europe", "pays": "Royaume-Uni", "region": "", "departement": ""},
        "coords": (51.500, -0.100),
        "urls": ["https://www.carbonbrief.org/feed/"],
    },

    # --- FACT-CHECKING & DÉSINFORMATION CLIMAT ---
    {
        "id": "rss-lemonde-decodeurs",
        "name": "Le Monde — Les Décodeurs (Fact-Check)",
        "category": "fakenews",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 10,
        "require_env_keywords": True,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.856, 2.352),
        "urls": ["https://www.lemonde.fr/les-decodeurs/rss_full.xml"],
    },
    {
        "id": "rss-gnews-fakenews-climat",
        "name": "Veille Fact-Check — Désinformation Climat & Écologie",
        "category": "fakenews",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 14,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.856, 2.352),
        "urls": [
            "https://news.google.com/rss/search?q=(intox+OR+%22fact-check%22+OR+d%C3%A9sinformation+OR+%22vrai+ou+faux%22+OR+climatosceptique)+(climat+OR+%C3%A9cologie+OR+%C3%A9olienne+OR+biodiversit%C3%A9+OR+%C3%A9nergie)+when:15d&hl=fr&gl=FR&ceid=FR:fr",
            "https://science.feedback.org/feed/",
        ],
    },

    # --- VIGILANCES OFFICIELLES FRANCE UNIQUEMENT (VIGICRUES, MÉTÉO DES FORÊTS / INCENDIES, VIGIEAU) ---
    {
        "id": "rss-vigicrues-fr",
        "name": "Vigicrues & Crues — Vigilance Inondations (France)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 16,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(Vigicrues+OR+%22vigilance+crues%22+OR+%22crue+majeure%22+OR+%22alerte+inondation%22)+France+when:15d&hl=fr&gl=FR&ceid=FR:fr",
            "https://news.google.com/rss/search?q=site:vigicrues.gouv.fr+when:30d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-vigie-incendies-fr",
        "name": "Météo des Forêts & Vigie-Incendies — Feux de Forêt (France)",
        "category": "atteintes",
        "domain": "flore",
        "lang": "fr",
        "grade": "A",
        "limit": 16,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (44.000, 2.500),
        "urls": [
            "https://news.google.com/rss/search?q=(%22M%C3%A9t%C3%A9o+des+for%C3%AAts%22+OR+%22feux+de+for%C3%AAt%22+OR+%22incendie+de+for%C3%AAt%22+OR+%22risque+incendie%22)+(France+OR+ONF+OR+%22M%C3%A9t%C3%A9o-France%22)+when:15d&hl=fr&gl=FR&ceid=FR:fr",
            "https://news.google.com/rss/search?q=(feux-foret.gouv.fr+OR+%22vigilance+feux+de+for%C3%AAt%22)+France+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-vigieau-secheresse-fr",
        "name": "VigiEau & Sécheresse — Restrictions d'Eau (France)",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 12,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(VigiEau+OR+%22arr%C3%AAt%C3%A9+s%C3%A9cheresse%22+OR+%22nappes+phr%C3%A9atiques%22+OR+%22restriction+d%27eau%22)+France+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },

    # --- MÉDIAS, BLOGS & ASSOCIATIONS SPÉCIALISÉS ÉCOLOGIE / BIODIVERSITÉ ---
    {
        "id": "rss-reporterre",
        "name": "Reporterre — Le média de l'écologie",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 12,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.856, 2.352),
        "urls": [
            "https://reporterre.net/spip.php?page=backend",
            "https://news.google.com/rss/search?q=site:reporterre.net+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-natura-sciences",
        "name": "Natura Sciences — Écologie & Climat",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.860, 2.350),
        "urls": [
            "https://www.natura-sciences.com/feed",
            "https://news.google.com/rss/search?q=site:natura-sciences.com+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-goodplanet",
        "name": "GoodPlanet Mag' — Biodiversité & Solutions",
        "category": "initiatives",
        "domain": "faune",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.858, 2.238),
        "urls": [
            "https://www.goodplanet.info/feed/",
            "https://news.google.com/rss/search?q=site:goodplanet.info+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-connaissance-energies",
        "name": "Connaissance des Énergies — Transition & Climat",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.870, 2.310),
        "urls": [
            "https://www.connaissancedesenergies.org/rss.xml",
            "https://news.google.com/rss/search?q=site:connaissancedesenergies.org+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-lareleve-peste",
        "name": "La Relève et La Peste — Écologie & Vivant",
        "category": "atteintes",
        "domain": "faune",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.865, 2.360),
        "urls": [
            "https://lareleveetlapeste.fr/feed/",
            "https://news.google.com/rss/search?q=site:lareleveetlapeste.fr+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-geo-env",
        "name": "GEO — Environnement & Faune Sauvage",
        "category": "atteintes",
        "domain": "faune",
        "lang": "fr",
        "grade": "B",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Hauts-de-Seine (92)"},
        "coords": (48.884, 2.269),
        "urls": [
            "https://www.geo.fr/environnement/rss",
            "https://news.google.com/rss/search?q=site:geo.fr/environnement+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-lpo-fne-aspas",
        "name": "Associations Biodiversité France — LPO, FNE, ASPAS & Surfrider",
        "category": "initiatives",
        "domain": "faune",
        "lang": "fr",
        "grade": "A",
        "limit": 14,
        "geo": {"continent": "Europe", "pays": "France", "region": "Nouvelle-Aquitaine", "departement": "Charente-Maritime (17)"},
        "coords": (45.942, -0.960),
        "urls": [
            "https://news.google.com/rss/search?q=(site:lpo.fr+OR+site:fne.asso.fr+OR+site:aspas-nature.org+OR+site:surfrider.eu+OR+site:reseauactionclimat.org)+when:15d&hl=fr&gl=FR&ceid=FR:fr",
            "https://fne.asso.fr/rss.xml",
        ],
    },
    {
        "id": "rss-onf-forets",
        "name": "ONF — Forêts, Sylviculture & Biodiversité (France)",
        "category": "initiatives",
        "domain": "flore",
        "lang": "fr",
        "grade": "A",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Val-de-Marne (94)"},
        "coords": (48.804, 2.437),
        "urls": [
            "https://news.google.com/rss/search?q=(site:onf.fr+OR+%22Office+national+des+for%C3%AAts%22)+for%C3%AAt+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-euractiv-env",
        "name": "Euractiv France — Politiques Environnement & Énergie UE",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 10,
        "geo": {"continent": "Europe", "pays": "Belgique", "region": "", "departement": ""},
        "coords": (50.846, 4.358),
        "urls": [
            "https://www.euractiv.fr/sections/energie-environnement/feed/",
            "https://news.google.com/rss/search?q=site:euractiv.fr+(climat+OR+environnement+OR+biodiversit%C3%A9+OR+%C3%A9nergie)+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-nasa-earth",
        "name": "NASA Earth Observatory — Climat & Terre (International)",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "en",
        "grade": "A",
        "limit": 8,
        "geo": {"continent": "Amérique du Nord", "pays": "États-Unis", "region": "", "departement": ""},
        "coords": (38.992, -76.852),
        "urls": [
            "https://earthobservatory.nasa.gov/feeds/earth-observatory.rss",
            "https://news.google.com/rss/search?q=site:earthobservatory.nasa.gov+when:15d&hl=en&gl=US&ceid=US:en",
        ],
    },

    # --- ÉDITION OPÉRATIONNELLE UNIQUEMENT (PRESSE OUVERTE, FILTRÉE ARTICLE 3) ---
    {
        "id": "rss-gnews-ops-activisme",
        "name": "Presse Ouverte France — ZAD, Blocages & Actions Directes (Ops)",
        "category": "activisme",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 20,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(sabotage+OR+ZAD+OR+%22action+directe%22+OR+d%C3%A9gradation+OR+blocage+OR+intrusion)+(environnement+OR+m%C3%A9gabassine+OR+autoroute+OR+cimenterie+OR+barrage+OR+for%C3%AAt+OR+%22site+industriel%22+OR+agricole)+France+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-gnews-ops-sabotages",
        "name": "Presse Ouverte France — Sabotages & Dégradations d'Infrastructures (Ops)",
        "category": "activisme",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "B",
        "limit": 18,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(sabotage+OR+%22incendie+volontaire%22+OR+%22d%C3%A9gradation+volontaire%22)+(pyl%C3%B4ne+OR+antenne+OR+chantier+OR+carri%C3%A8re+OR+usine+OR+bassin+OR+r%C3%A9seau+%C3%A9lectrique+OR+engins)+France+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-gnews-ops-penal-env",
        "name": "Veille Pénale Environnementale — Braconnage, Trafics & OFB/Douanes (Ops)",
        "category": "activisme",
        "domain": "faune",
        "lang": "fr",
        "grade": "A",
        "limit": 18,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(braconnage+OR+%22trafic+d%27esp%C3%A8ces%22+OR+%22d%C3%A9p%C3%B4t+sauvage%22+OR+%22pollution+ill%C3%A9gale%22+OR+%22d%C3%A9lit+environnemental%22)+(OFB+OR+douanes+OR+parquet+OR+tribunal+OR+gendarmerie+OR+condamn%C3%A9)+France+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
    {
        "id": "rss-gnews-ops-industriel",
        "name": "Risques Industriels & Pollutions Majeures — SEVESO / ICPE / CEDRE (Ops)",
        "category": "activisme",
        "domain": "ecosystemes",
        "lang": "fr",
        "grade": "A",
        "limit": 16,
        "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
        "coords": (46.603, 1.888),
        "urls": [
            "https://news.google.com/rss/search?q=(SEVESO+OR+ICPE+OR+%22pollution+chimique%22+OR+%22pollution+aux+hydrocarbures%22+OR+%22fuite+toxique%22+OR+%22accident+industriel%22)+France+when:15d&hl=fr&gl=FR&ceid=FR:fr",
        ],
    },
]

# Garde-fou anti-localisation temps réel forces de l'ordre / secours (Article 3)
FORBIDDEN_LIVE_LOC_RE = re.compile(
    r"(position\s+(des\s+)?(gendarmes|policiers|crs|pompiers)|barrage\s+en\s+cours|localisation\s+patrouille|contrôle\s+routier\s+en\s+direct)",
    re.IGNORECASE,
)

ENV_FILTER_RE = re.compile(
    r"\b(climat|écologi|ecologi|biodiversit|pollution|forêt|foret|océan|ocean|mer|rivière|riviere|eau|sécheresse|secheresse|inondation|canicule|incendie|faune|flore|loup|ours|oiseau|abeille|insecte|pesticide|carbone|co2|renouvelable|éolien|eolien|solaire|nucléaire|nucleaire|énergie|energie|déchet|dechet|plastique|glacier|réchauffement|rechauffement|environnement|nature|espèce|espece|agricole|pêche|peche|littoral)\b",
    re.IGNORECASE,
)

OPS_KEYWORDS_RE = re.compile(
    r"\b(sabotage|écoterroris|ecoterroris|zad|dégradation\s+d['’]infrastructure|intrusion\s+site|action\s+directe|soulèvements\s+de\s+la\s+terre|soulevements\s+de\s+la\s+terre|mégabassine|megabassine|blocage\s+chantier|incendie\s+volontaire\s+d['’]engins?)\b",
    re.IGNORECASE,
)

FAUNE_RE = re.compile(
    r"\b(faune|animal|animaux|loup|ours|lynx|oiseau|oiseaux|cétacé|cetace|dauphin|baleine|poisson|saumon|abeille|pollinisateur|insecte|braconnage|échouage|echouage|requin|tortue|amphibien|chauve-souris|corail|pêche|peche|chasse|élevage|elevage)\b",
    re.IGNORECASE,
)
FLORE_RE = re.compile(
    r"\b(flore|forêt|foret|arbre|arbres|déforestation|deforestation|reforestation|haie|bocage|végétal|vegetal|plante|mangrove|herbier|algue|pin\s+maritime|chêne|chene|hêtre|hetre|prairie|culture|bois|boisement|renaturation)\b",
    re.IGNORECASE,
)
INITIATIVE_RE = re.compile(
    r"\b(restauration|renaturation|reforestation|initiative|solution|transition\s+écologique|réserve\s+naturelle|plan\s+climat|énergie\s+renouvelable|recyclage|réhabilitation|protection\s+de\s+la\s+biodiversité|innovation\s+verte|décarbonation)\b",
    re.IGNORECASE,
)
WATCH_KEYWORDS_RE = re.compile(
    r"\b(nive|adour|corniche\s+basque|pyrénées-atlantiques|bayonne|pau|hendaye|pompage|barrage\s+hydraulique|transformateur|mégabassine|centre-val\s+de\s+loire|indre-et-loire|tours|orléans)\b",
    re.IGNORECASE,
)

# Référentiel de géolocalisation France (101 départements + DROM-COM) et grands pays
FR_GEO_TABLE: list[tuple[str, str, str, float, float, list[str]]] = [
    ("Ain (01)", "Auvergne-Rhône-Alpes", "France", 46.099, 5.349, ["ain", "bourg-en-bresse", "oyonnax"]),
    ("Aisne (02)", "Hauts-de-France", "France", 49.559, 3.558, ["aisne", "laon", "saint-quentin", "soissons"]),
    ("Allier (03)", "Auvergne-Rhône-Alpes", "France", 46.394, 3.188, ["allier", "moulins", "vichy", "montluçon"]),
    ("Alpes-de-Haute-Provence (04)", "Provence-Alpes-Côte d'Azur", "France", 44.106, 6.244, ["alpes-de-haute-provence", "digne-les-bains", "manosque", "verdon"]),
    ("Hautes-Alpes (05)", "Provence-Alpes-Côte d'Azur", "France", 44.664, 6.263, ["hautes-alpes", "gap", "briançon", "écrins"]),
    ("Alpes-Maritimes (06)", "Provence-Alpes-Côte d'Azur", "France", 43.937, 7.116, ["alpes-maritimes", "nice", "cannes", "antibes", "grasse", "menton", "mercantour"]),
    ("Ardèche (07)", "Auvergne-Rhône-Alpes", "France", 44.752, 4.425, ["ardèche", "ardeche", "privas", "aubenas", "annonay"]),
    ("Ardennes (08)", "Grand Est", "France", 49.615, 4.641, ["ardennes", "charleville-mézières", "sedan"]),
    ("Ariège (09)", "Occitanie", "France", 42.921, 1.504, ["ariège", "ariege", "foix", "pamiers"]),
    ("Aube (10)", "Grand Est", "France", 48.304, 4.162, ["aube", "troyes"]),
    ("Aude (11)", "Occitanie", "France", 43.103, 2.414, ["aude", "carcassonne", "narbonne", "corbières"]),
    ("Aveyron (12)", "Occitanie", "France", 44.280, 2.679, ["aveyron", "rodez", "millau", "larzac"]),
    ("Bouches-du-Rhône (13)", "Provence-Alpes-Côte d'Azur", "France", 43.543, 5.087, ["bouches-du-rhône", "bouches-du-rhone", "marseille", "aix-en-provence", "arles", "camargue", "fos-sur-mer", "calanques", "étang de berre"]),
    ("Calvados (14)", "Normandie", "France", 49.100, -0.364, ["calvados", "caen", "deauville", "lisieux", "bayeux"]),
    ("Cantal (15)", "Auvergne-Rhône-Alpes", "France", 45.051, 2.669, ["cantal", "aurillac"]),
    ("Charente (16)", "Nouvelle-Aquitaine", "France", 45.718, 0.202, ["charente", "angoulême", "cognac"]),
    ("Charente-Maritime (17)", "Nouvelle-Aquitaine", "France", 45.781, -0.822, ["charente-maritime", "la rochelle", "rochefort", "saintes", "île d'oléron", "île de ré", "marais poitevin"]),
    ("Cher (18)", "Centre-Val de Loire", "France", 47.065, 2.491, ["cher", "bourges", "vierzon"]),
    ("Corrèze (19)", "Nouvelle-Aquitaine", "France", 45.357, 1.877, ["corrèze", "correze", "tulle", "brive-la-gaillarde"]),
    ("Corse-du-Sud (2A)", "Corse", "France", 41.864, 8.988, ["corse-du-sud", "ajaccio", "porto-vecchio", "bonifacio"]),
    ("Haute-Corse (2B)", "Corse", "France", 42.394, 9.206, ["haute-corse", "bastia", "calvi", "corte", "corse"]),
    ("Côte-d'Or (21)", "Bourgogne-Franche-Comté", "France", 47.425, 4.772, ["côte-d'or", "cote-d'or", "dijon", "beaune"]),
    ("Côtes-d'Armor (22)", "Bretagne", "France", 48.441, -2.864, ["côtes-d'armor", "cotes-d'armor", "saint-brieuc", "lannion", "dinan", "algues vertes"]),
    ("Creuse (23)", "Nouvelle-Aquitaine", "France", 46.090, 2.019, ["creuse", "guéret", "aubusson"]),
    ("Dordogne (24)", "Nouvelle-Aquitaine", "France", 45.104, 0.741, ["dordogne", "périgueux", "périgord", "bergerac", "sarlat"]),
    ("Doubs (25)", "Bourgogne-Franche-Comté", "France", 47.166, 6.362, ["doubs", "besançon", "montbéliard", "pontarlier"]),
    ("Drôme (26)", "Auvergne-Rhône-Alpes", "France", 44.684, 5.168, ["drôme", "drome", "valence", "montélimar", "romans-sur-isère"]),
    ("Eure (27)", "Normandie", "France", 49.114, 0.996, ["eure", "évreux", "louviers", "vernon"]),
    ("Eure-et-Loir (28)", "Centre-Val de Loire", "France", 48.388, 1.370, ["eure-et-loir", "chartres", "dreux", "châteaudun"]),
    ("Finistère (29)", "Bretagne", "France", 48.261, -4.059, ["finistère", "finistere", "brest", "quimper", "morlaix", "mer d'iroise"]),
    ("Gard (30)", "Occitanie", "France", 43.993, 4.180, ["gard", "nîmes", "alès", "cévennes"]),
    ("Haute-Garonne (31)", "Occitanie", "France", 43.359, 1.173, ["haute-garonne", "toulouse", "muret", "saint-gaudens"]),
    ("Gers (32)", "Occitanie", "France", 43.693, 0.453, ["gers", "auch"]),
    ("Gironde (33)", "Nouvelle-Aquitaine", "France", 44.826, -0.576, ["gironde", "bordeaux", "arcachon", "médoc", "libourne", "garonne", "dune du pilat"]),
    ("Hérault (34)", "Occitanie", "France", 43.580, 3.367, ["hérault", "herault", "montpellier", "béziers", "sète", "étang de thau"]),
    ("Ille-et-Vilaine (35)", "Bretagne", "France", 48.154, -1.639, ["ille-et-vilaine", "rennes", "saint-malo", "fougères"]),
    ("Indre (36)", "Centre-Val de Loire", "France", 46.778, 1.576, ["indre", "châteauroux", "brenne"]),
    ("Indre-et-Loire (37)", "Centre-Val de Loire", "France", 47.258, 0.691, ["indre-et-loire", "tours", "chinon", "amboise", "loches", "touraine"]),
    ("Isère (38)", "Auvergne-Rhône-Alpes", "France", 45.263, 5.576, ["isère", "isere", "grenoble", "vienne", "voiron", "vercors", "chartreuse"]),
    ("Jura (39)", "Bourgogne-Franche-Comté", "France", 46.729, 5.698, ["jura", "lons-le-saunier", "dole", "saint-claude"]),
    ("Landes (40)", "Nouvelle-Aquitaine", "France", 43.966, -0.784, ["landes", "mont-de-marsan", "dax", "biscarrosse", "hossegor"]),
    ("Loir-et-Cher (41)", "Centre-Val de Loire", "France", 47.617, 1.429, ["loir-et-cher", "blois", "vendôme", "romorantin", "sologne", "chambord"]),
    ("Loire (42)", "Auvergne-Rhône-Alpes", "France", 45.727, 4.165, ["saint-étienne", "saint-etienne", "roanne", "montbrison"]),
    ("Haute-Loire (43)", "Auvergne-Rhône-Alpes", "France", 45.128, 3.806, ["haute-loire", "le puy-en-velay"]),
    ("Loire-Atlantique (44)", "Pays de la Loire", "France", 47.361, -1.682, ["loire-atlantique", "nantes", "saint-nazaire", "guérande", "notre-dame-des-landes", "brière"]),
    ("Loiret (45)", "Centre-Val de Loire", "France", 47.912, 2.344, ["loiret", "orléans", "orleans", "montargis", "gien"]),
    ("Lot (46)", "Occitanie", "France", 44.624, 1.605, ["cahors", "figeac", "rocamadour"]),
    ("Lot-et-Garonne (47)", "Nouvelle-Aquitaine", "France", 44.367, 0.460, ["lot-et-garonne", "agen", "marmande", "villeneuve-sur-lot"]),
    ("Lozère (48)", "Occitanie", "France", 44.518, 3.500, ["lozère", "lozere", "mende", "aubrac"]),
    ("Maine-et-Loire (49)", "Pays de la Loire", "France", 47.390, -0.564, ["maine-et-loire", "angers", "cholet", "saumur"]),
    ("Manche (50)", "Normandie", "France", 49.079, -1.328, ["cherbourg", "saint-lô", "granville", "mont-saint-michel", "la hague", "flamanville"]),
    ("Marne (51)", "Grand Est", "France", 48.949, 4.238, ["marne", "reims", "châlons-en-champagne", "épernay"]),
    ("Haute-Marne (52)", "Grand Est", "France", 48.109, 5.226, ["haute-marne", "chaumont", "saint-dizier", "langres"]),
    ("Mayenne (53)", "Pays de la Loire", "France", 48.146, -0.658, ["mayenne", "laval"]),
    ("Meurthe-et-Moselle (54)", "Grand Est", "France", 48.786, 6.165, ["meurthe-et-moselle", "nancy", "lunéville", "toul"]),
    ("Meuse (55)", "Grand Est", "France", 48.989, 5.382, ["meuse", "bar-le-duc", "verdun", "bure"]),
    ("Morbihan (56)", "Bretagne", "France", 47.846, -2.810, ["morbihan", "vannes", "lorient", "quiberon", "belle-île"]),
    ("Moselle (57)", "Grand Est", "France", 49.037, 6.663, ["moselle", "metz", "thionville", "forbach", "cattenom"]),
    ("Nièvre (58)", "Bourgogne-Franche-Comté", "France", 47.115, 3.504, ["nièvre", "nievre", "nevers", "morvan"]),
    ("Nord (59)", "Hauts-de-France", "France", 50.447, 3.220, ["lille", "dunkerque", "valenciennes", "roubaix", "tourcoing", "douai", "gravelines"]),
    ("Oise (60)", "Hauts-de-France", "France", 49.410, 2.425, ["oise", "beauvais", "compiègne", "creil"]),
    ("Orne (61)", "Normandie", "France", 48.623, 0.128, ["orne", "alençon", "flers"]),
    ("Pas-de-Calais (62)", "Hauts-de-France", "France", 50.493, 2.288, ["pas-de-calais", "arras", "calais", "boulogne-sur-mer", "lens", "touquet"]),
    ("Puy-de-Dôme (63)", "Auvergne-Rhône-Alpes", "France", 45.726, 3.140, ["puy-de-dôme", "puy-de-dome", "clermont-ferrand", "issoire", "volvic"]),
    ("Pyrénées-Atlantiques (64)", "Nouvelle-Aquitaine", "France", 43.257, -0.761, ["pyrénées-atlantiques", "pyrenees-atlantiques", "bayonne", "pau", "biarritz", "hendaye", "urrugne", "nive", "adour", "pays basque", "béarn", "corniche basque"]),
    ("Hautes-Pyrénées (65)", "Occitanie", "France", 43.053, 0.164, ["hautes-pyrénées", "hautes-pyrenees", "tarbes", "lourdes", "gavarnie"]),
    ("Pyrénées-Orientales (66)", "Occitanie", "France", 42.599, 2.522, ["pyrénées-orientales", "pyrenees-orientales", "perpignan", "roussillon", "banyuls"]),
    ("Bas-Rhin (67)", "Grand Est", "France", 48.671, 7.551, ["bas-rhin", "strasbourg", "haguenau", "sélestat"]),
    ("Haut-Rhin (68)", "Grand Est", "France", 47.859, 7.274, ["haut-rhin", "colmar", "mulhouse", "fessenheim", "stocamine"]),
    ("Rhône (69)", "Auvergne-Rhône-Alpes", "France", 45.870, 4.641, ["rhône", "rhone", "lyon", "villeurbanne", "pierre-bénite", "vallée de la chimie", "pfas"]),
    ("Haute-Saône (70)", "Bourgogne-Franche-Comté", "France", 47.641, 6.086, ["haute-saône", "haute-saone", "vesoul"]),
    ("Saône-et-Loire (71)", "Bourgogne-Franche-Comté", "France", 46.644, 4.542, ["saône-et-loire", "saone-et-loire", "mâcon", "chalon-sur-saône", "le creusot"]),
    ("Sarthe (72)", "Pays de la Loire", "France", 47.994, 0.222, ["sarthe", "le mans"]),
    ("Savoie (73)", "Auvergne-Rhône-Alpes", "France", 45.477, 6.443, ["savoie", "chambéry", "albertville", "maurienne", "vanoise", "lyon-turin"]),
    ("Haute-Savoie (74)", "Auvergne-Rhône-Alpes", "France", 46.034, 6.428, ["haute-savoie", "annecy", "chamonix", "mont-blanc", "vallée de l'arve", "thonon", "léman"]),
    ("Paris (75)", "Île-de-France", "France", 48.856, 2.352, ["paris", "seine", "assemblée nationale", "sénat", "matignon", "élysée"]),
    ("Seine-Maritime (76)", "Normandie", "France", 49.655, 1.026, ["seine-maritime", "rouen", "le havre", "dieppe", "étretat", "lubrizol"]),
    ("Seine-et-Marne (77)", "Île-de-France", "France", 48.626, 2.933, ["seine-et-marne", "melun", "meaux", "fontainebleau"]),
    ("Yvelines (78)", "Île-de-France", "France", 48.815, 1.841, ["yvelines", "versailles", "saint-germain-en-laye", "rambouillet", "mantes"]),
    ("Deux-Sèvres (79)", "Nouvelle-Aquitaine", "France", 46.555, -0.317, ["deux-sèvres", "deux-sevres", "niort", "sainte-soline", "melle", "bressuire"]),
    ("Somme (80)", "Hauts-de-France", "France", 49.957, 2.275, ["somme", "amiens", "abbeville", "baie de somme"]),
    ("Tarn (81)", "Occitanie", "France", 43.784, 2.199, ["tarn", "albi", "castres", "a69", "sivens"]),
    ("Tarn-et-Garonne (82)", "Occitanie", "France", 44.085, 1.281, ["tarn-et-garonne", "montauban", "moissac"]),
    ("Var (83)", "Provence-Alpes-Côte d'Azur", "France", 43.441, 6.244, ["var", "toulon", "fréjus", "hyères", "porquerolles", "saint-tropez", "massif des maures"]),
    ("Vaucluse (84)", "Provence-Alpes-Côte d'Azur", "France", 44.006, 5.178, ["vaucluse", "avignon", "carpentras", "orange", "luberon", "ventoux"]),
    ("Vendée (85)", "Pays de la Loire", "France", 46.675, -1.298, ["vendée", "vendee", "la roche-sur-yon", "les sables-d'olonne", "noirmoutier", "île d'yeu"]),
    ("Vienne (86)", "Nouvelle-Aquitaine", "France", 46.564, 0.459, ["vienne", "poitiers", "châtellerault"]),
    ("Haute-Vienne (87)", "Nouvelle-Aquitaine", "France", 45.891, 1.235, ["haute-vienne", "limoges"]),
    ("Vosges (88)", "Grand Est", "France", 48.196, 6.380, ["vosges", "épinal", "vittel", "gérardmer"]),
    ("Yonne (89)", "Bourgogne-Franche-Comté", "France", 47.840, 3.564, ["yonne", "auxerre", "sens"]),
    ("Territoire de Belfort (90)", "Bourgogne-Franche-Comté", "France", 47.632, 6.929, ["territoire de belfort", "belfort"]),
    ("Essonne (91)", "Île-de-France", "France", 48.522, 2.243, ["essonne", "évry", "saclay", "palaiseau"]),
    ("Hauts-de-Seine (92)", "Île-de-France", "France", 48.847, 2.246, ["hauts-de-seine", "nanterre", "boulogne-billancourt", "la défense"]),
    ("Seine-Saint-Denis (93)", "Île-de-France", "France", 48.917, 2.478, ["seine-saint-denis", "bobigny", "saint-denis", "montreuil"]),
    ("Val-de-Marne (94)", "Île-de-France", "France", 48.777, 2.469, ["val-de-marne", "créteil", "vitry-sur-seine", "orly"]),
    ("Val-d'Oise (95)", "Île-de-France", "France", 49.082, 2.131, ["val-d'oise", "cergy", "argenteuil", "roissy", "gonesse"]),
    ("Guadeloupe (971)", "Guadeloupe (DOM)", "France", 16.250, -61.550, ["guadeloupe", "pointe-à-pitre", "basse-terre", "chlordécone", "sargasses"]),
    ("Martinique (972)", "Martinique (DOM)", "France", 14.641, -61.024, ["martinique", "fort-de-france"]),
    ("Guyane (973)", "Guyane (DOM)", "France", 3.933, -53.125, ["guyane", "cayenne", "kourou", "orpaillage"]),
    ("La Réunion (974)", "La Réunion (DOM)", "France", -21.115, 55.536, ["la réunion", "réunion", "saint-denis", "piton de la fournaise"]),
    ("Saint-Pierre-et-Miquelon (975)", "Outre-mer — Collectivités (COM / TOM)", "France", 46.885, -56.316, ["saint-pierre-et-miquelon"]),
    ("Mayotte (976)", "Mayotte (DOM)", "France", -12.827, 45.166, ["mayotte", "mamoudzou"]),
    ("Saint-Barthélemy (977)", "Outre-mer — Collectivités (COM / TOM)", "France", 17.900, -62.833, ["saint-barthélemy", "saint-barthelemy"]),
    ("Saint-Martin (978)", "Outre-mer — Collectivités (COM / TOM)", "France", 18.070, -63.050, ["saint-martin"]),
    ("Terres australes et antarctiques françaises (984)", "Outre-mer — Collectivités (COM / TOM)", "France", -49.350, 69.350, ["kerguelen", "taaf", "terres australes", "crozet"]),
    ("Wallis-et-Futuna (986)", "Outre-mer — Collectivités (COM / TOM)", "France", -13.768, -177.156, ["wallis-et-futuna", "wallis"]),
    ("Polynésie française (987)", "Outre-mer — Collectivités (COM / TOM)", "France", -17.680, -149.410, ["polynésie française", "tahiti", "papeete", "moorea"]),
    ("Nouvelle-Calédonie (988)", "Outre-mer — Collectivités (COM / TOM)", "France", -21.250, 165.450, ["nouvelle-calédonie", "noumea", "nouméa", "nickel"]),
]

WORLD_GEO_TABLE: list[tuple[str, str, float, float, list[str]]] = [
    ("Europe", "Espagne", 40.416, -3.703, ["espagne", "madrid", "barcelone", "valence", "andalousie", "catalogne", "euskadi", "spain"]),
    ("Europe", "Allemagne", 51.165, 10.451, ["allemagne", "berlin", "munich", "rhin", "germany"]),
    ("Europe", "Italie", 42.504, 12.573, ["italie", "rome", "venise", "milan", "sicile", "italy"]),
    ("Europe", "Royaume-Uni", 53.500, -2.500, ["royaume-uni", "londres", "angleterre", "écosse", "uk", "britain"]),
    ("Europe", "Belgique", 50.850, 4.352, ["belgique", "bruxelles", "wallonie", "flandre", "belgium"]),
    ("Europe", "Suisse", 46.818, 8.227, ["suisse", "genève", "zurich", "switzerland"]),
    ("Europe", "Russie", 61.524, 105.318, ["russie", "moscou", "sibérie", "arctique russe", "russia"]),
    ("Europe", "Norvège", 60.472, 8.468, ["norvège", "oslo", "norway"]),
    ("Europe", "Portugal", 39.399, -8.224, ["portugal", "lisbonne"]),
    ("Europe", "Grèce", 39.074, 21.824, ["grèce", "athènes", "greece"]),
    ("Amérique du Nord", "États-Unis", 39.828, -98.579, ["états-unis", "etats-unis", "washington", "californie", "texas", "new york", "alaska", "usa", "united states", "u.s."]),
    ("Amérique du Nord", "Canada", 56.130, -106.346, ["canada", "québec", "montréal", "vancouver", "ontario"]),
    ("Amérique du Sud", "Brésil", -10.800, -53.200, ["brésil", "bresil", "amazonie", "amazon", "brazil", "belém", "belem", "rio"]),
    ("Amérique du Sud", "Colombie", 4.571, -74.297, ["colombie", "colombia", "bogota"]),
    ("Amérique du Sud", "Pérou", -9.190, -75.015, ["pérou", "peru", "lima"]),
    ("Afrique", "Kenya", -0.023, 37.906, ["kenya", "nairobi", "lamu"]),
    ("Afrique", "République démocratique du Congo", -2.880, 23.656, ["congo", "rdc", "kinshasa", "bassin du congo"]),
    ("Afrique", "Maroc", 31.791, -7.092, ["maroc", "rabat", "casablanca", "morocco"]),
    ("Afrique", "Afrique du Sud", -30.559, 22.937, ["afrique du sud", "south africa", "le cap"]),
    ("Asie", "Chine", 35.861, 104.195, ["chine", "pékin", "shanghai", "china"]),
    ("Asie", "Inde", 20.593, 78.962, ["inde", "delhi", "india"]),
    ("Asie", "Indonésie", -0.789, 113.921, ["indonésie", "indonesie", "indonesia", "bornéo", "sumatra", "java"]),
    ("Asie", "Japon", 36.204, 138.252, ["japon", "tokyo", "fukushima", "japan"]),
    ("Océanie", "Australie", -25.274, 133.775, ["australie", "sydney", "australia", "grande barrière"]),
]


def is_demo_id(item_id: str) -> bool:
    return any(str(item_id or "").startswith(p) for p in DEMO_ID_PREFIXES)


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def utc_now_iso() -> str:
    return utc_now().strftime("%Y-%m-%dT%H:%M:%SZ")


def load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def save_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def strip_html(text: str) -> str:
    unescaped = html.unescape(text or "")
    clean = re.sub(r"<[^>]+>", " ", unescaped)
    clean = re.sub(r"\s+", " ", clean).strip()
    return clean


def parse_item_date(raw_date: str | None) -> dt.date | None:
    if not raw_date:
        return None
    s = raw_date.strip()
    # RFC 2822 (RSS <pubDate>)
    try:
        parsed = email.utils.parsedate_to_datetime(s)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(dt.timezone.utc).date()
    except Exception:
        pass
    # ISO 8601 (Atom <updated> / <published>)
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        try:
            return dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            pass
    return None


def detect_geo(text: str, default_geo: dict[str, str], default_coords: tuple[float, float], uid: str) -> tuple[dict[str, str], float, float]:
    hay = f" {text.lower()} "
    # 1. Départements & villes de France + DROM-COM
    for dep, reg, pays, lat, lng, keywords in FR_GEO_TABLE:
        for kw in keywords:
            if re.search(rf"(?<![a-zà-öø-ÿ]){re.escape(kw)}(?![a-zà-öø-ÿ])", hay):
                # Léger décalage déterministe (~0.02°) pour éviter la superposition parfaite de deux pins
                jitter_lat = ((int(uid[:3], 16) % 41) - 20) * 0.0012
                jitter_lng = ((int(uid[3:6], 16) % 41) - 20) * 0.0015
                return (
                    {"continent": "Europe", "pays": pays, "region": reg, "departement": dep},
                    round(lat + jitter_lat, 4),
                    round(lng + jitter_lng, 4),
                )
    # 2. Autres pays du monde
    for cont, pays, lat, lng, keywords in WORLD_GEO_TABLE:
        for kw in keywords:
            if re.search(rf"(?<![a-zà-öø-ÿ]){re.escape(kw)}(?![a-zà-öø-ÿ])", hay):
                jitter_lat = ((int(uid[:3], 16) % 41) - 20) * 0.015
                jitter_lng = ((int(uid[3:6], 16) % 41) - 20) * 0.018
                return (
                    {"continent": cont, "pays": pays, "region": "", "departement": ""},
                    round(lat + jitter_lat, 4),
                    round(lng + jitter_lng, 4),
                )
    # 3. Repli par défaut du flux (avec léger décalage pour garder les points lisibles)
    jitter_lat = ((int(uid[:3], 16) % 41) - 20) * 0.004
    jitter_lng = ((int(uid[3:6], 16) % 41) - 20) * 0.005
    return dict(default_geo), round(default_coords[0] + jitter_lat, 4), round(default_coords[1] + jitter_lng, 4)


def detect_domain(text: str, default_domain: str) -> str:
    if FAUNE_RE.search(text):
        return "faune"
    if FLORE_RE.search(text):
        return "flore"
    return default_domain


def load_custom_ops_feeds() -> list[dict[str, Any]]:
    p = DATA_DIR / "custom_sources.json"
    if not p.exists():
        return []
    raw = load_json(p, {"sources": []})
    feeds: list[dict[str, Any]] = []
    for src in raw.get("sources", []):
        url = (src.get("url") or "").strip()
        if not url.startswith(("http://", "https://")):
            continue
        feeds.append({
            "id": src.get("id") or f"custom-{hashlib.sha256(url.encode()).hexdigest()[:8]}",
            "name": src.get("name") or url,
            "category": src.get("category") or "activisme",
            "domain": "ecosystemes",
            "lang": "fr",
            "grade": src.get("grade") or "B",
            "limit": 10,
            "geo": {"continent": "Europe", "pays": "France", "region": "", "departement": ""},
            "coords": (46.603, 1.888),
            "urls": [url],
        })
    return feeds


def fetch_with_backoff(url: str, max_retries: int = 3, timeout: int = 12, strong_force: bool = False) -> tuple[bytes | None, int, str]:
    ctx = ssl.create_default_context()
    last_err = ""
    start = time.perf_counter()
    eff_timeout = 24 if strong_force else timeout
    eff_retries = 4 if strong_force else max_retries
    for attempt in range(eff_retries):
        ua = random.choice(USER_AGENTS)
        headers = {
            "User-Agent": ua,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*",
        }
        if strong_force:
            headers.update({
                "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
                "Cache-Control": "no-cache",
                "Pragma": "no-cache",
            })
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=eff_timeout, context=ctx) as resp:
                body = resp.read()
                latency_ms = int((time.perf_counter() - start) * 1000)
                return body, latency_ms, ""
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = str(exc)
            if attempt < eff_retries - 1:
                time.sleep((1.5 ** attempt) + random.uniform(0.1, 0.3))
    latency_ms = int((time.perf_counter() - start) * 1000)
    return None, latency_ms, last_err


def is_valid_rss_xml(raw_xml: bytes) -> bool:
    try:
        root = ET.fromstring(raw_xml)
    except ET.ParseError:
        return False
    tag = (root.tag or "").lower()
    return any(tok in tag for tok in ("rss", "feed", "rdf"))


def parse_rss_items(raw_xml: bytes, feed: dict[str, Any], cutoff_date: dt.date) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(raw_xml)
    except ET.ParseError:
        return items

    limit = int(feed.get("limit", 10))
    nodes = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
    today_date = utc_now().date()

    for node in nodes:
        if len(items) >= limit:
            break
        title = strip_html(
            (node.findtext("title") or node.findtext("{http://www.w3.org/2005/Atom}title") or "").strip()
        )
        link = (node.findtext("link") or "").strip()
        if not link:
            for link_el in node.findall("{http://www.w3.org/2005/Atom}link"):
                href = (link_el.attrib.get("href") or "").strip()
                if href and link_el.attrib.get("rel", "alternate") == "alternate":
                    link = href
                    break
            if not link:
                link_el = node.find("{http://www.w3.org/2005/Atom}link")
                if link_el is not None:
                    link = (link_el.attrib.get("href") or "").strip()

        raw_desc = (
            node.findtext("description")
            or node.findtext("{http://www.w3.org/2005/Atom}summary")
            or node.findtext("{http://www.w3.org/2005/Atom}content")
            or ""
        )
        desc = strip_html(raw_desc)[:360]
        if not title or not link or not re.match(r"^https?://[^\s/$.?#].[^\s]*$", link, re.IGNORECASE):
            continue

        # Extraire le vrai média source si flux Google News ("Titre - Média")
        source_name = feed["name"]
        src_el = node.find("source")
        if src_el is not None and (src_el.text or "").strip():
            source_name = f"{src_el.text.strip()} (OSINT)"

        raw_pub = (
            node.findtext("pubDate")
            or node.findtext("{http://purl.org/dc/elements/1.1/}date")
            or node.findtext("{http://www.w3.org/2005/Atom}published")
            or node.findtext("{http://www.w3.org/2005/Atom}updated")
        )
        item_date = parse_item_date(raw_pub) or today_date
        # Ignorer d'emblée les articles au-delà de la fenêtre de 15 jours glissants
        if item_date < cutoff_date:
            continue

        full_text = f"{title} {desc}"

        # Filtre thématique environnement pour les flux généralistes
        if feed.get("require_env_keywords") and not ENV_FILTER_RE.search(full_text):
            continue

        # Filtre strict Article 3 : jamais de localisation temps réel de forces de l'ordre / secours
        if FORBIDDEN_LIVE_LOC_RE.search(full_text):
            continue

        uid = hashlib.sha256(f"{feed['id']}:{link}".encode("utf-8")).hexdigest()[:12]
        category = feed["category"]
        tactical_type = None

        if category == "activisme" or OPS_KEYWORDS_RE.search(full_text):
            category = "activisme"
            if re.search(r"sabotage|câble|cable|transformateur|incendie\s+volontaire", full_text, re.I):
                tactical_type = "sabotage"
            elif re.search(r"\bzad\b|occupation", full_text, re.I):
                tactical_type = "zad"
            elif re.search(r"ecoterroris|écoterroris", full_text, re.I):
                tactical_type = "ecoterrorisme"
            else:
                tactical_type = "action_directe"
        elif category == "atteintes" and INITIATIVE_RE.search(title):
            category = "initiatives"

        geo, lat, lng = detect_geo(full_text, feed["geo"], feed["coords"], uid)
        domain = detect_domain(full_text, feed.get("domain", "ecosystemes"))

        entry: dict[str, Any] = {
            "id": f"osint-{uid}",
            "category": category,
            "title": title,
            "title_fr": title,
            "summary": desc or title,
            "summary_fr": desc or title,
            "lang": feed.get("lang", "fr"),
            "date": item_date.isoformat(),
            "source": source_name,
            "url": link,
            "lat": lat,
            "lng": lng,
            "geo": geo,
            "domain": domain,
            "severity": "positif" if category == "initiatives" else ("desinfo" if category == "fakenews" else "moyenne"),
            "priority_watch": bool(WATCH_KEYWORDS_RE.search(full_text)),
            "source_reliability": {
                "grade": feed.get("grade", "B"),
                "label": "Institutionnel / Scientifique" if feed.get("grade") == "A" else "Presse / OSINT recoupé",
            },
            "tags": [feed["id"].replace("rss-", ""), category, domain],
        }
        if tactical_type:
            entry["tactical_type"] = tactical_type
            entry["modus_operandi"] = {
                "vecteur": "Action / dégradation signalée (presse ouverte)",
                "cible": "Infrastructure / site environnemental",
                "creneau": "Voir article source",
                "revendication": "Source ouverte",
                "recurrence": "Suivi OSINT 15 jours",
                "criticite": 4 if tactical_type in ("sabotage", "ecoterrorisme") else 3,
            }
        items.append(entry)
    return items


def _process_single_feed(
    feed: dict[str, Any],
    prev: dict[str, Any],
    now: dt.datetime,
    cutoff_date: dt.date,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    fid = feed["id"]
    cooldown_until = prev.get("cooldown_until")
    retry_after = prev.get("retry_after")
    prev_fails = int(prev.get("consecutive_failures", 0))

    if cooldown_until:
        try:
            cd_dt = dt.datetime.strptime(cooldown_until, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
            if now < cd_dt:
                return [], [], {
                    **prev,
                    "status": "paused_until_tomorrow",
                    "note": f"3 tentatives forcées (toutes les {RETRY_INTERVAL_HOURS}h) échouées — nouvelle tentative prévue le lendemain ({cooldown_until}).",
                }
            prev_fails = 0
        except ValueError:
            pass

    if retry_after and prev_fails > 0:
        try:
            ra_dt = dt.datetime.strptime(retry_after, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
            if now < ra_dt:
                return [], [], {
                    **prev,
                    "status": "retry_scheduled",
                    "note": f"Tentative forcée {prev_fails}/{MAX_FORCED_RETRIES} programmée à {retry_after} (intervalle {RETRY_INTERVAL_HOURS}h).",
                }
        except ValueError:
            pass

    fetched_items: list[dict[str, Any]] = []
    used_url = feed["urls"][0]
    status = "error"
    latency_ms = 0
    last_err = ""
    reachable_empty = False

    # Bascule miroir immédiate : on ajoute d'emblée le relais Google News de domaine en secours ultime
    is_strong_force = prev_fails >= 1
    candidate_urls = list(feed["urls"])
    dom_match = re.match(r"https?://(?:www\.)?([^/]+)", feed["urls"][0])
    if dom_match and "news.google.com" not in dom_match.group(1):
        dom = dom_match.group(1)
        lang = feed.get("lang", "fr")
        if lang == "en":
            mirror = f"https://news.google.com/rss/search?q=site:{dom}+(climate+OR+environment+OR+biodiversity)+when:14d&hl=en&gl=US&ceid=US:en"
        else:
            mirror = f"https://news.google.com/rss/search?q=site:{dom}+(climat+OR+environnement+OR+biodiversit%C3%A9)+when:14d&hl=fr&gl=FR&ceid=FR:fr"
        if mirror not in candidate_urls:
            candidate_urls.append(mirror)

    for idx, candidate_url in enumerate(candidate_urls):
        body, latency_ms, err = fetch_with_backoff(candidate_url, strong_force=is_strong_force)
        if body and is_valid_rss_xml(body):
            parsed = parse_rss_items(body, feed, cutoff_date)
            if parsed:
                fetched_items = parsed
                used_url = candidate_url
                status = "ok" if idx == 0 else "fallback"
                break
            reachable_empty = True
            used_url = candidate_url
            last_err = f"Flux sain (0 nouvel article dans les {RETENTION_DAYS} derniers jours)"
        else:
            last_err = err or "Réponse XML/RSS invalide"

    pub_items: list[dict[str, Any]] = []
    ops_items: list[dict[str, Any]] = []

    if fetched_items:
        for item in fetched_items:
            if item["category"] == "activisme":
                ops_items.append(item)
            else:
                pub_items.append(item)
        return pub_items, ops_items, {
            "id": fid,
            "name": feed["name"],
            "primary_url": feed["urls"][0],
            "active_url": used_url,
            "status": status,
            "consecutive_failures": 0,
            "retry_after": None,
            "latency_ms": latency_ms,
            "last_success": utc_now_iso(),
            "cooldown_until": None,
            "items_fetched": len(fetched_items),
            "note": "Bascule automatique sur miroir réussie." if status == "fallback" else "Nominal",
        }

    # Ne pas compter comme une panne un flux parfaitement joignable mais calme sur 15 jours
    if reachable_empty:
        return [], [], {
            "id": fid,
            "name": feed["name"],
            "primary_url": feed["urls"][0],
            "active_url": used_url,
            "status": "ok",
            "consecutive_failures": 0,
            "retry_after": None,
            "latency_ms": latency_ms,
            "last_success": utc_now_iso(),
            "cooldown_until": None,
            "items_fetched": 0,
            "note": last_err,
        }

    fails = prev_fails + 1
    cd_str = None
    ra_str = None
    if fails <= MAX_FORCED_RETRIES:
        ra_str = (now + dt.timedelta(hours=RETRY_INTERVAL_HOURS)).strftime("%Y-%m-%dT%H:%M:%SZ")
        final_status = "retry_scheduled"
        note = f"Échec ({last_err[:80]}) — tentative forcée {fails}/{MAX_FORCED_RETRIES} dans {RETRY_INTERVAL_HOURS}h ({ra_str})."
    elif fails == MAX_FORCED_RETRIES + 1:
        ra_str = (now + dt.timedelta(hours=RETRY_INTERVAL_HOURS)).strftime("%Y-%m-%dT%H:%M:%SZ")
        final_status = "strong_retry_scheduled"
        note = f"3 tentatives échouées — forçage renforcé + relais miroir programmé dans {RETRY_INTERVAL_HOURS}h ({ra_str})."
    else:
        tomorrow = (now + dt.timedelta(days=1)).replace(hour=6, minute=0, second=0, microsecond=0)
        cd_str = tomorrow.strftime("%Y-%m-%dT%H:%M:%SZ")
        final_status = "paused_until_tomorrow"
        note = f"Échec après forçage renforcé ({last_err[:70]}) — reprise automatique le lendemain ({cd_str})."

    return [], [], {
        "id": fid,
        "name": feed["name"],
        "primary_url": feed["urls"][0],
        "active_url": used_url,
        "status": final_status,
        "consecutive_failures": fails,
        "retry_after": ra_str,
        "latency_ms": latency_ms,
        "last_success": prev.get("last_success"),
        "cooldown_until": cd_str,
        "items_fetched": 0,
        "note": note,
    }


def collect_rss_with_self_healing() -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    prev_health = load_json(DATA_DIR / "rss_health.json", {"feeds": []})
    prev_by_id = {f["id"]: f for f in prev_health.get("feeds", [])}

    public_collected: list[dict[str, Any]] = []
    ops_collected: list[dict[str, Any]] = []

    now = utc_now()
    cutoff_date = (now - dt.timedelta(days=RETENTION_DAYS)).date()
    all_feeds = list(RSS_FEEDS) + load_custom_ops_feeds()
    results_by_id: dict[str, tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]] = {}

    # Collecte parallèle (8 workers) pour une stabilité et une vitesse optimales
    with ThreadPoolExecutor(max_workers=8) as pool:
        future_map = {
            pool.submit(_process_single_feed, feed, prev_by_id.get(feed["id"], {}), now, cutoff_date): feed["id"]
            for feed in all_feeds
        }
        for fut in as_completed(future_map):
            fid = future_map[fut]
            try:
                results_by_id[fid] = fut.result()
            except Exception as exc:
                results_by_id[fid] = ([], [], {
                    "id": fid,
                    "name": fid,
                    "primary_url": "",
                    "active_url": "",
                    "status": "retry_scheduled",
                    "consecutive_failures": 1,
                    "retry_after": (now + dt.timedelta(hours=RETRY_INTERVAL_HOURS)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "latency_ms": 0,
                    "last_success": prev_by_id.get(fid, {}).get("last_success"),
                    "cooldown_until": None,
                    "items_fetched": 0,
                    "note": f"Exception collecteur : {str(exc)[:80]}",
                })

    health_entries: list[dict[str, Any]] = []
    for feed in all_feeds:
        pub, ops, h = results_by_id[feed["id"]]
        public_collected.extend(pub)
        ops_collected.extend(ops)
        health_entries.append(h)

    summary = {
        "total_feeds": len(health_entries),
        "healthy": sum(1 for f in health_entries if f["status"] == "ok"),
        "fallback_active": sum(1 for f in health_entries if f["status"] == "fallback"),
        "retry_scheduled": sum(1 for f in health_entries if f["status"] in ("retry_scheduled", "strong_retry_scheduled")),
        "paused_cooldown": sum(1 for f in health_entries if f["status"] in ("paused_cooldown", "paused_until_tomorrow")),
        "retention_days": RETENTION_DAYS,
        "retry_policy": f"Collecte parallèle (8 workers) + bascule miroir immédiate + {MAX_FORCED_RETRIES} tentatives toutes les {RETRY_INTERVAL_HOURS}h",
    }
    health_payload = {
        "generated_at": utc_now_iso(),
        "summary": summary,
        "feeds": health_entries,
    }
    return public_collected, ops_collected, health_payload


def refresh_monthly_peer_reviewed_science() -> None:
    path = DATA_DIR / "idees_recues.json"
    current = load_json(path, {"generated_at": utc_now_iso(), "update_cadence": "mensuelle", "peer_reviewed_only": True, "items": []})
    month_tag = utc_now().strftime("%Y-%m")

    if any(it.get("month") == month_tag and str(it.get("id", "")).startswith("oa-") for it in current.get("items", [])):
        return

    api_url = (
        "https://api.openalex.org/works?"
        "filter=is_oa:true,type:article,concepts.id:C132651083&sort=cited_by_count:desc&per-page=2"
    )
    body, _lat, _err = fetch_with_backoff(api_url, max_retries=2, timeout=10)
    if not body:
        return
    try:
        payload = json.loads(body.decode("utf-8"))
    except Exception:
        return

    existing_dois = {it.get("doi") for it in current.get("items", [])}
    added = 0
    for work in payload.get("results", []):
        doi_raw = (work.get("doi") or "").replace("https://doi.org/", "").strip()
        if not doi_raw or doi_raw in existing_dois:
            continue
        title = work.get("display_name") or ""
        authors = ", ".join(
            a.get("author", {}).get("display_name", "")
            for a in (work.get("authorships") or [])[:4]
            if a.get("author", {}).get("display_name")
        ) or "Collectif scientifique"
        journal = (work.get("primary_location") or {}).get("source", {}).get("display_name") or "OpenAlex Peer-Reviewed"
        year = work.get("publication_year") or utc_now().year

        current["items"].insert(0, {
            "id": f"oa-{hashlib.sha256(doi_raw.encode()).hexdigest()[:8]}",
            "month": month_tag,
            "myth": f"Questionnement fréquent autour de : « {title} »",
            "consensus_title": title,
            "original_title": title,
            "lang": "en",
            "authors": authors,
            "journal": f"{journal} (Peer-Reviewed / OpenAlex)",
            "year": year,
            "doi": doi_raw,
            "url": f"https://doi.org/{doi_raw}",
            "abstract_en": f"Peer-reviewed open-access publication indexed via OpenAlex ({journal}, {year}). Consult full text via DOI.",
            "abstract_fr": f"Publication scientifique en libre accès évaluée par les pairs ({journal}, {year}), indexée via OpenAlex. Consultez l'étude complète via le lien DOI.",
            "takeaways": ["Source évaluée par les pairs avec identifiant DOI pérenne."],
            "lat": 48.856,
            "lng": 2.352,
            "tags": ["OpenAlex", "peer-reviewed", "climat"],
        })
        existing_dois.add(doi_raw)
        added += 1

    if added:
        current["generated_at"] = utc_now_iso()
        current["items"] = current["items"][:24]
        save_json(path, current)


def merge_and_purge_15d(existing: list[dict[str, Any]], incoming: list[dict[str, Any]], max_items: int = 120) -> list[dict[str, Any]]:
    """Fusionne les articles réels, supprime définitivement toute démo et purge tout article > 15 jours."""
    cutoff_iso = (utc_now() - dt.timedelta(days=RETENTION_DAYS)).date().isoformat()
    by_id: dict[str, dict[str, Any]] = {}
    seen_title_keys: set[str] = set()

    for it in list(incoming) + list(existing):
        item_id = str(it.get("id", ""))
        if not item_id or is_demo_id(item_id):
            continue
        item_date = str(it.get("date", ""))
        if not item_date or item_date < cutoff_iso:
            continue
        title_key = re.sub(r"[^a-z0-9]", "", (it.get("title_fr") or it.get("title") or "").lower())[:48]
        if item_id in by_id or (title_key and title_key in seen_title_keys):
            continue
        by_id[item_id] = it
        if title_key:
            seen_title_keys.add(title_key)

    merged = list(by_id.values())
    merged.sort(key=lambda x: x.get("date", ""), reverse=True)
    return merged[:max_items]


def update_archives(public_items: list[dict[str, Any]], ops_items: list[dict[str, Any]]) -> None:
    """Conserve l'historique réel (sans aucun article de démo) pour les recherches calendaires passées."""
    arch_path = DATA_DIR / "archives_osint.json"
    arch = load_json(arch_path, {"generated_at": utc_now_iso(), "records": []})
    by_id = {
        r["id"]: r
        for r in arch.get("records", [])
        if "id" in r and not is_demo_id(r["id"])
    }

    for it in public_items:
        by_id[it["id"]] = {
            "id": it["id"],
            "category": it["category"],
            "visibility": "citoyen",
            "domain": it.get("domain", "ecosystemes"),
            "date": it.get("date", ""),
            "title": it.get("title_fr") or it.get("title", ""),
            "summary": it.get("summary_fr") or it.get("summary", ""),
            "source": it.get("source", ""),
            "url": it.get("url", ""),
            "geo": it.get("geo", {}),
            "lat": it.get("lat"),
            "lng": it.get("lng"),
            "tags": it.get("tags", []),
        }
    for it in ops_items:
        by_id[it["id"]] = {
            "id": it["id"],
            "category": "activisme",
            "visibility": "operationnel",
            "domain": it.get("domain", "ecosystemes"),
            "tactical_type": it.get("tactical_type", "action_directe"),
            "modus_operandi": it.get("modus_operandi"),
            "date": it.get("date", ""),
            "title": it.get("title_fr") or it.get("title", ""),
            "summary": it.get("summary_fr") or it.get("summary", ""),
            "source": it.get("source", ""),
            "url": it.get("url", ""),
            "geo": it.get("geo", {}),
            "lat": it.get("lat"),
            "lng": it.get("lng"),
            "tags": it.get("tags", []),
        }

    records = sorted(by_id.values(), key=lambda x: x.get("date", ""), reverse=True)[:5000]
    save_json(arch_path, {"generated_at": utc_now_iso(), "retention_policy": "Historique OSINT réel (cartes actives purgées tous les 15 jours)", "records": records})


def main() -> int:
    dry_run = os.environ.get("BEGIBERDE_OFFLINE_TEST") == "1"
    if dry_run:
        print("[BegiBerde] Mode test hors-ligne : vérification des fichiers data/*.json sans appel réseau.")
        for fname in ("veille_data.json", "veille_ops.json", "archives_osint.json", "idees_recues.json", "rss_health.json"):
            p = DATA_DIR / fname
            assert p.exists(), f"Fichier manquant : {p}"
            json.loads(p.read_text(encoding="utf-8"))
        print("[BegiBerde] Validation des fichiers JSON réussie.")
        return 0

    pub_new, ops_new, health = collect_rss_with_self_healing()

    pub_path = DATA_DIR / "veille_data.json"
    pub_cur = load_json(pub_path, {"generated_at": utc_now_iso(), "edition": "citoyen", "items": []})
    pub_merged = merge_and_purge_15d(pub_cur.get("items", []), pub_new, max_items=500)
    pub_payload = {
        "generated_at": utc_now_iso(),
        "edition": "citoyen",
        "retention_days": RETENTION_DAYS,
        "source_policy": "100% OSINT — Flux quotidiens réels (purge automatique > 15 jours). Aucune position temps réel des forces de l'ordre ou des secours.",
        "items": pub_merged,
    }
    save_json(pub_path, pub_payload)

    ops_path = DATA_DIR / "veille_ops.json"
    ops_cur = load_json(ops_path, {"generated_at": utc_now_iso(), "edition": "operationnel", "items": []})
    ops_merged = merge_and_purge_15d(ops_cur.get("items", []), ops_new, max_items=150)
    ops_payload = {
        "generated_at": utc_now_iso(),
        "edition": "operationnel",
        "retention_days": RETENTION_DAYS,
        "classification": "DIFFUSION RESTREINTE — ÉDITION OPÉRATIONNELLE UNIQUEMENT (FORCES DE L'ORDRE & MODÉRATEUR)",
        "source_policy": "Sources ouvertes uniquement (presse, communiqués). Purge automatique des cartes > 15 jours. Aucune donnée temps réel sur les dispositifs des forces de l'ordre ou des secours.",
        "items": ops_merged,
    }
    save_json(ops_path, ops_payload)

    update_archives(pub_merged, ops_merged)
    refresh_monthly_peer_reviewed_science()
    save_json(DATA_DIR / "rss_health.json", health)

    print(
        f"[BegiBerde] Collecte quotidienne terminée : {len(pub_merged)} fiches Citoyen, {len(ops_merged)} fiches Ops "
        f"(fenêtre {RETENTION_DAYS}j, démo purgée), flux sains={health['summary']['healthy'] + health['summary']['fallback_active']}/{health['summary']['total_feeds']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

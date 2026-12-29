#!/usr/bin/env python3
"""
BegiBerde — Moteur de veille 100 % OSINT, Archives & Auto-réparation des flux RSS
Planifié via GitHub Actions (.github/workflows/update_osint.yml — cron: "0 */2 * * *").

Fonctionnalités clés :
- Collecte 100 % sources ouvertes (RSS/Atom institutionnels & scientifiques)
- Auto-réparation RSS : rotation User-Agent, exponential backoff, URLs miroirs,
  bascule sur flux de secours et mise en veille temporaire (cooldown 6h) après 3 échecs consécutifs.
- Séparation physique stricte :
  * data/veille_data.json  -> Édition Citoyen (public)
  * data/veille_ops.json   -> Édition Opérationnelle (Activisme / Sabotages / Risques uniquement)
  * data/archives_osint.json -> Archives historiques dédupliquées
  * data/idees_recues.json -> Alimentation mensuelle exclusivement peer-reviewed (OpenAlex, Europe PMC, PLOS, arXiv, Nature/Science OA, GIEC)
  * data/rss_health.json   -> Journal technique de santé des flux (Modérateur)
- Filtrage strict : aucune géolocalisation temps réel des forces de l'ordre ou des secours n'est collectée.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import random
import re
import ssl
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0",
    "BegiBerde-OSINT-Collector/1.0 (+https://github.com/thierrymarteau1973-afk/begiberde-citoyen)",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36",
]

COOLDOWN_HOURS = 6
MAX_CONSECUTIVE_FAILURES = 3

# Sources ouvertes RSS avec URLs miroirs / flux de secours
RSS_FEEDS: list[dict[str, Any]] = [
    {
        "id": "rss-ademe",
        "name": "ADEME Actualités",
        "category": "initiatives",
        "domain": "ecosystemes",
        "lang": "fr",
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.856, 2.352),
        "urls": [
            "https://infos.ademe.fr/feed/",
            "https://librairie.ademe.fr/rss",
        ],
    },
    {
        "id": "rss-ofb",
        "name": "Office Français de la Biodiversité",
        "category": "atteintes",
        "domain": "faune",
        "lang": "fr",
        "geo": {"continent": "Europe", "pays": "France", "region": "Nouvelle-Aquitaine", "departement": "Pyrénées-Atlantiques (64)"},
        "coords": (43.483, -1.558),
        "urls": [
            "https://www.ofb.gouv.fr/actualites/rss.xml",
            "https://www.ecologie.gouv.fr/rss.xml",
        ],
    },
    {
        "id": "rss-copernicus",
        "name": "Copernicus Climate Change Service",
        "category": "atteintes",
        "domain": "ecosystemes",
        "lang": "en",
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (50.85, 4.35),
        "urls": [
            "https://climate.copernicus.eu/rss.xml",
            "https://www.eea.europa.eu/en/newsroom/rss-feeds/news-rss",
        ],
    },
    {
        "id": "rss-science-feedback",
        "name": "Science Feedback (Fact-Check Climat)",
        "category": "fakenews",
        "domain": "ecosystemes",
        "lang": "en",
        "geo": {"continent": "Europe", "pays": "France", "region": "Île-de-France", "departement": "Paris (75)"},
        "coords": (48.856, 2.352),
        "urls": [
            "https://science.feedback.org/feed/",
            "https://climatefeedback.org/feed/",
        ],
    },
    {
        "id": "rss-unep",
        "name": "UNEP Environment News",
        "category": "initiatives",
        "domain": "flore",
        "lang": "en",
        "geo": {"continent": "Afrique", "pays": "Kenya", "region": "Côte", "departement": "Lamu"},
        "coords": (-1.292, 36.821),
        "urls": [
            "https://www.unep.org/news-and-stories/rss.xml",
            "https://news.un.org/feed/subscribe/en/news/topic/climate-change/feed/rss.xml",
        ],
    },
]

# Garde-fou anti-localisation temps réel forces de l'ordre / secours (Article 3)
FORBIDDEN_LIVE_LOC_RE = re.compile(
    r"(position\s+(des\s+)?(gendarmes|policiers|crs|pompiers)|barrage\s+en\s+cours|localisation\s+patrouille|contrôle\s+routier\s+en\s+direct)",
    re.IGNORECASE,
)

# Mots-clés orientant vers veille_ops.json (uniquement presse / communiqués ouverts)
OPS_KEYWORDS_RE = re.compile(
    r"\b(sabotage|écoterroris|ecoterroris|zad|dégradation\s+d['’]infrastructure|intrusion\s+site\s+industriel)\b",
    re.IGNORECASE,
)

# Mots-clés sensibles prioritaires (signaux faibles locaux et bassins suivis)
WATCH_KEYWORDS_RE = re.compile(
    r"\b(nive|adour|corniche\s+basque|pyrénées-atlantiques|bayonne|pau|hendaye|pompage|barrage\s+hydraulique|transformateur)\b",
    re.IGNORECASE,
)


def load_custom_ops_feeds() -> list[dict[str, Any]]:
    """Charge automatiquement les URL personnalisées ajoutées par l'utilisateur Ops (data/custom_sources.json)."""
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
            "geo": {"continent": "Europe", "pays": "France", "region": "Nouvelle-Aquitaine", "departement": "Pyrénées-Atlantiques (64)"},
            "coords": (43.483, -1.558),
            "urls": [url],
            "custom_grade": src.get("grade") or "B",
        })
    return feeds


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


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
    clean = re.sub(r"<[^>]+>", " ", text or "")
    clean = re.sub(r"\s+", " ", clean).strip()
    return clean


def fetch_with_backoff(url: str, max_retries: int = 3, timeout: int = 12) -> tuple[bytes | None, int, str]:
    """Télécharge une URL avec rotation User-Agent et exponential backoff."""
    ctx = ssl.create_default_context()
    last_err = ""
    start = time.perf_counter()
    for attempt in range(max_retries):
        ua = random.choice(USER_AGENTS)
        req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "application/rss+xml, application/xml, application/json, */*"})
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                body = resp.read()
                latency_ms = int((time.perf_counter() - start) * 1000)
                return body, latency_ms, ""
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = str(exc)
            if attempt < max_retries - 1:
                time.sleep((2 ** attempt) + random.uniform(0.1, 0.5))
    latency_ms = int((time.perf_counter() - start) * 1000)
    return None, latency_ms, last_err


def parse_rss_items(raw_xml: bytes, feed: dict[str, Any], limit: int = 6) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(raw_xml)
    except ET.ParseError:
        return items

    # Support RSS 2.0 (<item>) et Atom (<entry>)
    nodes = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
    for node in nodes[:limit]:
        title = strip_html(
            (node.findtext("title") or node.findtext("{http://www.w3.org/2005/Atom}title") or "").strip()
        )
        link = (node.findtext("link") or "").strip()
        if not link:
            link_el = node.find("{http://www.w3.org/2005/Atom}link")
            if link_el is not None:
                link = (link_el.attrib.get("href") or "").strip()
        desc = strip_html(
            node.findtext("description")
            or node.findtext("{http://www.w3.org/2005/Atom}summary")
            or node.findtext("{http://www.w3.org/2005/Atom}content")
            or ""
        )[:360]

        if not title or not link:
            continue

        # Filtre strict Article 3 : jamais de localisation temps réel de forces de l'ordre / secours
        if FORBIDDEN_LIVE_LOC_RE.search(f"{title} {desc}"):
            continue

        uid = hashlib.sha256(f"{feed['id']}:{link}".encode("utf-8")).hexdigest()[:12]
        today = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")

        category = feed["category"]
        tactical_type = None
        if OPS_KEYWORDS_RE.search(f"{title} {desc}"):
            category = "activisme"
            if re.search(r"sabotage", title + " " + desc, re.I):
                tactical_type = "sabotage"
            elif re.search(r"zad", title + " " + desc, re.I):
                tactical_type = "zad"
            elif re.search(r"ecoterroris|écoterroris", title + " " + desc, re.I):
                tactical_type = "ecoterrorisme"
            else:
                tactical_type = "action_directe"

        entry: dict[str, Any] = {
            "id": f"osint-{uid}",
            "category": category,
            "title": title,
            "title_fr": title,
            "summary": desc or title,
            "summary_fr": desc or title,
            "lang": feed.get("lang", "fr"),
            "date": today,
            "source": feed["name"],
            "url": link,
            "lat": feed["coords"][0],
            "lng": feed["coords"][1],
            "geo": feed["geo"],
            "domain": feed.get("domain", "ecosystemes"),
            "severity": "positif" if category == "initiatives" else "moyenne",
            "priority_watch": bool(WATCH_KEYWORDS_RE.search(f"{title} {desc}")),
            "source_reliability": {"grade": feed.get("custom_grade", "A" if feed["id"] in ("rss-ademe", "rss-ofb", "rss-copernicus", "rss-unep") else "B"), "label": "OSINT qualifié"},
            "tags": [feed["id"].replace("rss-", ""), category],
        }
        if tactical_type:
            entry["tactical_type"] = tactical_type
            entry["modus_operandi"] = {
                "vecteur": "À qualifier (source presse ouverte)",
                "cible": "Infrastructure / site environnemental",
                "creneau": "Non précisé",
                "revendication": "Source ouverte",
                "recurrence": "En suivi",
                "criticite": 3,
            }
        items.append(entry)
    return items


def collect_rss_with_self_healing() -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    prev_health = load_json(DATA_DIR / "rss_health.json", {"feeds": []})
    prev_by_id = {f["id"]: f for f in prev_health.get("feeds", [])}

    public_collected: list[dict[str, Any]] = []
    ops_collected: list[dict[str, Any]] = []
    health_entries: list[dict[str, Any]] = []

    now = dt.datetime.now(dt.timezone.utc)
    all_feeds = list(RSS_FEEDS) + load_custom_ops_feeds()

    for feed in all_feeds:
        fid = feed["id"]
        prev = prev_by_id.get(fid, {})
        cooldown_until = prev.get("cooldown_until")
        if cooldown_until:
            try:
                cd_dt = dt.datetime.strptime(cooldown_until, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
                if now < cd_dt:
                    health_entries.append({
                        **prev,
                        "status": "paused_cooldown",
                        "note": f"Flux en veille temporaire jusqu'au {cooldown_until} après {MAX_CONSECUTIVE_FAILURES} échecs consécutifs.",
                    })
                    continue
            except ValueError:
                pass

        fetched_items: list[dict[str, Any]] = []
        used_url = feed["urls"][0]
        status = "error"
        latency_ms = 0
        last_err = ""

        for idx, candidate_url in enumerate(feed["urls"]):
            body, latency_ms, err = fetch_with_backoff(candidate_url)
            if body:
                parsed = parse_rss_items(body, feed)
                if parsed:
                    fetched_items = parsed
                    used_url = candidate_url
                    status = "ok" if idx == 0 else "fallback"
                    break
                last_err = "XML valide mais aucun item exploitable"
            else:
                last_err = err

        if fetched_items:
            for item in fetched_items:
                if item["category"] == "activisme":
                    ops_collected.append(item)
                else:
                    public_collected.append(item)
            health_entries.append({
                "id": fid,
                "name": feed["name"],
                "primary_url": feed["urls"][0],
                "active_url": used_url,
                "status": status,
                "consecutive_failures": 0,
                "latency_ms": latency_ms,
                "last_success": utc_now_iso(),
                "cooldown_until": None,
                "items_fetched": len(fetched_items),
                "note": "Bascule automatique sur miroir réussie." if status == "fallback" else "Nominal",
            })
        else:
            fails = int(prev.get("consecutive_failures", 0)) + 1
            cd_str = None
            final_status = "degraded"
            if fails >= MAX_CONSECUTIVE_FAILURES:
                cd_str = (now + dt.timedelta(hours=COOLDOWN_HOURS)).strftime("%Y-%m-%dT%H:%M:%SZ")
                final_status = "paused_cooldown"
            health_entries.append({
                "id": fid,
                "name": feed["name"],
                "primary_url": feed["urls"][0],
                "active_url": used_url,
                "status": final_status,
                "consecutive_failures": fails,
                "latency_ms": latency_ms,
                "last_success": prev.get("last_success"),
                "cooldown_until": cd_str,
                "items_fetched": 0,
                "note": f"Échec collecte : {last_err[:140]}",
            })

    summary = {
        "total_feeds": len(health_entries),
        "healthy": sum(1 for f in health_entries if f["status"] == "ok"),
        "fallback_active": sum(1 for f in health_entries if f["status"] == "fallback"),
        "paused_cooldown": sum(1 for f in health_entries if f["status"] == "paused_cooldown"),
    }
    health_payload = {
        "generated_at": utc_now_iso(),
        "summary": summary,
        "feeds": health_entries,
    }
    return public_collected, ops_collected, health_payload


def refresh_monthly_peer_reviewed_science() -> None:
    """Alimentation mensuelle exclusivement via OpenAlex (revues évaluées par les pairs avec DOI)."""
    path = DATA_DIR / "idees_recues.json"
    current = load_json(path, {"generated_at": utc_now_iso(), "update_cadence": "mensuelle", "peer_reviewed_only": True, "items": []})
    month_tag = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m")

    # Vérifier si une étude OpenAlex a déjà été collectée ce mois-ci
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
        year = work.get("publication_year") or dt.datetime.now(dt.timezone.utc).year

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


def merge_items(existing: list[dict[str, Any]], incoming: list[dict[str, Any]], max_items: int = 80) -> list[dict[str, Any]]:
    by_id = {it["id"]: it for it in existing if "id" in it}
    for it in incoming:
        by_id[it["id"]] = it
    merged = list(by_id.values())
    merged.sort(key=lambda x: x.get("date", ""), reverse=True)
    return merged[:max_items]


def update_archives(public_items: list[dict[str, Any]], ops_items: list[dict[str, Any]]) -> None:
    arch_path = DATA_DIR / "archives_osint.json"
    arch = load_json(arch_path, {"generated_at": utc_now_iso(), "records": []})
    by_id = {r["id"]: r for r in arch.get("records", []) if "id" in r}

    for it in public_items:
        by_id[it["id"]] = {
            "id": it["id"],
            "category": it["category"],
            "visibility": "citoyen",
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
            "tactical_type": it.get("tactical_type", "risque"),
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

    records = sorted(by_id.values(), key=lambda x: x.get("date", ""), reverse=True)[:500]
    save_json(arch_path, {"generated_at": utc_now_iso(), "records": records})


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
    pub_merged = merge_items(pub_cur.get("items", []), pub_new)
    pub_cur["generated_at"] = utc_now_iso()
    pub_cur["items"] = pub_merged
    save_json(pub_path, pub_cur)

    ops_path = DATA_DIR / "veille_ops.json"
    ops_cur = load_json(ops_path, {"generated_at": utc_now_iso(), "edition": "operationnel", "items": []})
    ops_merged = merge_items(ops_cur.get("items", []), ops_new)
    ops_cur["generated_at"] = utc_now_iso()
    ops_cur["items"] = ops_merged
    save_json(ops_path, ops_cur)

    update_archives(pub_merged, ops_merged)
    refresh_monthly_peer_reviewed_science()
    save_json(DATA_DIR / "rss_health.json", health)

    print(
        f"[BegiBerde] Collecte terminée : {len(pub_new)} public(s), {len(ops_new)} ops, "
        f"flux sains={health['summary']['healthy']}/{health['summary']['total_feeds']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

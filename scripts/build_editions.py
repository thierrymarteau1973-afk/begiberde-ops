#!/usr/bin/env python3
"""
BegiBerde — Générateur des deux déploiements GitHub Pages distincts :
  - dist/citoyen/       (Édition publique : SANS data/veille_ops.json, SANS data/rss_health.json, indexation autorisée)
  - dist/operationnel/  (Édition Forces de l'ordre & Modérateur : AVEC data/veille_ops.json, noindex/nofollow, robots.txt bloquant)
"""

from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

COMMON_FILES = [
    "index.html",
    "styles.css",
    "config.js",
    "safety_guard.js",
    "auth.js",
    "ops_tools.js",
    "dossiers.js",
    "newsletter.js",
    "search.js",
    "idees_recues.js",
    "app.js",
    "manifest.json",
    "sw.js",
]

CITOYEN_DATA = [
    "veille_data.json",
    "idees_recues.json",
]

OPS_DATA = [
    "veille_data.json",
    "veille_ops.json",
    "archives_osint.json",
    "idees_recues.json",
    "rss_health.json",
]


def build_edition(edition: str) -> Path:
    out = DIST / edition
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "data").mkdir(exist_ok=True)
    shutil.copytree(ROOT / "assets", out / "assets")

    for fname in COMMON_FILES:
        src = ROOT / fname
        dst = out / fname
        content = src.read_text(encoding="utf-8")
        if fname == "config.js":
            content = content.replace('edition: "operationnel"', f'edition: "{edition}"')
        if fname == "index.html" and edition == "citoyen":
            content = content.replace('content="noindex, nofollow"', 'content="index, follow"')
        dst.write_text(content, encoding="utf-8")

    # robots.txt différencié
    if edition == "citoyen":
        (out / "robots.txt").write_text("User-agent: *\nAllow: /\n", encoding="utf-8")
        # Archives expurgées de toute entrée opérationnelle
        import json
        arch = json.loads((ROOT / "data" / "archives_osint.json").read_text(encoding="utf-8"))
        arch["records"] = [
            r for r in arch.get("records", [])
            if r.get("visibility") != "operationnel" and r.get("category") != "activisme"
        ]
        (out / "data" / "archives_osint.json").write_text(
            json.dumps(arch, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        for df in CITOYEN_DATA:
            shutil.copy2(ROOT / "data" / df, out / "data" / df)
    else:
        (out / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
        for df in OPS_DATA:
            shutil.copy2(ROOT / "data" / df, out / "data" / df)

    return out


def main() -> int:
    c_dir = build_edition("citoyen")
    o_dir = build_edition("operationnel")
    print(f"[BegiBerde] Édition Citoyen prête      : {c_dir}")
    print(f"[BegiBerde] Édition Opérationnelle prête : {o_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

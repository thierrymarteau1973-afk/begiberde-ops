#!/usr/bin/env python3
"""
BegiBerde — Générateur des deux déploiements GitHub Pages distincts :
  - dist/citoyen/       (Édition publique : SANS data/veille_ops.json, SANS data/rss_health.json, SANS paquets Ops)
  - dist/operationnel/  (Édition Forces de l'ordre & Modérateur : AVEC data/veille_ops.json, noindex/nofollow,
                         robots.txt bloquant, et paquets téléchargeables Windows (.zip) & Linux (.tar.gz))
"""

from __future__ import annotations

import io
import json
import shutil
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

COMMON_FILES = [
    "index.html",
    "styles.css",
    "config.js",
    "safety_guard.js",
    "ollama_writer.js",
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


def build_windows_package(edition_dir: Path, edition: str) -> None:
    """Génère le paquet autonome Windows (.zip) strictement cloisonné pour l'édition donnée."""
    dl_dir = edition_dir / "downloads"
    dl_dir.mkdir(exist_ok=True)
    is_ops = edition == "operationnel"
    folder_name = "BegiBerde-Ops" if is_ops else "BegiBerde-Citoyen"
    zip_name = "BegiBerde-Ops-Windows.zip" if is_ops else "BegiBerde-Citoyen-Windows.zip"
    label = "Édition Opérationnelle" if is_ops else "Édition Citoyen"

    win_bat = (
        "@echo off\r\n"
        f"title BegiBerde {label} (Windows)\r\n"
        "cd /d \"%~dp0\"\r\n"
        f"echo [BegiBerde] Demarrage du serveur local ({label}) sur http://127.0.0.1:8787 ...\r\n"
        "start \"\" /B python -m http.server 8787 --bind 127.0.0.1\r\n"
        "timeout /t 2 /nobreak >nul\r\n"
        "start \"\" \"http://127.0.0.1:8787/index.html\"\r\n"
    )
    win_readme = (
        f"BegiBerde — {label} (Version Windows)\n"
        "====================================================\n\n"
        "1. Décompressez cette archive dans un dossier sur votre ordinateur.\n"
        "2. Double-cliquez sur Lancer_BegiBerde_Windows.bat pour ouvrir l'application en local.\n"
        "3. (Optionnel) Pour la rédaction automatique des rapports et newsletters via IA locale :\n"
        "   - Installez Ollama (https://ollama.com) + modèle Llama 3 (ollama pull llama3, 4,7 Go ; ~5,5 à 6 Go au total).\n"
        "   - Lancez scripts/configurer_ollama.ps1 une fois pour autoriser le navigateur.\n"
        "   (Ollama Llama 3 est une intelligence artificielle qui fonctionne en local sur votre ordinateur et qui n'alimente aucun serveur.)\n"
        "4. Sans Ollama, toute la veille OSINT, la cartographie et les archives fonctionnent intégralement.\n"
    )

    app_files: list[tuple[Path, str]] = []
    for p in sorted(edition_dir.rglob("*")):
        if p.is_file() and "downloads" not in p.parts:
            rel = p.relative_to(edition_dir).as_posix()
            app_files.append((p, rel))

    win_zip = dl_dir / zip_name
    with zipfile.ZipFile(win_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for src, rel in app_files:
            zf.write(src, f"{folder_name}/{rel}")
        scripts_to_include = ("installer_bureau.ps1", "configurer_ollama.ps1")
        if is_ops:
            scripts_to_include = ("collect_osint.py", "installer_bureau.ps1", "configurer_ollama.ps1", "planifier_veille_quotidienne.ps1")
        for sc in scripts_to_include:
            sp = ROOT / "scripts" / sc
            if sp.is_file():
                zf.write(sp, f"{folder_name}/scripts/{sc}")
        zf.writestr(f"{folder_name}/Lancer_BegiBerde_Windows.bat", win_bat)
        zf.writestr(f"{folder_name}/LISEZMOI_WINDOWS.txt", win_readme)


def build_edition(edition: str) -> Path:
    out = DIST / edition
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "data").mkdir(exist_ok=True)
    shutil.copytree(ROOT / "assets", out / "assets")

    # Copier les contours administratifs GeoJSON locaux (départements, régions, pays) dans les deux éditions
    geo_src = ROOT / "data" / "geo"
    if geo_src.is_dir():
        shutil.copytree(geo_src, out / "data" / "geo")

    for fname in COMMON_FILES:
        src = ROOT / fname
        dst = out / fname
        content = src.read_text(encoding="utf-8")
        if fname == "config.js":
            content = content.replace('edition: "operationnel"', f'edition: "{edition}"')
        if fname == "index.html" and edition == "citoyen":
            content = content.replace('content="noindex, nofollow"', 'content="index, follow"')
        dst.write_text(content, encoding="utf-8")

    # robots.txt différencié et séparation stricte des données
    if edition == "citoyen":
        (out / "robots.txt").write_text("User-agent: *\nAllow: /\n", encoding="utf-8")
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
        build_windows_package(out, "citoyen")
    else:
        (out / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
        for df in OPS_DATA:
            shutil.copy2(ROOT / "data" / df, out / "data" / df)
        build_windows_package(out, "operationnel")

    return out


def main() -> int:
    c_dir = build_edition("citoyen")
    o_dir = build_edition("operationnel")
    print(f"[BegiBerde] Édition Citoyen prête        : {c_dir}")
    print(f"[BegiBerde] Édition Opérationnelle prête : {o_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

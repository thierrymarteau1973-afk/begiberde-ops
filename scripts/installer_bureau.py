#!/usr/bin/env python3
"""
BegiBerde — Installateur automatique de raccourci Bureau Windows
Crée le raccourci `BegiBerde.lnk` sur le Bureau Windows avec l'icône personnalisée
`assets/icon.ico`, ouvrant l'application en mode fenêtre dédiée via Google Chrome
(`chrome.exe --app=...`) avec le paramètre propriétaire `?owner_desktop=1`
(session modérateur complète pour thierry.marteau.1973@gmail.com).
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
ICON_PATH = ROOT_DIR / "assets" / "icon.ico"

CHROME_CANDIDATES = [
    Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Google" / "Chrome" / "Application" / "chrome.exe",
    Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Google" / "Chrome" / "Application" / "chrome.exe",
    Path(os.environ.get("LOCALAPPDATA", "")) / "Google" / "Chrome" / "Application" / "chrome.exe",
    Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
]


def find_chrome() -> Path:
    for candidate in CHROME_CANDIDATES:
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(
        "Google Chrome (chrome.exe) est introuvable. Installez Google Chrome ou précisez --browser."
    )


def get_desktop_dir() -> Path:
    cmd = [
        "powershell",
        "-NoProfile",
        "-Command",
        "[Environment]::GetFolderPath('Desktop')",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    out = res.stdout.strip()
    if out and Path(out).is_dir():
        return Path(out)
    return Path.home() / "Desktop"


def create_windows_shortcut(target_url: str, browser_exe: Path, shortcut_name: str = "BegiBerde") -> Path:
    desktop = get_desktop_dir()
    lnk_path = desktop / f"{shortcut_name}.lnk"
    icon_file = ICON_PATH if ICON_PATH.is_file() else browser_exe

    sep = "&" if "?" in target_url else "?"
    final_url = target_url if "owner_desktop=" in target_url else f"{target_url}{sep}owner_desktop=1"
    arguments = f'--app="{final_url}" --window-size=1440,900'

    # Échapper les apostrophes pour PowerShell
    def ps_escape(val: str) -> str:
        return val.replace("'", "''")

    ps_script = f"""
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut('{ps_escape(str(lnk_path))}')
$Shortcut.TargetPath = '{ps_escape(str(browser_exe))}'
$Shortcut.Arguments = '{ps_escape(arguments)}'
$Shortcut.WorkingDirectory = '{ps_escape(str(ROOT_DIR))}'
$Shortcut.IconLocation = '{ps_escape(str(icon_file))},0'
$Shortcut.Description = 'BegiBerde — Plateforme PWA de veille écologique et anticipative (OSINT)'
$Shortcut.Save()
"""
    subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script], check=True)
    return lnk_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Créer le raccourci Bureau Windows pour BegiBerde.")
    parser.add_argument(
        "--url",
        default="https://thierrymarteau1973-afk.github.io/begiberde-ops/",
        help="URL de l'application BegiBerde (GitHub Pages Opérationnel ou http://127.0.0.1:8080/index.html)",
    )
    parser.add_argument(
        "--local",
        action="store_true",
        help="Pointer le raccourci vers le fichier local index.html du dossier courant.",
    )
    parser.add_argument("--browser", help="Chemin explicite vers chrome.exe")
    args = parser.parse_args()

    if sys.platform != "win32":
        print("Ce script d'installation bureau est conçu pour Windows.", file=sys.stderr)
        return 1

    browser = Path(args.browser) if args.browser else find_chrome()
    if args.local:
        target_url = (ROOT_DIR / "index.html").as_uri()
    else:
        target_url = args.url

    lnk = create_windows_shortcut(target_url, browser)
    print(f"[BegiBerde] Raccourci créé sur le Bureau : {lnk}")
    print(f"[BegiBerde] Navigateur : {browser}")
    print(f"[BegiBerde] Icône      : {ICON_PATH}")
    print(f"[BegiBerde] Cible      : {target_url}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

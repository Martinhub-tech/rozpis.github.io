"""Sestaví jednosouborovou aplikaci Rozpis.html ze složky src/.

Vloží style.css a všechny <script src="…"> přímo do HTML, takže výsledný soubor
stačí zkopírovat na libovolný počítač a otevřít dvojklikem (bez internetu).

Použití:  python build.py
"""
import datetime
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "Rozpis.html"


def inline_script(match):
    src = match.group(1)
    code = (SRC / src).read_text(encoding="utf-8")
    if "<!--" in code:
        raise SystemExit(f"{src}: obsahuje '<!--', vložení do <script> by mohlo rozbít HTML")
    code = code.replace("</script", "<\\/script")
    return f"<script>/* {src} */\n{code}\n</script>"


def inline_style(match):
    css = (SRC / match.group(1)).read_text(encoding="utf-8")
    return f"<style>\n{css}\n</style>"


def main():
    html = (SRC / "index.html").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', inline_style, html)
    html = re.sub(r'<script src="([^"]+)"></script>', inline_script, html)
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    html = html.replace("<head>", f"<head>\n<!-- Rozpis služeb – sestaveno {stamp} z adresáře src/ (needitovat, upravujte src/ a spusťte build.py).\n     Dlouhý blok na konci souboru je knihovna ExcelJS pro práci se soubory .xlsx. -->", 1)
    OUT.write_text(html, encoding="utf-8")
    print(f"Hotovo: {OUT} ({OUT.stat().st_size // 1024} kB)")


if __name__ == "__main__":
    main()

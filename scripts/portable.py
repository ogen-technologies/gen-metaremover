"""Regroupe le HTML, le CSS déjà compilé et les ressources locales."""
from base64 import b64encode
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent


def asset(name, mime):
    payload = b64encode((ROOT / 'assets' / name).read_bytes()).decode('ascii')
    return f'data:{mime};base64,{payload}'


def digest(text):
    return "'sha256-" + b64encode(sha256(text.encode()).digest()).decode('ascii') + "'"


def build():
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    css = (ROOT / 'app.css').read_text(encoding='utf-8')
    css = re.sub(r'assets/([\w-]+\.woff2)', lambda match: asset(match.group(1), 'font/woff2'), css)
    for name in ['logo.svg', 'fichiers.svg']:
        html = html.replace('assets/' + name, asset(name, 'image/svg+xml'))
    sources = re.findall(r'<script defer src="([^"]+)"></script>', html)
    js = '\n'.join((ROOT / path).read_text(encoding='utf-8') for path in sources)
    assert '</script' not in js.lower()
    html = re.sub(r'\n  <script defer src="[^"]+"></script>', '', html)
    html = html.replace("script-src 'self'", 'script-src ' + digest(js))
    html = html.replace("style-src 'self'", 'style-src ' + digest(css))
    html = html.replace('<link rel="stylesheet" href="app.css">', '<style>' + css + '</style>')
    notices = [
        ('gen-metaclean', 'LICENSE'),
        ('DM Sans', 'assets/OFL.txt'),
        ('Manrope', 'assets/OFL-manrope.txt'),
        ('Lucide / Feather', 'assets/ISC-lucide.txt'),
    ]
    licenses = '\n'.join(name + '\n' + (ROOT / path).read_text(encoding='utf-8')
                         for name, path in notices)
    if '-->' in licenses:
        raise ValueError('Les licences doivent tenir dans un commentaire HTML.')
    return html.replace('</body>', '<!--\n' + licenses + '-->\n<script>' + js + '</script>\n</body>')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Vérifier la version autonome sans la modifier')
    target = ROOT / 'gen-metaclean.html'
    expected = build()
    if parser.parse_args().check:
        if not target.is_file() or target.read_text(encoding='utf-8') != expected:
            raise SystemExit('Régénérer gen-metaclean.html avec npm run build')
    else:
        target.write_text(expected, encoding='utf-8')
    print(f'{target.name} ({target.stat().st_size:,} octets)')

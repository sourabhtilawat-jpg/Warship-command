#!/usr/bin/env python3
"""Regenerates every app icon (Android mipmaps, Electron icon, web icons) from one SVG design. Needs rsvg-convert + ImageMagick."""
import subprocess, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = "DejaVu Sans, Open Sans, sans-serif"

SHIPS = '''
  <!-- carrier (left, far) -->
  <g opacity=".85" transform="translate(-14 -16)">
    <path d="M62 292 L212 292 L204 306 L72 306Z" fill="#6f8796"/><rect x="74" y="284" width="130" height="8" fill="#8fa5b3"/>
    <rect x="150" y="268" width="14" height="16" fill="#8fa5b3"/><rect x="154" y="258" width="3" height="10" fill="#8fa5b3"/>
  </g>
  <!-- submarine (right, far) -->
  <g opacity=".92" transform="translate(6 -14)">
    <path d="M330 306 Q326 292 346 291 L424 291 Q448 292 444 306Z" fill="#46606f"/>
    <rect x="372" y="276" width="26" height="16" rx="4" fill="#5b7787"/><rect x="392" y="266" width="3" height="12" fill="#5b7787"/>
  </g>
  <!-- main destroyer -->
  <g transform="translate(34 44) scale(.87)">
  <path d="M104 318 L392 318 L424 292 L398 292 L396 300 L130 300 L128 292 L96 292Z" fill="#0b1823" opacity=".0"/>
  <path d="M92 296 L420 296 L396 336 L124 336 Q104 330 92 296Z" fill="url(#hull)"/>
  <path d="M110 322 L404 322 L396 336 L124 336Z" fill="#7a2e22"/>
  <rect x="150" y="288" width="52" height="8" fill="#9fb2be"/>
  <path d="M214 296 L226 262 L296 262 L312 296Z" fill="#c9d5dd"/><rect x="232" y="270" width="52" height="9" fill="#13303f"/>
  <rect x="246" y="236" width="24" height="26" fill="#b7c6cf"/><rect x="256" y="206" width="5" height="32" fill="#d6e2ea"/><rect x="244" y="218" width="30" height="4" fill="#d6e2ea"/>
  <rect x="300" y="276" width="18" height="20" fill="#a9bac5"/>
  <!-- guns -->
  <rect x="134" y="278" width="34" height="12" rx="4" fill="#d1dce3"/><rect x="164" y="282" width="42" height="4" fill="#d1dce3"/>
  <rect x="332" y="280" width="30" height="10" rx="4" fill="#d1dce3"/><rect x="356" y="283" width="38" height="3.5" fill="#d1dce3"/>
  <path d="M96 296 L420 296" stroke="#e8f0f5" stroke-width="2" opacity=".5"/>
  </g>
'''

def art(with_bg, with_text, scale=1.0):
    bg = '''<rect width="512" height="512" fill="url(#sky)"/>
  <circle cx="256" cy="300" r="180" fill="url(#sun)"/>
  <rect y="300" width="512" height="212" fill="url(#sea)"/>
  <circle cx="256" cy="256" r="236" fill="none" stroke="#2fd47a" stroke-width="5" opacity=".55"/>
  <circle cx="256" cy="256" r="196" fill="none" stroke="#2fd47a" stroke-width="2" opacity=".3"/>''' if with_bg else ''
    waves = ''.join(f'<path d="M{40+i*13} {346+i*9} q30 -8 60 0 t60 0 t60 0 t60 0 t60 0 t60 0" fill="none" stroke="#7fd0e8" stroke-width="2" opacity="{0.35-i*0.05:.2f}"/>' for i in range(4))
    text = f'''<text x="256" y="408" text-anchor="middle" font-family="{FONT}" font-weight="900" font-size="58" letter-spacing="5" fill="#f2f7fa" stroke="#06121c" stroke-width="2" paint-order="stroke">WARSHIP</text>
  <text x="256" y="452" text-anchor="middle" font-family="{FONT}" font-weight="700" font-size="34" letter-spacing="14" fill="#2fd47a" stroke="#06121c" stroke-width="1.5" paint-order="stroke">COMMAND</text>''' if with_text else ''
    ty = 0 if with_text else 38
    inner = f'<g transform="translate(256 256) scale({scale}) translate(-256 -256)">{waves}<g transform="translate(0 {ty})">{SHIPS}</g>{text}</g>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04101b"/><stop offset=".6" stop-color="#14405b"/><stop offset="1" stop-color="#e58a3c"/></linearGradient>
  <radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd27a" stop-opacity=".95"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient>
  <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d4a68"/><stop offset="1" stop-color="#03121d"/></linearGradient>
  <linearGradient id="hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d3dee5"/><stop offset="1" stop-color="#7f95a3"/></linearGradient></defs>
  {bg}{inner}</svg>'''

def render(svg, out, size):
    tmp = '/tmp/_icon.svg'; open(tmp, 'w').write(svg)
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), tmp, '-o', out], check=True)

def circle(src, out, size):
    subprocess.run(['convert', src, '-resize', f'{size}x{size}', '(', '-size', f'{size}x{size}', 'xc:none', '-fill', 'white', '-draw', f'circle {size/2},{size/2} {size/2},0', ')', '-compose', 'DstIn', '-composite', out], check=True)

full = art(True, True)
res = os.path.join(ROOT, 'mobile/android/app/src/main/res')
for d, s in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    render(full, f'{res}/mipmap-{d}/ic_launcher.png', s); circle(f'{res}/mipmap-{d}/ic_launcher.png', f'{res}/mipmap-{d}/ic_launcher_round.png', s)
for d, s in {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}.items():
    render(art(False, True, 0.62), f'{res}/mipmap-{d}/ic_launcher_foreground.png', s)   # adaptive: art kept inside the 66% safe zone
open(f'{res}/values/ic_launcher_background.xml', 'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#06121C</color>\n</resources>\n')
render(full, os.path.join(ROOT, 'desktop/build/icon.png'), 512)
pub = os.path.join(ROOT, 'client/public')
render(full, f'{pub}/icon-512.png', 512); render(full, f'{pub}/icon-192.png', 192)
open(f'{pub}/icon.svg', 'w').write(art(True, False))   # text-free vector for favicons (fonts vary between viewers)
render(full, '/tmp/icon_preview.png', 512)
print('icons written')

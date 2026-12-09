"""Atout icon, direction B (Ciel): the A card in front of a fan of coral, gold and mint backs."""
# Usage: python3 make-icons.py ../images   (needs rsvg-convert, Pillow and fontTools)
import os, sys, subprocess, io
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'icon-helpers.py')).read().split('variants = {}')[0]
exec(src)
out = sys.argv[1]

def face_plain():
    """The A card: a big A and an A in two corners, no suit sign."""
    x, y = -W / 2, -H / 2
    big = glyphs('A', 330, 0, 14)
    idx = glyphs('A', 78, x + 54, y + 72)
    return (f'<rect x="{x}" y="{y}" width="{W}" height="{H}" rx="{R}" fill="{IVORY}" stroke="{EDGE}" stroke-width="5"/>'
            f'<path d="{big}" fill="{INK}"/><path d="{idx}" fill="{INK}"/>'
            f'<g transform="rotate(180)"><path d="{idx}" fill="{INK}"/></g>')

BACKS = [(-24, -150, (CORAL, '#C8452C')), (24, 150, (MINT, '#23A472')), (-11, -70, (GOLD, '#C98314'))]
def cards(fill=None):
    """The fan, centred on (512, 540). With fill, every shape in one colour (monochrome icon)."""
    parts = []
    for k, (a, dx, (c, lip)) in enumerate(BACKS):
        body = back_card(c, lip, k) if not fill else f'<rect x="{-W/2}" y="{-H/2}" width="{W}" height="{H}" rx="{R}" fill="{fill}" stroke="#000" stroke-opacity="0" />'
        filt = '' if fill else ' filter="url(#sh)"'
        parts.append(f'<g transform="translate({512 + dx} 560) rotate({a})"{filt}>{body}</g>')
    if fill:
        # Monochrome: the front card cut out of the fan, with its A.
        parts.append(f'<g transform="translate(512 540)"><rect x="{-W/2 - 14}" y="{-H/2 - 14}" width="{W + 28}" height="{H + 28}" rx="{R + 12}" fill="#000"/>'
                     f'<rect x="{-W/2}" y="{-H/2}" width="{W}" height="{H}" rx="{R}" fill="{fill}"/><path d="{glyphs("A", 330, 0, 14)}" fill="#000"/></g>')
    else:
        parts.append(f'<g transform="translate(512 540)" filter="url(#sh)">{face_plain()}</g>')
    return ''.join(parts)

BG = ('<linearGradient id="g" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#5AD3F5"/><stop offset="1" stop-color="#2463E0"/></linearGradient>'
      '<radialGradient id="hl" cx=".3" cy=".15" r=".75"><stop offset="0" stop-color="#E6FBFF" stop-opacity=".45"/><stop offset="1" stop-color="#E6FBFF" stop-opacity="0"/></radialGradient>')
BG_RECTS = '<rect width="1024" height="1024" fill="url(#g)"/><rect width="1024" height="1024" fill="url(#hl)"/>'
SH = SHADOW('#0B2A6B', .45)

def render(svg_text, size):
    p = subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size)], input=svg_text.encode(), capture_output=True, check=True)
    return Image.open(io.BytesIO(p.stdout))

def wrap(body, defs, scale=1.0):
    """The fan scaled around the centre (Android's safe zone, the splash)."""
    g = f'<g transform="translate(512 512) scale({scale}) translate(-512 -512)">{body}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs>{defs}</defs>{g}</svg>'

full = svg(BG_RECTS, cards(), BG + SH)
open(f'{out}/icon-final.svg', 'w').write(full)
# iOS and the App Store refuse an alpha channel: flatten to RGB.
render(full, 1024).convert('RGB').save(f'{out}/icon.png', optimize=True)
render(full, 48).convert('RGB').save(f'{out}/favicon.png', optimize=True)
# Android adaptive: background alone, the fan within the central safe zone (~61%).
render(svg(BG_RECTS, '', BG), 512).convert('RGB').save(f'{out}/android-icon-background.png', optimize=True)
render(wrap(cards(), SH, 0.62), 512).save(f'{out}/android-icon-foreground.png', optimize=True)
mono = render(wrap(cards('#FFFFFF'), '', 0.62), 432)
# Keep white where shapes are white; the black cut lines become transparent.
r, g_, b, a = mono.split()
mono = Image.merge('RGBA', (Image.new('L', mono.size, 255),) * 3 + (Image.composite(r, Image.new('L', mono.size, 0), a),))
mono.save(f'{out}/android-icon-monochrome.png', optimize=True)
# Splash: the fan on the cream screen.
render(wrap(cards(), SHADOW('#0B2A6B', .25), 0.86), 512).save(f'{out}/splash-icon.png', optimize=True)
print('ok')

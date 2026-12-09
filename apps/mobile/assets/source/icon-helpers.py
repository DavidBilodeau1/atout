"""Atout icon: Fraunces Black 'A' on an ivory card, fanned over coloured card backs."""
import math, os, subprocess, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

FONT = os.path.join(os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else HERE, '../../../../node_modules/@expo-google-fonts/fraunces/900Black/Fraunces_900Black.ttf')
font = TTFont(FONT); gs = font.getGlyphSet(); cmap = font.getBestCmap(); upm = font['head'].unitsPerEm

def glyphs(s, size, cx, cy):
    """Path of text s, its bounding box centred on (cx, cy)."""
    names = [cmap[ord(c)] for c in s]; k = size / upm
    def draw(pen, dx, dy):
        x = 0
        for n in names:
            gs[n].draw(TransformPen(pen, (k, 0, 0, -k, dx + x * k, dy)))
            x += font['hmtx'][n][0]
    b = BoundsPen(gs); draw(b, 0, 0); x0, y0, x1, y1 = b.bounds
    p = SVGPathPen(gs); draw(p, cx - (x0 + x1) / 2, cy - (y0 + y1) / 2)
    return p.getCommands()

INK = '#0C252E'; IVORY = '#F7F0E1'; EDGE = '#E4D8BF'
CORAL, GOLD, SKY, MINT = '#F96C4D', '#FEBF32', '#3FBCEB', '#4FD69A'
W, H, R = 360, 510, 46

def quad(cx, cy, r, gap):
    cols = [CORAL, GOLD, MINT, SKY]; out = []
    for k, c in enumerate(cols):
        a0 = math.radians(-180 + k * 90); a1 = a0 + math.pi / 2
        p0 = (cx + r * math.cos(a0), cy + r * math.sin(a0)); p1 = (cx + r * math.cos(a1), cy + r * math.sin(a1))
        out.append(f'<path d="M{cx} {cy}L{p0[0]:.1f} {p0[1]:.1f}A{r} {r} 0 0 1 {p1[0]:.1f} {p1[1]:.1f}Z" fill="{c}" stroke="{IVORY}" stroke-width="{gap}" stroke-linejoin="round"/>')
    return ''.join(out)

def face_card():
    x, y = -W / 2, -H / 2
    big = glyphs('A', 330, 0, 18)
    idx = glyphs('A', 74, x + 52, y + 66)
    return (f'<rect x="{x}" y="{y}" width="{W}" height="{H}" rx="{R}" fill="{IVORY}" stroke="{EDGE}" stroke-width="5"/>'
            f'<path d="{big}" fill="{INK}"/>'
            f'<path d="{idx}" fill="{INK}"/>' + quad(x + 52, y + 136, 24, 4) +
            f'<g transform="rotate(180)"><path d="{idx}" fill="{INK}"/>' + quad(x + 52, y + 136, 24, 4) + '</g>')

def back_card(c, lip, uid):
    x, y = -W / 2, -H / 2; i = 26
    lines = ''.join(f'<path d="M{x + t} {y}l{-H} {H}M{x + t - H} {y}l{H} {H}" />' for t in range(0, int(W + H) + 60, 46))
    return (f'<clipPath id="c{uid}"><rect x="{x + i}" y="{y + i}" width="{W - 2 * i}" height="{H - 2 * i}" rx="{R - i + 6}"/></clipPath>'
            f'<rect x="{x}" y="{y}" width="{W}" height="{H}" rx="{R}" fill="{c}" stroke="{lip}" stroke-width="5"/>'
            f'<g clip-path="url(#c{uid})" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="7">{lines}</g>'
            f'<rect x="{x + i}" y="{y + i}" width="{W - 2 * i}" height="{H - 2 * i}" rx="{R - i + 6}" fill="none" stroke="{IVORY}" stroke-opacity=".85" stroke-width="7"/>')

SHADOW = lambda col, op: (f'<filter id="sh" x="-30%" y="-30%" width="160%" height="160%">'
                          f'<feDropShadow dx="0" dy="16" stdDeviation="20" flood-color="{col}" flood-opacity="{op}"/></filter>')

def fan(backs, pivot=(512, 1260), dist=760, angles=(-24, -8, 8)):
    """Backs fanned behind; the face card in front, upright-ish on the right."""
    out = []
    for k, (a, (c, lip)) in enumerate(zip(angles, backs)):
        r = math.radians(a); cx = pivot[0] + dist * math.sin(r); cy = pivot[1] - dist * math.cos(r)
        out.append(f'<g transform="translate({cx:.1f} {cy:.1f}) rotate({a})" filter="url(#sh)">{back_card(c, lip, k)}</g>')
    return ''.join(out)

def svg(bg, body, defs=''):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs>{defs}</defs>{bg}{body}</svg>'

variants = {}

# A · Soleil: gold to coral, coral/sky/mint backs, the A card in front.
bgA = ('<linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#FFD54A"/><stop offset=".55" stop-color="#FFA23A"/><stop offset="1" stop-color="#FF6B45"/></linearGradient>'
       '<radialGradient id="hl" cx=".3" cy=".18" r=".7"><stop offset="0" stop-color="#FFF6C8" stop-opacity=".55"/><stop offset="1" stop-color="#FFF6C8" stop-opacity="0"/></radialGradient>')
variants['A'] = svg('<rect width="1024" height="1024" fill="url(#g)"/><rect width="1024" height="1024" fill="url(#hl)"/>',
    fan([(SKY, '#1C8FC0'), (MINT, '#23A472'), (CORAL, '#C8452C')], angles=(-30, -14, 2)) +
    f'<g transform="translate(600 530) rotate(14)" filter="url(#sh)">{face_card()}</g>',
    bgA + SHADOW('#8A2E0C', .38))

# B · Ciel: sky to deep blue, coral/gold/mint backs.
bgB = ('<linearGradient id="g" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#5AD3F5"/><stop offset="1" stop-color="#2463E0"/></linearGradient>'
       '<radialGradient id="hl" cx=".3" cy=".15" r=".75"><stop offset="0" stop-color="#E6FBFF" stop-opacity=".45"/><stop offset="1" stop-color="#E6FBFF" stop-opacity="0"/></radialGradient>')
variants['B'] = svg('<rect width="1024" height="1024" fill="url(#g)"/><rect width="1024" height="1024" fill="url(#hl)"/>',
    fan([(GOLD, '#C98314'), (MINT, '#23A472'), (CORAL, '#C8452C')], angles=(-30, -14, 2)) +
    f'<g transform="translate(600 530) rotate(14)" filter="url(#sh)">{face_card()}</g>',
    bgB + SHADOW('#0B2A6B', .45))

# C · Moulinet: the four colours in quarters behind one big A card.
qbg = quad(512, 512, 760, 0).replace(f'stroke="{IVORY}" stroke-width="0"', '')
variants['C'] = svg(f'<g transform="rotate(45 512 512)">{qbg}</g>'
    '<rect width="1024" height="1024" fill="url(#hl)"/>',
    f'<g transform="translate(512 528) rotate(-8) scale(1.22)" filter="url(#sh)">{face_card()}</g>',
    '<radialGradient id="hl" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".25"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>' + SHADOW('#3A1A0A', .4))

d = sys.argv[1]
for k, s in variants.items():
    open(f'{d}/icon-{k}.svg', 'w').write(s)
    subprocess.run(['rsvg-convert', '-w', '1024', '-h', '1024', f'{d}/icon-{k}.svg', '-o', f'{d}/icon-{k}.png'], check=True)

# Contact sheet: each icon masked as on the home screen, big and at real size.
def tile(k, x, y, s):
    return (f'<clipPath id="m{k}{s}"><rect x="{x}" y="{y}" width="{s}" height="{s}" rx="{s * 0.2237}"/></clipPath>'
            f'<image href="icon-{k}.png" x="{x}" y="{y}" width="{s}" height="{s}" clip-path="url(#m{k}{s})"/>')
sheet = ['<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1500" height="700"><rect width="1500" height="700" fill="#E9E4DA"/>']
for i, k in enumerate(variants):
    x = 40 + i * 490
    sheet.append(tile(k, x, 40, 420)); sheet.append(tile(k, x + 60, 500, 120)); sheet.append(tile(k, x + 220, 530, 60))
    sheet.append(f'<text x="{x + 380}" y="600" font-family="Helvetica" font-size="48" font-weight="bold" fill="#333">{k}</text>')
sheet.append('</svg>')
open(f'{d}/sheet.svg', 'w').write(''.join(sheet))
subprocess.run(['rsvg-convert', f'{d}/sheet.svg', '-o', f'{d}/sheet.png'], check=True, cwd=d)
print('ok')

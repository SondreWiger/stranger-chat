"""Draws every RandomChat brand SVG. Usage: pip install fonttools; python3 generate.py <brand folder>
Then: node render.js <brand folder>  (needs Playwright) to export the PNGs."""
import os, sys, random, re, urllib.request
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

OUT = sys.argv[1]
FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.fonts')
C = dict(coral='#FF6B57', ink='#1E1B2E', white='#FFFFFF', sun='#FFC145', mint='#2EC4A6', sky='#4D9DFF', blush='#FFE3DD', night='#16131F', crimson='#D7263D')

_fonts = {}
def font(w):
    path = f'{FONTS}/nunito-{w}.ttf'
    if not os.path.exists(path):  # Nunito (SIL Open Font License) from Google Fonts
        os.makedirs(FONTS, exist_ok=True)
        css = urllib.request.urlopen(f'https://fonts.googleapis.com/css2?family=Nunito:wght@{w}').read().decode()
        urllib.request.urlretrieve(re.search(r'url\((https://[^)]+\.ttf)\)', css).group(1), path)
    if w not in _fonts: _fonts[w] = TTFont(f'{FONTS}/nunito-{w}.ttf')
    return _fonts[w]

def text_path(s, size, x, y, weight=900, anchor='start', track=0):
    """Outlined text: returns (svg path d, width)."""
    f = font(weight); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    sc = size / upm
    names = [cmap[ord(ch)] for ch in s]
    width = sum(gs[n].width for n in names) * sc + track * (len(s) - 1)
    if anchor == 'middle': x -= width / 2
    elif anchor == 'end': x -= width
    pen = SVGPathPen(gs); cx = x
    for n in names:
        tp = TransformPen(pen, (sc, 0, 0, -sc, cx, y))
        gs[n].draw(tp)
        cx += gs[n].width * sc + track
    return pen.getCommands(), width

def mark(front='#FFFFFF', back=C['sun'], dots=C['coral'], gap=C['coral'], gapw=18):
    """The two-bubble mark in a 512 box, centred."""
    back_shapes = '<rect x="200" y="110" width="212" height="172" rx="74"/><path d="M352 270 L420 336 L404 222 Z"/>'
    front_shapes = '<rect x="98" y="188" width="254" height="204" rx="84"/><path d="M134 350 L92 434 L196 382 Z"/>'
    g = '<g transform="translate(4,-16)">'
    if gap:
        g += f'<g fill="{gap}" stroke="{gap}" stroke-width="{gapw*2}" stroke-linejoin="round">{front_shapes}</g>'
        g = g.replace('<g fill', '<g fill', 1)
    # back bubble, then gap halo of front, then front fill
    out = '<g transform="translate(4,-16)">'
    out += f'<g fill="{back}" stroke="{back}" stroke-width="6" stroke-linejoin="round">{back_shapes}</g>'
    if gap:
        out += f'<g fill="{gap}" stroke="{gap}" stroke-width="{gapw*2}" stroke-linejoin="round">{front_shapes}</g>'
    out += f'<g fill="{front}" stroke="{front}" stroke-width="6" stroke-linejoin="round">{front_shapes}</g>'
    out += ''.join(f'<circle cx="{cx}" cy="290" r="19" fill="{dots}"/>' for cx in (165, 225, 285))
    out += '</g>'
    return out

def svg(w, h, body, title):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{title}"><title>{title}</title>{body}</svg>\n'

def save(name, content):
    p = os.path.join(OUT, name); os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w').write(content)

def bubbles(w, h, seed, colors, n, rmin, rmax, avoid=None, opacity=1.0):
    """Scatter of small bubble glyphs (rounded rect + tail), seeded."""
    rnd = random.Random(seed); out = []; placed = []
    tries = 0
    while len(out) < n and tries < 4000:
        tries += 1
        s = rnd.uniform(rmin, rmax); x = rnd.uniform(-s*0.3, w - s*0.7); y = rnd.uniform(-s*0.3, h - s*0.6)
        cx, cy = x + s/2, y + s*0.4
        if avoid and not (x + s < avoid[0] - 12 or x > avoid[2] + 12 or y + s*1.05 < avoid[1] - 12 or y > avoid[3] + 12): continue
        if any((cx-px)**2 + (cy-py)**2 < ((s+ps)*0.62)**2 for px, py, ps in placed): continue
        placed.append((cx, cy, s))
        col = rnd.choice(colors); flip = rnd.random() < 0.5; rot = rnd.uniform(-14, 14)
        bh = s * 0.8; r = bh * 0.42
        if flip: tail = f'M{x+s*0.72:.1f} {y+bh-4:.1f} L{x+s*0.92:.1f} {y+bh+s*0.22:.1f} L{x+s*0.5:.1f} {y+bh-2:.1f} Z'
        else: tail = f'M{x+s*0.28:.1f} {y+bh-4:.1f} L{x+s*0.08:.1f} {y+bh+s*0.22:.1f} L{x+s*0.5:.1f} {y+bh-2:.1f} Z'
        dots = ''
        if rnd.random() < 0.35:
            dots = ''.join(f'<circle cx="{x+s*(0.3+0.2*i):.1f}" cy="{y+bh/2:.1f}" r="{s*0.06:.1f}" fill-opacity="0.9" fill="{C["ink"] if col in (C["sun"], C["white"], C["mint"]) else C["white"]}"/>' for i in range(3))
        out.append(f'<g transform="rotate({rot:.1f} {cx:.1f} {cy:.1f})" opacity="{opacity}"><rect x="{x:.1f}" y="{y:.1f}" width="{s:.1f}" height="{bh:.1f}" rx="{r:.1f}" fill="{col}"/><path d="{tail}" fill="{col}"/>{dots}</g>')
    return ''.join(out)

# ---------- icon / avatar ----------
icon = svg(512, 512, f'<rect width="512" height="512" fill="{C["coral"]}"/>' + mark(), 'RandomChat icon')
save('logo/icon.svg', icon)
# avatar: same art, mark slightly smaller so the circle crop never clips
avatar = svg(512, 512, f'<rect width="512" height="512" fill="{C["coral"]}"/><g transform="translate(256 256) scale(0.9) translate(-256 -256)">' + mark() + '</g>', 'RandomChat bot avatar')
save('logo/avatar.svg', avatar)
# mark alone, transparent, for light and dark grounds
save('logo/mark.svg', svg(512, 512, mark(front=C['coral'], back=C['sun'], dots=C['white'], gap=None), 'RandomChat mark'))
icon_dark = svg(512, 512, f'<rect width="512" height="512" fill="{C["ink"]}"/>' + mark(front=C['coral'], back=C['sun'], dots=C['white'], gap=C['ink']), 'RandomChat icon, dark')
save('logo/icon-dark.svg', icon_dark)

# ---------- horizontal logo ----------
def horizontal(word_col, ground=None, front=C['coral'], dots=C['white'], gap=None):
    d, wdt = text_path('RandomChat', 150, 300, 205, 900, track=-2)
    W = int(300 + wdt + 30); H = 300
    bg = f'<rect width="{W}" height="{H}" fill="{ground}"/>' if ground else ''
    m = f'<g transform="translate(10 22) scale(0.5)">' + mark(front=front, back=C['sun'], dots=dots, gap=gap) + '</g>'
    return svg(W, H, bg + m + f'<path d="{d}" fill="{word_col}"/>', 'RandomChat')
save('logo/logo-horizontal.svg', horizontal(C['ink']))
save('logo/logo-horizontal-white.svg', horizontal(C['white']))

# ---------- server banner 960x540 ----------
def banner():
    W, H = 960, 540
    body = f'<rect width="{W}" height="{H}" fill="{C["coral"]}"/>'
    body += '__BUBBLES__'
    # big centred lockup: mark + name + tagline (Discord shows this small, so keep it big)
    tw = text_path('RandomChat', 100, 0, 0, 900, track=-1)[1]
    ms = 0.5; mw = 512*ms*0.66; gap = 6
    x0 = (W - (mw + gap + tw)) / 2
    body = body.replace('__BUBBLES__', bubbles(W, H, 7, [C['sun'], C['white'], '#FF8A7A', C['blush']], 24, 56, 110, avoid=(x0-10, 170, x0+mw+gap+tw+10, 370), opacity=0.95))
    body += f'<g transform="translate({x0-512*ms*0.17:.1f} {H/2-512*ms/2-6:.1f}) scale({ms})">' + mark(front=C['white'], back=C['sun'], dots=C['coral'], gap=C['coral']) + '</g>'
    d, _ = text_path('RandomChat', 100, x0+mw+gap, H/2+20, 900, track=-1)
    body += f'<path d="{d}" fill="{C["white"]}"/>'
    t, _ = text_path('Say hi to someone new.', 38, x0+mw+gap+4, H/2+74, 800)
    body += f'<path d="{t}" fill="{C["ink"]}"/>'
    return svg(W, H, body, 'RandomChat server banner')
save('discord/server-banner.svg', banner())

# ---------- invite splash 1920x1080 ----------
def splash():
    W, H = 1920, 1080
    body = f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241F38"/><stop offset="1" stop-color="{C["night"]}"/></linearGradient></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
    # the invite card sits in the middle, so art lives at the edges
    body += bubbles(W, H, 21, [C['coral'], C['sun'], C['mint'], C['sky'], C['white']], 46, 70, 170, avoid=(500, 120, 1420, 960), opacity=0.92)
    body += f'<g transform="translate(70 {H-200}) scale(0.32)">' + mark(front=C['coral'], back=C['sun'], dots=C['white'], gap=None) + '</g>'
    d, _ = text_path('RandomChat', 64, 245, H-95, 900)
    body += f'<path d="{d}" fill="{C["white"]}"/>'
    return svg(W, H, body, 'RandomChat invite splash')
save('discord/invite-splash.svg', splash())

# ---------- bot profile banner 680x240 ----------
def profile():
    W, H = 680, 240
    body = f'<rect width="{W}" height="{H}" fill="{C["coral"]}"/>'
    body += bubbles(W, H, 3, [C['sun'], C['white'], C['blush'], '#FF8A7A'], 18, 50, 95, avoid=(0, 150, 200, 240), opacity=0.95)
    return svg(W, H, body, 'RandomChat bot profile banner')
save('discord/bot-profile-banner.svg', profile())

# ---------- social / link preview 1200x630 ----------
def social():
    W, H = 1200, 630
    body = f'<rect width="{W}" height="{H}" fill="{C["coral"]}"/>'
    body += bubbles(W, H, 11, [C['sun'], C['white'], C['blush'], '#FF8A7A'], 22, 60, 130, avoid=(60, 140, 1130, 470), opacity=0.95)
    body += f'<g transform="translate(70 150) scale(0.62)">' + mark(front=C['white'], back=C['sun'], dots=C['coral'], gap=C['coral']) + '</g>'
    d, _ = text_path('RandomChat', 120, 420, 318, 900, track=-1)
    body += f'<path d="{d}" fill="{C["white"]}"/>'
    t, _ = text_path('Say hi to someone new.', 46, 424, 392, 800)
    body += f'<path d="{t}" fill="{C["ink"]}"/>'
    t2, _ = text_path('Anonymous 1:1 chats on Discord · 18+ · Safety first', 28, 424, 450, 700)
    body += f'<path d="{t2}" fill="{C["ink"]}" fill-opacity="0.8"/>'
    return svg(W, H, body, 'RandomChat social preview')
save('discord/social-preview.svg', social())
print('ok')

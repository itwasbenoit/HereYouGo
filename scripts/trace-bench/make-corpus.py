"""Synthetic pictures for the tracing benchmark: python3 make-corpus.py <dir>. Needs Pillow and numpy.
Real ones (app icons from .icns files, a couple of photos) are added by hand: see README.md."""
import sys, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]; S = 800
random.seed(3); np.random.seed(3)
def aa(fn, size=S, ss=3):
    im = Image.new('RGB', (size * ss, size * ss), 'white'); fn(ImageDraw.Draw(im), ss); return im.resize((size, size), Image.LANCZOS)
def logo(d, k):
    d.ellipse((100*k, 100*k, 700*k, 700*k), fill=(20, 60, 140)); d.ellipse((180*k, 180*k, 620*k, 620*k), fill=(255, 200, 40))
    d.polygon([(400*k, 220*k), (520*k, 540*k), (280*k, 540*k)], fill=(200, 30, 50)); d.rectangle((340*k, 430*k, 460*k, 470*k), fill=(255, 255, 255))
L = aa(logo); L.save(f'{out}/logo_flat.png'); L.save(f'{out}/logo_flat_q40.jpg', quality=40); L.save(f'{out}/logo_flat_q75.jpg', quality=75)
f = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 140)
def lt(d, k):
    d.rounded_rectangle((60*k, 200*k, 740*k, 600*k), radius=60*k, fill=(30, 30, 30)); d.text((120*k, 300*k), 'Acme Co', font=f.font_variant(size=int(150*k)), fill=(255, 255, 255)); d.rectangle((120*k, 500*k, 680*k, 530*k), fill=(240, 90, 40))
aa(lt).save(f'{out}/logo_text.png'); aa(lt).save(f'{out}/logo_text_q60.jpg', quality=60)
def lines(d, k):
    for _ in range(40):
        x, y = random.uniform(100, 700), random.uniform(100, 700); pts = []
        for t in range(25): x += random.uniform(-40, 40); y += random.uniform(-40, 40); pts.append((x*k, y*k))
        d.line(pts, fill=(15, 15, 15), width=int(random.choice([2, 3, 5])*k), joint='curve')
aa(lines).save(f'{out}/line_art.png')
def page(d, k):
    ft = ImageFont.truetype('/System/Library/Fonts/Supplemental/Times New Roman.ttf', int(34*k))
    for i, t in enumerate(['Dear customer,', 'This letter confirms that your order', 'has shipped and will arrive soon.', 'Thank you for choosing us.', '', 'Sincerely,']): d.text((60*k, (70+i*54)*k), t, font=ft, fill=(25, 25, 25))
    d.line([(x*k, y*k) for x, y in [(70, 560), (110, 500), (150, 610), (190, 500), (230, 600), (300, 520), (360, 590), (430, 510), (520, 580)]], fill=(20, 20, 60), width=int(4*k), joint='curve')
P = aa(page).rotate(1.2, fillcolor='white', resample=Image.BICUBIC)
a = np.asarray(P).astype(float); yy, xx = np.mgrid[0:S, 0:S]
Image.fromarray(np.clip(a * (0.80 + 0.2*(xx/S) + 0.08*np.sin(yy/90))[..., None] + np.random.normal(0, 6, a.shape), 0, 255).astype('uint8')).save(f'{out}/scan_text.jpg', quality=70)
# the same page photographed with a shadow across it: one threshold fails here, local thresholds do not
shadow = 0.30 + 0.70 * np.clip(1 - np.clip((xx - S*0.1) / (S*0.9), 0, 1) ** 1.2, 0, 1) ** 0.8
Image.fromarray(np.clip(a * shadow[..., None] + np.random.normal(0, 4, a.shape), 0, 255).astype('uint8')).save(f'{out}/scan_shadow.jpg', quality=70)
def ill(d, k):
    for y in range(0, 500): d.line([(0, y*k), (800*k, y*k)], fill=(int(120+y/5), int(180+y/12), 255), width=k+1)
    d.rectangle((0, 500*k, 800*k, 800*k), fill=(70, 160, 70)); d.ellipse((560*k, 60*k, 700*k, 200*k), fill=(255, 220, 60))
    d.polygon([(100*k, 500*k), (300*k, 220*k), (500*k, 500*k)], fill=(120, 110, 130)); d.polygon([(300*k, 220*k), (340*k, 290*k), (260*k, 290*k)], fill=(250, 250, 250))
    d.rectangle((520*k, 380*k, 700*k, 540*k), fill=(200, 70, 60)); d.polygon([(500*k, 380*k), (610*k, 300*k), (720*k, 380*k)], fill=(90, 50, 40)); d.rectangle((590*k, 450*k, 630*k, 540*k), fill=(60, 40, 30))
aa(ill).save(f'{out}/illustration.png')
pal = np.array([[20, 20, 40], [240, 200, 60], [60, 160, 220], [230, 60, 90]], dtype='uint8')
Image.fromarray(pal[np.random.randint(0, 4, (32, 32))]).resize((512, 512), Image.NEAREST).save(f'{out}/pixel_art.png')
def ic(d, k): d.ellipse((8*k, 8*k, 56*k, 56*k), fill=(30, 120, 220)); d.rectangle((26*k, 18*k, 38*k, 46*k), fill=(255, 255, 255))
aa(ic, size=64, ss=6).save(f'{out}/icon_small.png')

"""Synthetic test files with real EXIF (camera, date, GPS, rotation). Needs Pillow; HEIC needs macOS `sips`.
Usage: python3 e2e/make-fixtures.py /tmp/hyg-fixtures"""
import os, subprocess, sys
from PIL import Image, ImageDraw

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/hyg-fixtures'
os.makedirs(out, exist_ok=True)
os.chdir(out)

def img(w, h, c1, c2):
    im = Image.new('RGB', (w, h)); d = ImageDraw.Draw(im)
    for y in range(h):
        t = y / h; d.line([(0, y), (w, y)], fill=tuple(int(c1[i] * (1 - t) + c2[i] * t) for i in range(3)))
    d.ellipse([w * .3, h * .3, w * .7, h * .7], fill=(255, 255, 255)); return im

ex = Image.Exif()
ex[0x010F] = 'Apple'; ex[0x0110] = 'iPhone 16 Pro'; ex[0x0112] = 6
ex.get_ifd(0x8769)[0x9003] = '2026:06:12 18:42:11'
gps = ex.get_ifd(0x8825); gps[1] = 'N'; gps[2] = (47.0, 36.0, 36.0); gps[3] = 'W'; gps[4] = (122.0, 19.0, 48.0)
img(1600, 1200, (120, 180, 220), (230, 190, 120)).save('exif.jpg', exif=ex, quality=92)
img(1200, 1200, (240, 150, 100), (40, 40, 70)).save('plain.jpg', quality=92)
im = Image.new('RGBA', (400, 300), (0, 0, 0, 0)); ImageDraw.Draw(im).ellipse([40, 40, 360, 260], fill=(255, 80, 60, 255)); im.save('alpha.png')
fr = [img(200, 150, (i * 40, 100, 200), (255, 255, 255)) for i in range(4)]
fr[0].save('anim.gif', save_all=True, append_images=fr[1:], duration=100, loop=0)
img(800, 600, (30, 160, 120), (250, 230, 120)).save('photo.webp', quality=85)
img(800, 600, (150, 60, 200), (250, 200, 160)).save('photo.avif')
open('form.pdf', 'wb').write(b'%PDF-1.7\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')
open('clip.mp4', 'wb').write(b'\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2mp41')
for src in ('exif', 'plain'):
    subprocess.run(['sips', '-s', 'format', 'heic', f'{src}.jpg', '--out', f'{src}.heic'], capture_output=True)
print('fixtures in', out, sorted(os.listdir('.')))

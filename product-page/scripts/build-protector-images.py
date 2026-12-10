"""Generate local derivatives from the approved, versioned R2 originals.

Run with Python + Pillow. This is a maintenance command, never a build-time fetch.
When replacing the originals, bump IMAGE_VERSION here and in seat-back-protector.ts.
Original artwork, ratios and full-size URLs are preserved.
"""
import hashlib
import io
import json
import subprocess
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
MEDIA = 'https://media.carzo.com.ua/content/products/seat-back-protector'
IMAGE_VERSION = '20261210-compressed'
FILES = [f'design-{version}/{number}.webp' for version in ['2.0', '3.0', '4.0'] for number in ['01', '02']]
FILES += ['sizeuniversal.webp', 'cover-video.webp']
DEST = ROOT / 'public/media/seat-back-protector'
DEST.mkdir(parents=True, exist_ok=True)
manifest = {}
for name in FILES:
    url = f'{MEDIA}/{name}?v={IMAGE_VERSION}'
    data = subprocess.run(['curl', '--fail', '--silent', '--show-error', '--location',
                           '--retry', '2', '--max-time', '45', url], check=True, capture_output=True).stdout
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
    variants = []
    for width in [160, 480, 768, 960]:
        if width >= image.width:
            continue
        resized = image.resize((width, round(image.height * width / image.width)), Image.Resampling.LANCZOS)
        encoded = io.BytesIO()
        resized.save(encoded, 'WEBP', quality=86, method=6)
        content = encoded.getvalue()
        if width != 160 and len(content) >= len(data):
            continue
        filename = f'{hashlib.sha256(content).hexdigest()[:12]}-{width}.webp'
        (DEST / filename).write_bytes(content)
        variants.append({'src': f'/media/seat-back-protector/{filename}', 'width': width})
    manifest[url] = {
        'thumbnail': variants[0]['src'],
        'src': next(v['src'] for v in variants if v['width'] == 768),
        'width': image.width, 'height': image.height,
        'variants': [v for v in variants if v['width'] != 160],
    }
    print(name, len(data), 'bytes -> thumb', (DEST / Path(variants[0]['src']).name).stat().st_size)
(ROOT / 'lib/content/protector-image-variants.json').write_text(json.dumps(manifest, indent=2) + '\n')

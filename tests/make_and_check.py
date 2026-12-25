# Real-file check (needs Pillow): run from the project root.
import io, subprocess, os, tempfile
from PIL import Image, PngImagePlugin
d = tempfile.mkdtemp()
ex = Image.Exif(); ex[274] = 6; ex[271] = 'TestCam'; ex[34853] = {1:'N', 2:(22.0,42.0,0.0), 3:'E', 4:(90.0,22.0,0.0)}
rgb = Image.effect_noise((64, 40), 60).convert('RGB'); rgba = rgb.convert('RGBA'); rgba.putalpha(128)
info = PngImagePlugin.PngInfo(); info.add_text('Comment', 'secret')
cases = {'gps.jpg': (rgb, dict(exif=ex, comment=b'secret')), 'progressive.jpg': (rgb, dict(progressive=True, exif=ex)),
  'plain.jpg': (rgb, {}), 'alpha.png': (rgba, dict(pnginfo=info, exif=ex)), 'alpha.webp': (rgba, dict(exif=ex, xmp=b'<x/>', lossless=True))}
js = "import fs from 'fs';import {strip} from './js/formats.js';import {verify} from './js/verify.js';const [a,b]=process.argv.slice(1);const u=new Uint8Array(fs.readFileSync(a));const o=strip(u);const l=verify(o);if(l.length)throw l;fs.writeFileSync(b,o)"
for name, (im, kw) in cases.items():
    a = os.path.join(d, name); b = a + '.clean'; im.save(a, {'jpg':'JPEG','png':'PNG','webp':'WEBP'}[name.split('.')[-1]], **kw)
    subprocess.run(['node', '--input-type=module', '-e', js, a, b], check=True)
    x, y = Image.open(a), Image.open(b)
    assert x.tobytes() == y.tobytes(), name
    e = y.getexif(); assert set(e) <= {274}, (name, dict(e))
    assert e.get(274) == x.getexif().get(274) and b'secret' not in open(b,'rb').read()
    print('PASS', name)

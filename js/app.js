import { MAX_BYTES } from './formats.js';
// Heavy work runs off the main thread so the page stays responsive.
const run = (op, bytes) => new Promise((done, failed) => {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const end = (f, x) => { w.terminate(); f(x); };
  w.onmessage = ({ data }) => data.error ? end(failed, new Error(data.error)) : end(done, data.result);
  w.onerror = () => end(failed, new Error('Processing failed. The photo may be too large for this device.'));
  w.postMessage({ op, bytes });
});
const $ = id => document.getElementById(id);
const LABELS = { exif: 'EXIF', gps: 'GPS location', camera: 'Camera make and model', time: 'Timestamps', iptc: 'IPTC', xmp: 'XMP', comments: 'Comments and text', thumbnail: 'Embedded thumbnail' };
let photo = null, urls = [], busy = false;
const size = n => n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
const url = blob => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
const revoke = () => { urls.forEach(URL.revokeObjectURL); urls = []; };
const error = m => { $('error').textContent = m; $('error').hidden = !m; };
const row = (title, text) => {
  const d = document.createElement('details'), s = document.createElement('summary'), p = document.createElement('p');
  s.textContent = title; p.textContent = text; d.append(s, p); return d;
};
async function decode(src) { const i = new Image(); i.src = src; await i.decode(); return i; }
function setBusy(on, message = '') {
  busy = on; $('status').textContent = message;
  for (const id of ['file', 'remove', 'reset']) $(id).disabled = on;
}
const paint = () => new Promise(r => setTimeout(r, 30));
function reset() {
  revoke(); photo = null; error('');
  $('work').hidden = true; $('intro').hidden = $('drop').hidden = false;
  $('preview').removeAttribute('src'); $('download').removeAttribute('href');
  $('file').value = ''; $('status').textContent = '';
}
async function load(file) {
  if (!file || busy) return;
  error(''); setBusy(true, 'Reading photo…');
  try {
    if (file.size > MAX_BYTES) throw new Error('This file is over the 100 MB limit.');
    await paint();
    const bytes = new Uint8Array(await file.arrayBuffer()), info = await run('inspect', bytes);
    const blob = new Blob([bytes], { type: 'image/' + info.type }), src = URL.createObjectURL(blob);
    let img;
    try { img = await decode(src); }
    catch { URL.revokeObjectURL(src); throw new Error('Your browser couldn’t open this image. It may be damaged or too large for this device.'); }
    revoke(); urls.push(src);
    photo = { bytes, info, name: file.name };
    $('preview').src = src;
    $('info').textContent = `${file.name}, ${info.type.toUpperCase()}, ${img.naturalWidth} × ${img.naturalHeight}, ${size(file.size)}`;
    $('heading').textContent = 'Photo details';
    $('details').replaceChildren(...Object.entries(LABELS).map(([k, label]) => {
      const unsupported = k === 'iptc' && info.type !== 'jpeg';
      const item = row(`${label}: ${info.meta[k] ? 'Found' : unsupported ? 'Unsupported' : 'Not found'}`, info.meta[k] || (unsupported ? 'Not read for this format.' : 'Nothing detected.'));
      item.open = Boolean(info.meta[k]);
      return item;
    }));
    $('intro').hidden = $('drop').hidden = true; $('work').hidden = false;
    $('remove').hidden = false; $('download').hidden = true; $('reset').textContent = 'Change Photo';
    setBusy(false, 'Photo ready.'); $('heading').focus();
  } catch (e) {
    setBusy(false); error(e.message || 'This photo couldn’t be read. Try another file.');
  } finally { $('file').value = ''; }
}
async function clean() {
  if (busy || !photo) return;
  error(''); setBusy(true, 'Removing metadata…');
  try {
    await paint();
    const before = $('preview'), width = before.naturalWidth, height = before.naturalHeight;
    const { out, left } = await run('clean', photo.bytes);
    if (left.length) throw new Error('Verification failed, so no download was made. Remaining: ' + left.join(', '));
    const type = photo.info.type, blob = new Blob([out], { type: 'image/' + type }), src = url(blob);
    const clean = await decode(src);
    if (clean.naturalWidth !== width || clean.naturalHeight !== height) throw new Error('Verification failed: the image size changed.');
    $('preview').src = src;
    $('download').href = src;
    $('download').download = photo.name.replace(/\.[^.]*$/, '') + '-clean.' + (type === 'jpeg' ? 'jpg' : type);
    $('heading').textContent = 'Cleaned and checked';
    $('details').replaceChildren(
      row('Size', `Original ${size(photo.bytes.length)}, cleaned ${size(out.length)}`),
      row('Verification: passed', 'No supported metadata blocks or trailing data were found. The image decodes, and its size and orientation match.'),
      row('Kept for correct display', 'Image data, colour profile, transparency and, if needed, an orientation tag. Image pixels were not recompressed.'),
      row('What this can’t check', 'Text or faces visible in the photo, hidden watermarks in pixels, descriptions inside colour profiles, and the filename.'));
    $('details').querySelectorAll('details').forEach(d => d.open = true);
    $('remove').hidden = true; $('download').hidden = false; $('reset').textContent = 'Start Over';
    setBusy(false, 'Done. Your clean photo is ready to download.'); $('heading').focus();
  } catch (e) { setBusy(false); error(e.message + ' Your original is unchanged. Try again or choose another photo.'); }
}
$('file').onchange = e => load(e.target.files[0]);
$('remove').onclick = clean;
$('reset').onclick = reset;
addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('over'); });
addEventListener('dragleave', () => $('drop').classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); load(e.dataTransfer.files[0]); });
const dark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
const label = () => $('theme').textContent = dark() ? 'Light mode' : 'Dark mode';
$('theme').onclick = () => { document.documentElement.dataset.theme = dark() ? 'light' : 'dark'; label(); };
label();
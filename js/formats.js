// Block-level readers and lossless strippers for JPEG, PNG and WebP.
export const MAX_BYTES = 100 * 1024 * 1024, MAX_PIXELS = 100e6;
const str = (u, a, n) => String.fromCharCode(...u.subarray(a, a + n));
const view = u => new DataView(u.buffer, u.byteOffset, u.byteLength);
const fail = m => { throw new Error(m); };
export const join = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
export function sniff(u) {
  if (u[0] === 255 && u[1] === 216 && u[2] === 255) return 'jpeg';
  if (str(u, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (str(u, 0, 4) === 'RIFF' && str(u, 8, 4) === 'WEBP') return 'webp';
  fail('Unsupported format. Choose a JPEG, PNG or WebP photo.');
}
function jpeg(u) {
  const blocks = []; let i = 2;
  while (i < u.length) {
    if (u[i] !== 255) fail('This JPEG is damaged.');
    while (u[i + 1] === 255) i++;
    const m = u[i + 1];
    if (m === 0xd9) { blocks.push({ id: m, raw: u.subarray(i, i + 2) }); return { blocks, extra: u.length - i - 2 }; }
    const len = (u[i + 2] << 8) | u[i + 3];
    let end = i + 2 + len;
    if (len < 2 || end > u.length) fail('This JPEG is truncated.');
    const data = u.subarray(i + 4, end);
    if (m === 0xda) // include the entropy-coded scan up to the next real marker
      while (end < u.length && !(u[end] === 255 && u[end + 1] !== 0 && u[end + 1] !== 255 && (u[end + 1] < 0xd0 || u[end + 1] > 0xd7))) end++;
    blocks.push({ id: m, data, raw: u.subarray(i, end) }); i = end;
  }
  fail('This JPEG is truncated.');
}
function chunks(u, type) {
  const png = type === 'png', v = view(u), blocks = [];
  const stop = png ? u.length : v.getUint32(4, true) + 8;
  if (stop > u.length) fail('This WebP is truncated.');
  let i = png ? 8 : 12;
  while (i + 8 <= stop) {
    const len = v.getUint32(png ? i : i + 4, !png), id = str(u, png ? i + 4 : i, 4);
    const end = i + 8 + len + (png ? 4 : len & 1);
    if (end > stop) fail('This file is truncated.');
    blocks.push({ id, data: u.subarray(i + 8, i + 8 + len), raw: u.subarray(i, end) }); i = end;
    if (id === 'IEND') return { blocks, extra: u.length - i };
  }
  if (png) fail('This PNG is truncated.');
  return { blocks, extra: u.length - stop };
}
export const split = (u, type = sniff(u)) => type === 'jpeg' ? jpeg(u) : chunks(u, type);

export function readExif(t) {
  const v = view(t), le = str(t, 0, 2) === 'II';
  const n16 = o => v.getUint16(o, le), n32 = o => v.getUint32(o, le);
  const ifd = at => {
    const tags = {}, count = n16(at), size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
    for (let k = 0; k < count; k++) {
      const e = at + 2 + k * 12, type = n16(e + 2), c = n32(e + 4), bytes = (size[type] || 1) * c;
      const o = bytes > 4 ? n32(e + 8) : e + 8;
      let val = null;
      if (type === 2) val = str(t, o, Math.min(c, 200)).replace(/\0.*$/s, '');
      else if (type === 3) val = n16(o);
      else if (type === 4) val = n32(o);
      else if (type === 5 && c === 3) val = [0, 8, 16].map(d => n32(o + d) / (n32(o + d + 4) || 1));
      tags[n16(e)] = val;
    }
    return { tags, next: n32(at + 2 + count * 12) };
  };
  const main = ifd(n32(4)), a = main.tags;
  const sub = a[0x8769] ? ifd(a[0x8769]).tags : {};
  const g = a[0x8825] ? ifd(a[0x8825]).tags : null;
  const deg = (d, ref) => d ? ((d[0] + d[1] / 60 + d[2] / 3600) * (/[SW]/.test(ref) ? -1 : 1)).toFixed(6) : '?';
  return {
    orientation: a[0x112] || 1,
    camera: [a[0x10f], a[0x110]].filter(Boolean).join(' '),
    time: sub[0x9003] || a[0x132] || '',
    gps: g ? (g[2] ? `${deg(g[2], g[1])}, ${deg(g[4], g[3])}` : 'GPS block present') : '',
    thumbnail: main.next ? 'Embedded thumbnail present' : ''
  };
}
export function inspect(u) {
  const type = sniff(u), { blocks, extra } = split(u, type);
  const meta = { exif: '', gps: '', camera: '', time: '', iptc: '', xmp: '', comments: '', thumbnail: '' };
  let orientation = 1, width = 0, height = 0;
  const exif = d => {
    meta.exif = 'Present';
    try {
      const { orientation: o, ...found } = readExif(str(d, 0, 4) === 'Exif' ? d.subarray(6) : d);
      orientation = o;
      for (const [k, x] of Object.entries(found)) if (x) meta[k] = x;
    } catch { meta.exif = 'Present, but unreadable'; }
  };
  for (const { id, data: d } of blocks) {
    if (id === 'acTL' || id === 'ANIM' || id === 'ANMF') fail('Animated images aren’t supported. Choose a still photo.');
    if (type === 'jpeg') {
      if (id === 0xe1 && str(d, 0, 4) === 'Exif') exif(d);
      else if (id === 0xe1 && str(d, 0, 4) === 'http') meta.xmp = 'Present';
      else if (id === 0xed) meta.iptc = 'Present (Photoshop/IPTC block)';
      else if (id === 0xfe) meta.comments = str(d, 0, 300);
      else if (id >= 0xc0 && id <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(id)) { height = d[1] * 256 + d[2]; width = d[3] * 256 + d[4]; }
    } else if (type === 'png') {
      if (id === 'IHDR') { width = view(d).getUint32(0); height = view(d).getUint32(4); }
      else if (id === 'eXIf') exif(d);
      else if (id === 'tIME') meta.time ||= 'PNG modification time present';
      else if (/^(tEXt|zTXt|iTXt)$/.test(id)) {
        if (str(d, 0, 17) === 'XML:com.adobe.xmp') meta.xmp = 'Present';
        else meta.comments = 'Text chunk: ' + str(d, 0, 80).split('\0')[0];
      }
    } else {
      const u24 = o => d[o] | d[o + 1] << 8 | d[o + 2] << 16;
      if (id === 'VP8X') { width = u24(4) + 1; height = u24(7) + 1; }
      else if (id === 'VP8 ' && !width) { width = (d[6] | d[7] << 8) & 0x3fff; height = (d[8] | d[9] << 8) & 0x3fff; }
      else if (id === 'VP8L' && !width) { const b = view(d).getUint32(1, true); width = (b & 0x3fff) + 1; height = (b >>> 14 & 0x3fff) + 1; }
      else if (id === 'EXIF') exif(d);
      else if (id === 'XMP ') meta.xmp = 'Present';
    }
  }
  if (!width || !height) fail('The image size couldn’t be read. The file may be damaged.');
  if (width * height > MAX_PIXELS) fail('This photo is over the 100 megapixel limit.');
  return { type, meta, orientation, width, height, extra };
}
// A TIFF holding only the Orientation tag, so rotation survives without re-encoding.
export const orientationTiff = o => new Uint8Array([73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,o,0,0,0,0,0,0,0]);
function crc(u) {
  let c = ~0;
  for (const b of u) { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
export function chunk(id, data, png) {
  const out = new Uint8Array(8 + data.length + (png ? 4 : data.length & 1)), v = view(out);
  const name = [...id].map(c => c.charCodeAt(0));
  v.setUint32(png ? 0 : 4, data.length, !png); out.set(name, png ? 4 : 0); out.set(data, 8);
  if (png) v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}
export const PNG_KEEP = ['IHDR','PLTE','IDAT','IEND','tRNS','cHRM','gAMA','iCCP','sBIT','sRGB','cICP','mDCv','cLLi','bKGD','pHYs'];
export const WEBP_KEEP = ['VP8 ','VP8L','VP8X','ALPH','ICCP'];
export function strip(u) {
  const { type, orientation: o } = inspect(u), { blocks } = split(u, type);
  const turn = o > 1 && o < 9;
  if (type === 'jpeg') {
    const out = [u.subarray(0, 2)];
    for (const { id, data: d, raw } of blocks) {
      if (id === 0xe0) { // keep JFIF density, drop its thumbnail and any JFXX
        if (str(d, 0, 5) === 'JFIF\0') out.push(new Uint8Array([255, 224, 0, 16, ...d.subarray(0, 12), 0, 0]));
      } else if ((id === 0xe2 && str(d, 0, 11) === 'ICC_PROFILE') || (id === 0xee && str(d, 0, 5) === 'Adobe') || !(id >= 0xe0 && id <= 0xef || id === 0xfe)) out.push(raw);
    }
    if (turn) {
      const body = join([new Uint8Array([69,120,105,102,0,0]), orientationTiff(o)]);
      out.splice(1, 0, new Uint8Array([255, 225, 0, body.length + 2]), body);
    }
    return join(out);
  }
  const png = type === 'png', keep = png ? PNG_KEEP : WEBP_KEEP;
  if (png && blocks.some(b => !keep.includes(b.id) && b.id[0] === b.id[0].toUpperCase())) fail('This PNG uses an unsupported critical chunk.');
  const out = blocks.filter(b => keep.includes(b.id)).map(b => b.raw);
  if (png) {
    if (turn) out.splice(1, 0, chunk('eXIf', orientationTiff(o), true));
    return join([u.subarray(0, 8), ...out]);
  }
  const x = out.findIndex(r => str(r, 0, 4) === 'VP8X');
  if (x >= 0) {
    out[x] = out[x].slice(); out[x][8] &= ~0x0c;
    if (turn) { out[x][8] |= 0x08; out.push(chunk('EXIF', orientationTiff(o))); }
  }
  const body = join(out), head = u.slice(0, 12);
  view(head).setUint32(4, body.length + 4, true);
  return join([head, body]);
}

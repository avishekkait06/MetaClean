// Independent check: walks the output with its own parser and shares no code with the remover.
const PNG = 'IHDR PLTE IDAT IEND tRNS cHRM gAMA iCCP sBIT sRGB cICP mDCv cLLi bKGD pHYs'.split(' ');
const WEBP = ['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP'];
const text = (u, a, n) => String.fromCharCode(...u.subarray(a, a + n));
const onlyTurn = t => t.length === 26 && t.every((b, i) => i === 18 || b === [73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,0,0,0,0,0,0,0,0][i]) && t[18] > 1 && t[18] < 9;
export function verify(u) {
  const left = [], v = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u[0] === 255 && u[1] === 216) {
    let i = 2;
    while (i + 1 < u.length) {
      if (u[i] !== 255) return [...left, 'unreadable data'];
      const m = u[i + 1];
      if (m === 217) return i + 2 === u.length ? left : [...left, 'trailing data'];
      const n = v.getUint16(i + 2), tag = text(u, i + 4, 11);
      const ok = m === 224 ? n === 16 && tag.startsWith('JFIF') : m === 225 ? tag.startsWith('Exif') && onlyTurn(u.subarray(i + 10, i + 2 + n))
        : m === 226 ? tag === 'ICC_PROFILE' : m === 238 ? tag.startsWith('Adobe') : !(m > 226 && m < 240) && m !== 254;
      if (!ok) left.push('marker 0x' + m.toString(16));
      i += 2 + n;
      if (m === 218) while (i + 1 < u.length && !(u[i] === 255 && u[i + 1] && u[i + 1] !== 255 && (u[i + 1] & 248) !== 208)) i++;
    }
    return [...left, 'missing end marker'];
  }
  const png = u[0] === 137;
  let i = png ? 8 : 12;
  while (i + 8 <= u.length) {
    const n = v.getUint32(png ? i : i + 4, !png), id = text(u, png ? i + 4 : i, 4);
    const ok = id === (png ? 'eXIf' : 'EXIF') ? onlyTurn(u.subarray(i + 8, i + 8 + n)) : (png ? PNG : WEBP).includes(id);
    if (!ok) left.push(id);
    i += 8 + n + (png ? 4 : n & 1);
    if (id === 'IEND') break;
  }
  if (i !== u.length) left.push('trailing data');
  return left;
}

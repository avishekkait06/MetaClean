// Reads field values from IPTC, XMP and PNG text (including compressed).
const td = new TextDecoder();
const inflate = async d => td.decode(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const IPTC = { 5: 'Title', 25: 'Keyword', 55: 'Date created', 80: 'Creator', 90: 'City', 101: 'Country', 105: 'Headline', 110: 'Credit', 116: 'Copyright', 120: 'Caption' };
const xmpFields = x => [...x.matchAll(/\s((?!xmlns|rdf:|xml:|x:)[\w-]+:[\w-]+)="([^"]+)"/g), ...x.matchAll(/<((?!x:)[\w-]+:[\w-]+)(?:\s[^>]*)?>([^<]*[^<\s][^<]*)</g)].map(m => `${m[1]}: ${m[2].trim()}`);
function iptcFields(d) {
  const out = [];
  for (let i = 0; i + 5 <= d.length; i++) {
    if (d[i] !== 0x1c || d[i + 1] !== 2 || !IPTC[d[i + 2]]) continue;
    const n = d[i + 3] * 256 + d[i + 4];
    out.push(`${IPTC[d[i + 2]]}: ${td.decode(d.subarray(i + 5, i + 5 + n))}`); i += 4 + n;
  }
  return out;
}
export async function details(type, blocks) {
  const found = { iptc: [], xmp: [], comments: [] };
  for (const { id, data: d } of blocks) {
    try {
      const head = d ? td.decode(d.subarray(0, 40)) : '';
      if (type === 'jpeg' && id === 0xed) found.iptc.push(...iptcFields(d));
      else if (type === 'jpeg' && id === 0xe1 && head.startsWith('http')) found.xmp.push(...xmpFields(td.decode(d)));
      else if (type === 'jpeg' && id === 0xfe) found.comments.push(td.decode(d));
      else if (id === 'XMP ') found.xmp.push(...xmpFields(td.decode(d)));
      else if (id === 'tEXt' || id === 'zTXt' || id === 'iTXt') {
        let p = d.indexOf(0);
        const key = td.decode(d.subarray(0, p)); let text;
        if (id === 'tEXt') text = td.decode(d.subarray(p + 1));
        else if (id === 'zTXt') text = await inflate(d.subarray(p + 2));
        else {
          const packed = d[p + 1]; p = d.indexOf(0, d.indexOf(0, p + 3) + 1);
          text = packed ? await inflate(d.subarray(p + 1)) : td.decode(d.subarray(p + 1));
        }
        if (key === 'XML:com.adobe.xmp') found.xmp.push(...xmpFields(text));
        else found.comments.push(`${key}: ${text}`);
      }
    } catch { found.comments.push('One block is present but unreadable.'); }
  }
  return Object.fromEntries(Object.entries(found).filter(([, v]) => v.length).map(([k, v]) => [k, v.join('\n').slice(0, 4000)]));
}

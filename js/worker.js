import { inspect, split, strip } from './formats.js';
import { details } from './details.js';
import { verify } from './verify.js';
onmessage = async ({ data: { op, bytes } }) => {
  try {
    if (op === 'inspect') {
      const info = inspect(bytes);
      Object.assign(info.meta, await details(info.type, split(bytes).blocks));
      postMessage({ result: info });
    } else {
      const out = strip(bytes);
      postMessage({ result: { out, left: verify(out) } });
    }
  } catch (e) { postMessage({ error: e.message }); }
};

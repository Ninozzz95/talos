// Chrome native messaging su Windows. Il limite si applica PRIMA di allocare il corpo.
export const LIMITE = 256 * 1024;
const oggetto = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const tipi = {
  panel: ['hello', 'select', 'send', 'stop', 'result'],
  desktop: ['sessions', 'view', 'request', 'cancel', 'error'],
};

export function sequenza(lato) {
  let seq = 0;
  return msg => {
    if (!oggetto(msg) || Object.keys(msg).length !== 4 || msg.v !== 1 || msg.seq !== seq + 1
        || !tipi[lato].includes(msg.type) || !oggetto(msg.data)
        || (lato === 'panel' && (seq === 0) !== (msg.type === 'hello'))) throw Error('protocol');
    seq++;
    return msg;
  };
}

export function incornicia(msg) {
  const b = Buffer.from(JSON.stringify(msg));
  if (b.length > LIMITE) throw Error('size');
  const head = Buffer.alloc(4);
  head.writeUInt32LE(b.length);
  return Buffer.concat([head, b]);
}

export function decodifica(receive) {
  const head = Buffer.alloc(4), utf = new TextDecoder('utf-8', { fatal: true });
  let buf = head, offset = 0;
  return {
    push(chunk) {
      while (chunk.length) {
        const n = Math.min(buf.length - offset, chunk.length);
        chunk.copy(buf, offset, 0, n);
        offset += n;
        chunk = chunk.subarray(n);
        if (offset !== buf.length) continue;
        offset = 0;
        if (buf === head) {
          const size = head.readUInt32LE();
          if (!size || size > LIMITE) throw Error('size');
          buf = Buffer.alloc(size);
        } else {
          const msg = JSON.parse(utf.decode(buf));
          buf = head;
          if (!oggetto(msg)) throw Error('object');
          receive(msg);
        }
      }
    },
    end() { if (buf !== head || offset) throw Error('truncated'); },
  };
}

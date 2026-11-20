// Minimal Node globals for running the unmodified server modules inside a browser tab.
const hex = (u) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');
export class Bytes extends Uint8Array { toString(enc) { return enc === 'hex' ? hex(this) : super.toString(); } }
const fromHex = (s) => { const o = new Bytes(s.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; };
globalThis.Buffer ||= { from: (s, enc) => (enc === 'hex' ? fromHex(s) : Bytes.from(new TextEncoder().encode(s))) };
globalThis.__penv ||= {};
globalThis.process ||= { env: {}, cwd: () => '/', on() {} };
export { hex, fromHex };

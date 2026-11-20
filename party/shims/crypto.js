import './node-env.js';
import { Bytes } from './node-env.js';
import { scrypt } from '@noble/hashes/scrypt.js';
export function randomBytes(n) { const b = new Bytes(n); crypto.getRandomValues(b); return b; }
export function scryptSync(pw, salt, len) { return Bytes.from(scrypt(new TextEncoder().encode(pw), new TextEncoder().encode(salt), { N: 4096, r: 8, p: 1, dkLen: len })); }
export function timingSafeEqual(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }
export default { randomBytes, scryptSync, timingSafeEqual };

// node:sqlite (DatabaseSync) replacement backed by sql.js, persisted to localStorage so progress survives restarts of the host.
import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
const KEY = 'wc_party_db_v1';
const SQL = await initSqlJs();
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const clean = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? +v : typeof v === 'bigint' ? Number(v) : v));
export class DatabaseSync {
  constructor() {
    let saved = null; try { saved = localStorage.getItem(KEY); } catch {}
    this.d = saved ? new SQL.Database(unb64(saved)) : new SQL.Database(); this.dirty = false;
    const save = () => { if (!this.dirty) return; this.dirty = false; try { localStorage.setItem(KEY, b64(this.d.export())); } catch (e) { console.warn('save failed', e); } };
    setInterval(save, 8000); addEventListener('pagehide', save); addEventListener('visibilitychange', () => document.hidden && save());
    globalThis.__wcPartySave = save;
  }
  exec(sql) { this.d.exec(sql); if (!/^\s*(PRAGMA|SELECT|BEGIN|SAVEPOINT)/i.test(sql)) this.dirty = true; }
  prepare(sql) {
    const self = this;
    return {
      get(...a) { const st = self.d.prepare(sql); try { st.bind(clean(a)); return st.step() ? st.getAsObject() : undefined; } finally { st.free(); } },
      all(...a) { const st = self.d.prepare(sql), out = []; try { st.bind(clean(a)); while (st.step()) out.push(st.getAsObject()); return out; } finally { st.free(); } },
      run(...a) { self.d.run(sql, clean(a)); self.dirty = true; const r = self.d.exec('SELECT last_insert_rowid() AS i, changes() AS c')[0].values[0]; return { lastInsertRowid: r[0], changes: r[1] }; },
    };
  }
}

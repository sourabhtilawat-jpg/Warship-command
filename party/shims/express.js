// Tiny express-compatible Router so server/api.js runs unchanged in the browser. Requests arrive as {method,path,body,headers,ip}.
function compile(p) { const keys = []; const re = new RegExp('^' + p.replace(/:([A-Za-z]+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$'); return { re, keys }; }
export default function express() { throw new Error('not an app'); }
express.json = () => (req, res, next) => next();
express.Router = () => {
  const mws = [], routes = [];
  const add = (method) => (path, ...hs) => { routes.push({ method, ...compile(path), hs }); };
  const r = { use: (fn) => mws.push(fn), get: add('GET'), post: add('POST') };
  r.handle = (rq) => new Promise((resolve) => {
    const u = new URL('http://x' + rq.path); const req = { method: rq.method, headers: rq.headers || {}, body: rq.body, ip: rq.ip || 'party', query: Object.fromEntries(u.searchParams), params: {} };
    let status = 200, done = false;
    const res = { status(n) { status = n; return res; }, json(j) { if (!done) { done = true; resolve({ status, json: j }); } return res; } };
    let route = null;
    for (const rt of routes) { if (rt.method !== rq.method) continue; const m = rt.re.exec(u.pathname); if (m) { route = rt; rt.keys.forEach((k, i) => (req.params[k] = decodeURIComponent(m[i + 1]))); break; } }
    if (!route) return resolve({ status: 404, json: { error: 'Not found' } });
    const chain = [...mws, ...route.hs]; let i = 0;
    const next = () => { const fn = chain[i++]; if (!fn) return; try { fn(req, res, next); } catch (e) { res.status(500).json({ error: e.message }); } };
    next();
  });
  return r;
};

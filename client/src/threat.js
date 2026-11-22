// Incoming-attack guidance: red arrows around the crosshair pointing at whoever is shooting at you (or at inbound
// missiles/torpedoes), plus a short "HIT FROM bearing · name · range" banner. Arrows are camera-relative.
const COMP = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const bearingOf = (dx, dz) => (Math.round(Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360;
export const compass = (deg) => COMP[Math.round(deg / 45) % 8];
export class Threat {
  constructor(parent) {
    this.root = document.createElement('div'); this.root.id = 'h-threat'; this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:6'; parent.appendChild(this.root);
    this.banner = document.createElement('div'); this.banner.id = 'h-attack'; this.root.appendChild(this.banner);
    this.items = new Map(); this.bannerT = 0; this.wedges = [];
  }
  pulse(key, x, z, label, secs = 4, kind = 'ship') { // (re)arm a threat arrow
    let it = this.items.get(key); if (!it) { const el = document.createElement('div'); el.className = 'thr ' + kind; el.innerHTML = '<i></i><b></b>'; this.root.appendChild(el); it = { el }; this.items.set(key, it); }
    Object.assign(it, { x, z, label, until: performance.now() + secs * 1000 });
  }
  flash(ang, dmg = 50) { // red wedge on the screen edge pointing the way the hit came from (world bearing, re-projected every frame)
    const el = document.createElement('div'); el.className = 'dmgw'; this.root.appendChild(el);
    this.wedges.push({ el, ang, until: performance.now() + 2600, k: Math.min(1, 0.45 + dmg / 250) });
    if (this.wedges.length > 8) this.wedges.shift().el.remove();
  }
  say(text, secs = 3.5) { this.banner.textContent = text; this.banner.classList.add('on'); this.bannerT = secs; }
  update(dt, me, camYaw) {
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner.classList.remove('on'); }
    const now = performance.now(), R = Math.min(innerWidth, innerHeight) * 0.3, cx = innerWidth / 2, cy = innerHeight / 2 - 10;
    for (let i = this.wedges.length - 1; i >= 0; i--) {
      const w = this.wedges[i], left = (w.until - now) / 2600; if (left <= 0 || !me) { w.el.remove(); this.wedges.splice(i, 1); continue; }
      const rel = w.ang - camYaw, Rw = Math.min(innerWidth, innerHeight) * 0.46;
      w.el.style.transform = `translate(${cx + Math.sin(rel) * Rw}px,${cy - Math.cos(rel) * Rw}px) rotate(${rel}rad)`; w.el.style.opacity = Math.min(1, left * 1.6) * w.k;
    }
    for (const [k, it] of this.items) {
      if (!me || now > it.until) { it.el.remove(); this.items.delete(k); continue; }
      const dx = it.x - me.x, dz = it.z - me.z, d = Math.hypot(dx, dz), rel = Math.atan2(dx, -dz) - camYaw; // 0 = straight ahead
      it.el.style.transform = `translate(${cx + Math.sin(rel) * R}px,${cy - Math.cos(rel) * R}px) rotate(${rel}rad)`;
      it.el.lastChild.textContent = `${it.label} ${d < 1000 ? Math.round(d) + 'm' : (d / 1000).toFixed(1) + 'km'}`; it.el.lastChild.style.transform = `rotate(${-rel}rad)`;
      it.el.style.opacity = Math.min(1, (it.until - now) / 600);
    }
  }
  clear() { for (const w of this.wedges) w.el.remove(); this.wedges = []; for (const it of this.items.values()) it.el.remove(); this.items.clear(); this.banner.classList.remove('on'); }
}

// Incoming-attack guidance: red arrows around the crosshair pointing at whoever is shooting at you (or at inbound
// missiles/torpedoes), plus a short "HIT FROM bearing · name · range" banner. Arrows are camera-relative.
const COMP = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const bearingOf = (dx, dz) => (Math.round(Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360;
export const compass = (deg) => COMP[Math.round(deg / 45) % 8];
export class Threat {
  constructor(parent) {
    this.root = document.createElement('div'); this.root.id = 'h-threat'; this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:6'; parent.appendChild(this.root);
    this.banner = document.createElement('div'); this.banner.id = 'h-attack'; this.root.appendChild(this.banner);
    this.items = new Map(); this.bannerT = 0;
  }
  pulse(key, x, z, label, secs = 4, kind = 'ship') { // (re)arm a threat arrow
    let it = this.items.get(key); if (!it) { const el = document.createElement('div'); el.className = 'thr ' + kind; el.innerHTML = '<i></i><b></b>'; this.root.appendChild(el); it = { el }; this.items.set(key, it); }
    Object.assign(it, { x, z, label, until: performance.now() + secs * 1000 });
  }
  say(text, secs = 3.5) { this.banner.textContent = text; this.banner.classList.add('on'); this.bannerT = secs; }
  update(dt, me, camYaw) {
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner.classList.remove('on'); }
    const now = performance.now(), R = Math.min(innerWidth, innerHeight) * 0.3, cx = innerWidth / 2, cy = innerHeight / 2 - 10;
    for (const [k, it] of this.items) {
      if (!me || now > it.until) { it.el.remove(); this.items.delete(k); continue; }
      const dx = it.x - me.x, dz = it.z - me.z, d = Math.hypot(dx, dz), rel = Math.atan2(dx, -dz) - camYaw; // 0 = straight ahead
      it.el.style.transform = `translate(${cx + Math.sin(rel) * R}px,${cy - Math.cos(rel) * R}px) rotate(${rel}rad)`;
      it.el.lastChild.textContent = `${it.label} ${d < 1000 ? Math.round(d) + 'm' : (d / 1000).toFixed(1) + 'km'}`; it.el.lastChild.style.transform = `rotate(${-rel}rad)`;
      it.el.style.opacity = Math.min(1, (it.until - now) / 600);
    }
  }
  clear() { for (const it of this.items.values()) it.el.remove(); this.items.clear(); this.banner.classList.remove('on'); }
}

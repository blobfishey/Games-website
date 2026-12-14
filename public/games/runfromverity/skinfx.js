// Run from Verity — the holiday gun skins' effects (mixed into the game: `this` is the game). Looks only, and only for a
// gun whose skin is on (engine/skins.js paints it): the Candy Cane carbine's striped red-and-green laser, dot and sparkle
// where its shots land; the Wrapped Present launcher's sparkly rocket trail and confetti blast. The Frostbite
// flamethrower's blue-white flames and snowflakes are in flamefx.js. No lights and no new sounds; everything is a sprite
// or the beam that was there anyway.

const MAX_BITS = 260; // (at once, all of them: an iPad's limit too)
const rnd = Math.random;

/** A four-pointed twinkle. */
function starTexture(T) {
  const n = 64; const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 14); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, n, n);
  g.fillStyle = '#fff';
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const r = i % 2 ? 5 : 31; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
  g.fill();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return t;
}

/** Candy-cane stripes, red then green along the beam (not wound round it: that thin, they'd blur to yellow). */
export function stripeTexture(T) {
  const n = 64; const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(255,26,10)'; g.fillRect(0, 0, n, n / 2);
  g.fillStyle = 'rgb(16,255,44)'; g.fillRect(0, n / 2, n, n / 2);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping;
  // (no mipmaps: on a beam a few pixels thick they'd average the two colours into a yellow)
  t.generateMipmaps = false; t.minFilter = T.LinearFilter;
  return t;
}

export const SkinFxMixin = {
  /** Is your gun of this kind wearing its holiday skin? (The server says: `mine.sk`.) */
  holidaySkin(gun) { return Boolean(this.mine && Array.isArray(this.mine.sk) && this.mine.sk.includes(gun)); },

  skinMats() {
    if (this.skinSpr && this.skinSpr.T === this.T) return this.skinSpr;
    const T = this.T;
    const star = starTexture(T);
    const add = (r, g, b) => new T.SpriteMaterial({ map: star, color: new T.Color(r, g, b), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    const bit = (hex, turn) => new T.SpriteMaterial({ color: hex, rotation: turn, depthWrite: false });
    const confetti = [];
    for (const hex of [0xe0283c, 0x22a455, 0xffc53d, 0xf4f8ff]) for (const turn of [0, 0.8, 1.9]) confetti.push(bit(hex, turn));
    return (this.skinSpr = {
      T,
      stars: [add(3.4, 0.5, 0.45), add(0.5, 3, 0.8), add(3.6, 2.6, 0.7), add(2.6, 2.8, 3.2)],
      confetti,
      dotRed: new T.SpriteMaterial({ map: this.lib.dot(), color: new T.Color(4, 0.3, 0.2), transparent: true, blending: T.AdditiveBlending, depthWrite: false }),
      dotGreen: new T.SpriteMaterial({ map: this.lib.dot(), color: new T.Color(0.4, 4, 0.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false }),
      stripes: stripeTexture(T),
    });
  },

  /** The Candy Cane laser: dress a beam ({ line, dot }, client.js updateLasers) that's `len` metres long. */
  candyBeam(b, len) {
    const T = this.T; const S = this.skinMats();
    if (!b.candy) {
      const map = S.stripes.clone();
      b.candy = new T.MeshBasicMaterial({ map, color: new T.Color(2.3, 2.3, 2.3), transparent: true, opacity: 0.45, blending: T.AdditiveBlending, depthWrite: false });
    }
    b.candy.map.repeat.set(1, Math.max(0.25, len / 0.7));
    b.candy.map.offset.y = -(this.time * 1.4) % 1; // (the stripes run out along it)
    b.line.material = b.candy;
    b.dot.material = Math.floor(this.time * 1.5) % 2 ? S.dotGreen : S.dotRed;
  },

  /** A bit of holiday sparkle or confetti: it flies, falls, twinkles and goes. */
  holidayBit(mat, x, y, z, vx, vy, vz, life, size, fall = 2.5, flutter = 0) {
    const list = this.holidayFx || (this.holidayFx = []);
    if (list.length >= MAX_BITS || !this.scene) return;
    const m = new this.T.Sprite(mat);
    m.position.set(x, y, z);
    m.scale.setScalar(size);
    this.scene.add(m);
    list.push({ m, vx, vy, vz, life, t: 0, size, fall, flutter, seed: rnd() * 40 });
  },

  updateHolidayFx(dt) {
    let dead = false;
    const drag = Math.exp(-1.8 * dt);
    for (const f of this.holidayFx) {
      f.t += dt;
      if (f.t >= f.life) { this.scene.remove(f.m); f.dead = dead = true; continue; }
      f.vx *= drag; f.vz *= drag; f.vy = f.vy * drag - f.fall * dt;
      const sway = f.flutter ? Math.sin(f.t * 9 + f.seed) * f.flutter : 0;
      const p = f.m.position;
      p.x += (f.vx + sway) * dt; p.y += f.vy * dt; p.z += (f.vz + sway * 0.6) * dt;
      if (p.y < 0.02) { p.y = 0.02; f.vx = f.vy = f.vz = 0; f.flutter = 0; }
      const k = f.t / f.life;
      const tw = f.flutter ? 1 : 0.65 + 0.35 * Math.sin(f.t * 26 + f.seed); // (a star twinkles; confetti just turns)
      const s = f.size * tw * (k > 0.7 ? (1 - k) / 0.3 : 1);
      // (confetti: seen flat, then edge on, as it tumbles)
      if (f.flutter) f.m.scale.set(s, s * (0.25 + Math.abs(Math.sin(f.t * 11 + f.seed)) * 0.75), 1); else f.m.scale.set(s, s, 1);
    }
    if (dead) this.holidayFx = this.holidayFx.filter((f) => !f.dead);
  },

  /** A Candy Cane shot landing: a little burst of red, green and gold twinkles. */
  festiveSparkle(at, dir = null, n = 9) {
    const S = this.skinMats();
    const d = dir || [0, 0, 0];
    for (let i = 0; i < n; i++) {
      this.holidayBit(S.stars[i % S.stars.length], at[0] - d[0] * 0.06, at[1] - d[1] * 0.06, at[2] - d[2] * 0.06,
        (rnd() - 0.5) * 2.4 - d[0] * 0.8, rnd() * 1.8, (rnd() - 0.5) * 2.4 - d[2] * 0.8, 0.35 + rnd() * 0.45, 0.06 + rnd() * 0.07, 3);
    }
  },

  /** The Wrapped Present rocket in the air: sparkles left behind it. */
  rocketSparkle(fx, at, dir, dt) {
    const S = this.skinMats();
    fx.sparkAt = (fx.sparkAt || 0) - dt;
    let n = 0;
    while (fx.sparkAt <= 0 && n++ < 4) {
      fx.sparkAt += 0.012;
      const back = rnd() * 0.5;
      this.holidayBit(S.stars[Math.floor(rnd() * S.stars.length)], at.x - dir[0] * back, at.y - dir[1] * back, at.z - dir[2] * back,
        (rnd() - 0.5) * 1.3, (rnd() - 0.5) * 1.3, (rnd() - 0.5) * 1.3, 0.4 + rnd() * 0.6, 0.07 + rnd() * 0.08, 1.2);
    }
    if (fx.sparkAt <= 0) fx.sparkAt = 0.012;
  },

  /** And where it goes off: confetti and sparkles over the blast. */
  confettiBlast(x, y, z) {
    const S = this.skinMats();
    const few = this.qualityNow === 'low' || this.qualityNow === 'lowpower';
    const h = Math.max(0.9, y);
    for (let i = 0; i < (few ? 50 : 110); i++) {
      const a = rnd() * Math.PI * 2; const up = rnd(); const v = 2 + rnd() * 4.5;
      this.holidayBit(S.confetti[i % S.confetti.length], x, h, z, Math.cos(a) * v * (1 - up * 0.5), 1 + up * v, Math.sin(a) * v * (1 - up * 0.5), 1.4 + rnd() * 1.4, 0.07 + rnd() * 0.06, 4, 0.5 + rnd() * 0.8);
    }
    for (let i = 0; i < (few ? 16 : 36); i++) {
      this.holidayBit(S.stars[i % S.stars.length], x, h, z, (rnd() - 0.5) * 8, rnd() * 5, (rnd() - 0.5) * 8, 0.6 + rnd() * 0.8, 0.12 + rnd() * 0.16, 2);
    }
  },
};

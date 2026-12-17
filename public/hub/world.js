const RADIUS = 0.32;
const HEIGHT = 1.7;
const STEP = 0.42;
const EYE = 1.6;
const NEAR = 0.3;
const GRAVITY = 17;
const JUMP = 5.6;

export function createWorld(T, scene) {
  const solids = new Set();
  const spots = new Set();
  const seats = new Map();
  const triggers = new Set();

  function space(id, { at = [0, 0, 0] } = {}) {
    const [ox, oy, oz] = at;
    const group = new T.Group();
    group.position.set(ox, oy, oz);
    scene.add(group);
    const owned = new Set();
    const track = (add, drop) => {
      add();
      const off = () => { drop(); owned.delete(off); };
      owned.add(off);
      return off;
    };
    const boxOf = (x0, y0, z0, x1, y1, z1) => ({ x0: x0 + ox, y0: y0 + oy, z0: z0 + oz, x1: x1 + ox, y1: y1 + oy, z1: z1 + oz });

    const api = {
      id,
      group,
      at,
      solid(x0, y0, z0, x1, y1, z1) {
        const s = boxOf(x0, y0, z0, x1, y1, z1);
        return track(() => solids.add(s), () => solids.delete(s));
      },
      spot({ x, y = 1, z, r = 1.8, label, use, when = null }) {
        const s = { x: x + ox, y: y + oy, z: z + oz, r, label, use, when };
        return track(() => spots.add(s), () => spots.delete(s));
      },
      seat({ id: seatId, x, y, z, yaw, r = 1.5, label = 'Sit down', use = null, useLabel = '', stand = false, out = null, onSit = null }) {
        const s = { id: seatId, x: x + ox, y: y + oy, z: z + oz, yaw, use, useLabel, stand, onSit, out: out && { x: out.x + ox, z: out.z + oz } };
        const offSpot = api.spot({ x, y, z, r, label, use: (stage) => stage.sit(s) });
        return track(() => seats.set(seatId, s), () => { seats.delete(seatId); offSpot(); });
      },
      trigger({ x0, y0 = -1, z0, x1, y1 = 4, z1, enter }) {
        const t = { ...boxOf(x0, y0, z0, x1, y1, z1), enter, inside: false };
        return track(() => triggers.add(t), () => triggers.delete(t));
      },
      remove() {
        for (const off of [...owned]) off();
        group.removeFromParent();
      },
    };
    return api;
  }

  const overlaps = (s, x, y, z, r) => x + r > s.x0 && x - r < s.x1 && z + r > s.z0 && z - r < s.z1 && y + HEIGHT > s.y0 && y < s.y1 - 0.000001;

  function blocked(x, y, z, r = RADIUS) {
    for (const s of solids) if (overlaps(s, x, y, z, r)) return s;
    return null;
  }

  function slide(body, axis, delta) {
    if (!delta) return;
    body[axis] += delta;
    for (const s of solids) {
      if (!overlaps(s, body.x, body.y, body.z, RADIUS)) continue;
      if (body.grounded && s.y1 - body.y <= STEP && !blocked(body.x, s.y1 + 0.002, body.z)) { body.y = s.y1; continue; }
      body[axis] = delta > 0 ? s[`${axis}0`] - RADIUS - 0.001 : s[`${axis}1`] + RADIUS + 0.001;
    }
  }

  function move(body, dx, dz, dt, jump) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.15));
    for (let i = 0; i < steps; i++) {
      slide(body, 'x', dx / steps);
      slide(body, 'z', dz / steps);
    }
    if (jump && body.grounded) { body.vy = JUMP; body.grounded = false; }
    body.vy = Math.max(-25, body.vy - GRAVITY * dt);
    body.y += body.vy * dt;
    body.grounded = false;
    for (const s of solids) {
      if (!overlaps(s, body.x, body.y, body.z, RADIUS)) continue;
      if (body.vy <= 0) { body.y = s.y1; body.grounded = true; } else body.y = s.y0 - HEIGHT;
      body.vy = 0;
    }
  }

  function step(body) {
    for (const t of triggers) {
      const inside = body.x > t.x0 && body.x < t.x1 && body.z > t.z0 && body.z < t.z1 && body.y > t.y0 && body.y < t.y1;
      if (inside && !t.inside) { t.inside = true; t.enter(); } else if (!inside) t.inside = false;
    }
  }

  function sees(body, s) {
    const ox = body.x; const oy = body.y + EYE; const oz = body.z;
    const dx = s.x - ox; const dy = s.y - oy; const dz = s.z - oz;
    for (const b of solids) {
      if (s.x > b.x0 - NEAR && s.x < b.x1 + NEAR && s.y > b.y0 - NEAR && s.y < b.y1 + NEAR && s.z > b.z0 - NEAR && s.z < b.z1 + NEAR) continue;
      let lo = 0; let hi = 1;
      for (const [o, d, a, c] of [[ox, dx, b.x0, b.x1], [oy, dy, b.y0, b.y1], [oz, dz, b.z0, b.z1]]) {
        if (Math.abs(d) < 1e-9) { if (o < a || o > c) { hi = -1; break; } continue; }
        let t0 = (a - o) / d; let t1 = (c - o) / d;
        if (t0 > t1) [t0, t1] = [t1, t0];
        lo = Math.max(lo, t0); hi = Math.min(hi, t1);
        if (lo > hi) break;
      }
      if (lo <= hi) return false;
    }
    return true;
  }

  function pick(body, yaw) {
    const fx = -Math.sin(yaw); const fz = -Math.cos(yaw);
    let best = null; let score = Infinity;
    for (const s of spots) {
      const dx = s.x - body.x; const dz = s.z - body.z;
      const d = Math.hypot(dx, dz);
      if (d > s.r || Math.abs(body.y + 1 - s.y) > 2.5) continue;
      const facing = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      if (facing < (d < 0.8 ? 0 : 0.55)) continue;
      const v = d - facing * 2;
      if (v >= score) continue;
      if (s.when && !s.when()) continue;
      if (!sees(body, s)) continue;
      score = v;
      best = s;
    }
    return best;
  }

  return { space, move, step, pick, sees, blocked, seats, spots, radius: RADIUS };
}

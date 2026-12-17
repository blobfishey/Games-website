const ID = /^[a-z0-9-]{1,24}$/;

export function createUses(stage) {
  const table = new Map();
  stage.onDispose(stage.sync.on('rfv.use', (d) => {
    if (!d || typeof d.s !== 'string' || !ID.test(d.s)) return;
    const entry = table.get(d.s);
    if (!entry) return;
    const p = stage.player;
    if (Math.hypot(p.x - entry.x, p.z - entry.z) > entry.range) return;
    const arg = typeof d.i === 'number' && Number.isFinite(d.i) ? Math.max(0, Math.min(99, Math.round(d.i))) : 0;
    entry.run(arg, true);
  }));
  return {
    add(id, { x, z, range = 14, run }) {
      table.set(id, { x, z, range, run });
      return (arg = 0) => {
        run(arg, false);
        stage.sync.emit('rfv.use', { s: id, i: arg });
      };
    },
  };
}

export function nearest(stage, x, z, range) {
  const p = stage.player;
  let best = null;
  let bestD = Math.hypot(p.x - x, p.z - z);
  if (bestD < range) best = { x: p.x, z: p.z };
  else bestD = range;
  for (const o of stage.presence.others.values()) {
    const at = o.person && o.person.root && o.person.root.position;
    if (!at) continue;
    const d = Math.hypot(at.x - x, at.z - z);
    if (d < bestD) { bestD = d; best = { x: at.x, z: at.z }; }
  }
  return best;
}

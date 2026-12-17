const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function since(sync, key, span) {
  const v = sync.state(key, null);
  if (typeof v !== 'number' || !Number.isFinite(v)) return -1;
  const e = sync.now() - v;
  return e > span || e < -2 ? -1 : Math.max(0, e);
}

export function stamp(sync, key, span, gap = 0) {
  const e = since(sync, key, span);
  if (e >= 0 && e < gap) return false;
  sync.set(key, Math.round(sync.now() * 100) / 100, { ttl: Math.ceil(span) + 1 });
  return true;
}

export function heard(stage, sync, key, x, z, reach, fn) {
  let last = 0;
  return sync.watch(key, (v, from) => {
    if (!from || typeof v !== 'number' || Date.now() - last < 1000) return;
    last = Date.now();
    const d = Math.hypot(stage.player.x - x, stage.player.z - z);
    if (d < reach) fn(clamp(1 - d / reach, 0.15, 1));
  });
}

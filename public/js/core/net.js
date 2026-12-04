// Socket.IO wrapper + tiny global store shared by all views.

/* global io */
const socket = io({ transports: ['websocket', 'polling'] });

export const net = {
  socket,
  /** Emit and await the server's ack. */
  request(event, data, timeoutMs = 6000) {
    return new Promise((resolve) => {
      socket.timeout(timeoutMs).emit(event, data, (err, res) => {
        resolve(err ? { ok: false, error: 'Server did not respond. Check your connection.' } : res);
      });
    });
  },
  send(event, data) {
    socket.emit(event, data);
  },
  on(event, fn) {
    socket.on(event, fn);
    return () => socket.off(event, fn);
  },
};

/** Minimal observable store. */
const listeners = new Map();
export const store = {
  state: {
    connected: false,
    games: [],
    avatars: [],
    colors: [],
    profile: null,
    room: null,
    stats: { online: 0, rooms: 0, playing: 0 },
    lanOrigin: null,
  },
  set(patch) {
    Object.assign(this.state, patch);
    for (const key of Object.keys(patch)) (listeners.get(key) || []).forEach((fn) => fn(this.state[key]));
    (listeners.get('*') || []).forEach((fn) => fn(this.state));
  },
  on(key, fn) {
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(fn);
    return () => listeners.get(key).delete(fn);
  },
  game(id) {
    return this.state.games.find((g) => g.id === id);
  },
};

// ---- ping: how long a message takes to get to the server and back (shown in the top bar)
{
  let smooth = null;
  const ping = () => {
    if (!socket.connected) { smooth = null; store.set({ ping: null }); return; }
    const t0 = performance.now();
    socket.timeout(4000).emit('net:ping', null, (err) => {
      if (err) { store.set({ ping: null }); return; }
      const rtt = performance.now() - t0;
      smooth = smooth == null ? rtt : smooth * 0.6 + rtt * 0.4;
      store.set({ ping: Math.round(smooth) });
    });
  };
  socket.on('connect', () => { smooth = null; setTimeout(ping, 200); });
  socket.on('disconnect', () => { smooth = null; store.set({ ping: null }); });
  setInterval(ping, 2000);
}

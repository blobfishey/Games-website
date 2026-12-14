'use strict';

let work = null;
let stopping = false;

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  try { if (work) await work(); } catch (err) { console.error(err); }
  process.exit(code);
}

function listen() {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => shutdown(0));
  process.on('message', (m) => { if (m && m.type === 'stop') shutdown(0); });
  if (process.send) process.on('disconnect', () => shutdown(0));
}

function saves({ wallet, stats, manager, cloud }) {
  const attempt = (fn) => { try { fn(); } catch (err) { console.error(`Couldn't save: ${err.message}`); } };
  const local = () => {
    for (const store of [wallet, stats, manager.parkour]) if (store && store._saveTimer) attempt(() => store.saveNow());
    for (const room of manager.rooms.values()) if (room.game && room.game.saveName) attempt(() => room.game.save());
  };
  work = async () => {
    local();
    if (!cloud) return;
    cloud.stop();
    if (!cloud.down) await cloud.within(cloud.cycle({ pull: false }), 3000);
    local();
  };
}

module.exports = { listen, shutdown, saves };

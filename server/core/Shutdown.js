'use strict';

// Stopping the server without losing what's waiting to be saved: Ctrl+C, a stop from the launcher (or the launcher
// going away), and restarting for an update all come through here.

let work = null; // (set once the server's up)
let stopping = false;

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  try { if (work) await work(); } catch (err) { console.error(err); }
  process.exit(code);
}

/** Call first thing: before this, a signal would end the process with saves still waiting. */
function listen() {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => shutdown(0));
  process.on('message', (m) => { if (m && m.type === 'stop') shutdown(0); });
  if (process.send) process.on('disconnect', () => shutdown(0)); // (the launcher's gone: don't sit on the port)
}

/** What to write out before stopping: money, stats, parkour, saved Bullis Craft worlds, then the cloud. */
function saves({ wallet, stats, manager, cloud }) {
  const attempt = (fn) => { try { fn(); } catch (err) { console.error(`Couldn't save: ${err.message}`); } };
  const local = () => {
    for (const store of [wallet, stats, manager.parkour]) if (store && store._saveTimer) attempt(() => store.saveNow());
    for (const room of manager.rooms.values()) if (room.game && room.game.saveName) attempt(() => room.game.save());
  };
  work = async () => {
    local(); // (first, in case the cloud takes too long and something kills us)
    if (!cloud) return;
    cloud.stop();
    // (anything that doesn't get there now is seen as changed, and sent, at the next start)
    if (!cloud.down) await cloud.within(cloud.cycle({ pull: false }), 3000);
    local(); // (a round may have ended meanwhile)
  };
}

module.exports = { listen, shutdown, saves };

import { toast } from '../js/core/ui.js';
import { net, store } from '../js/core/net.js';
import { sound } from '../js/core/sound.js';
import { music } from '../js/core/music.js';
import { seasonNow } from '../js/core/season.js';
import { createEngine } from './engine.js';
import { createWorld } from './world.js';
import { createKit } from './kit.js';
import { createControls } from './controls.js';
import { createOverlay } from './overlay.js';
import { createHud } from './hud.js';
import { createPresence } from './presence.js';
import { createLight } from './light.js';
import { mouse } from './lock.js';
import { createHands } from './hands.js';
import { showLoader, roomPath } from '../js/core/loader.js';

const EYE = 1.6;
const WALK = 3.2;
const RUN = 5.6;

export function createStage(host, { navigate, reidentify, classic, onFail = null, space = 'lobby', blocking = '', covering = '', words = null }) {
  const cleanups = [];
  const engine = createEngine(host, { onFail });
  const { T, scene, camera, canvas, touch } = engine;
  const world = createWorld(T, scene);
  const kit = createKit(T);
  const light = createLight(T);
  cleanups.push(() => light.dispose());
  const overlay = createOverlay(host, { blocking, covering, closed: () => relock() });
  const player = { x: 0, y: 0, z: 0, vy: 0, yaw: 0, grounded: true };
  const home = { x: 0, y: 0, z: 0, yaw: 0 };
  let sitting = null;
  let dancing = false;
  let spot = null;
  let leaving = false;
  let wasBlocked = false;
  let bob = 0;
  let driver = null;
  let seated = false;
  let hadMenu = false;
  let off = false;

  const controls = createControls({ canvas, root: host, touch, blocked: () => leaving || Boolean(driver) || overlay.blocked() });
  cleanups.push(() => controls.dispose());

  const hud = createHud(host, {
    touch,
    classic,
    navigate,
    words,
    say: (text) => presence.chat(text),
    emote: (kind) => emote(kind),
    interact: () => interact(),
    onTyping: () => { controls.unlock(); controls.clear(); },
    onTyped: () => relock(),
  });
  cleanups.push(() => hud.dispose());

  const presence = createPresence({ T, scene, seats: world.seats, hud, adopt: light.adopt, me: () => ({ ...player, yaw: sitting ? sitting.yaw : controls.look.yaw }) });
  cleanups.push(() => presence.dispose());

  const needsCursor = () => overlay.menu() || hud.typing || Boolean(driver && seated);

  function relock() {
    if (touch || off || needsCursor()) return;
    mouse.request();
  }

  const lockChanged = () => { if (mouse.held() && needsCursor()) mouse.release(); };
  const still = (e) => { if (mouse.held()) e.preventDefault(); };
  document.addEventListener('pointerlockchange', lockChanged);
  document.addEventListener('contextmenu', still);
  document.addEventListener('selectstart', still);
  let menuAtPress = false;
  const pressing = () => { menuAtPress = overlay.menu(); };
  const pressed = (e) => {
    if (menuAtPress && !overlay.menu()) relock();
    menuAtPress = false;
  };
  for (const name of ['click', 'keydown']) {
    window.addEventListener(name, pressing, true);
    window.addEventListener(name, pressed);
  }
  cleanups.push(() => {
    document.removeEventListener('pointerlockchange', lockChanged);
    document.removeEventListener('contextmenu', still);
    document.removeEventListener('selectstart', still);
    for (const name of ['click', 'keydown']) {
      window.removeEventListener(name, pressing, true);
      window.removeEventListener(name, pressed);
    }
  });

  function teleport(x, z, yaw = controls.look.yaw, y = 0) {
    Object.assign(player, { x, y, z, vy: 0, grounded: true });
    controls.look.yaw = yaw;
  }

  function spawn(x, z, yaw = 0, y = 0) {
    Object.assign(home, { x, y, z, yaw });
    teleport(x, z, yaw, y);
    controls.look.pitch = -0.03;
  }

  function stand() {
    if (!sitting) return;
    const s = sitting;
    sitting = null;
    presence.sit(null);
    if (s.out) teleport(s.out.x, s.out.z, controls.look.yaw, 0);
    else teleport(s.x - Math.sin(s.yaw) * 0.85, s.z - Math.cos(s.yaw) * 0.85, controls.look.yaw, 0);
  }

  async function sit(s) {
    if (sitting) return;
    const res = await presence.sit(s.id);
    if (!res || !res.ok) { toast((res && res.error) || 'You can\'t sit there right now.', 'warn'); return; }
    sitting = s;
    dancing = false;
    controls.look.yaw = s.yaw;
    controls.look.pitch = -0.08;
    Object.assign(player, { x: s.x, z: s.z, y: 0, vy: 0 });
    if (s.onSit) s.onSit(stage);
  }

  function emote(kind) {
    if (kind === 'dance') {
      if (sitting) return;
      dancing = !dancing;
      presence.emote(dancing ? 'dance' : 'none');
      toast(dancing ? '💃 You\'re dancing! Everyone can see.' : 'You stop dancing.', 'info', 1800);
      return;
    }
    dancing = false;
    presence.emote('wave');
    toast('👋 You wave.', 'info', 1200);
  }

  function consume(item) {
    if (leaving || driver || overlay.blocked() || hands.busy) return false;
    dancing = false;
    presence.emote(hands.start(item));
    return true;
  }

  let petSent = 0;
  function pet(target) {
    if (leaving || driver || overlay.blocked() || !hands.pet(target)) return false;
    dancing = false;
    const now = performance.now();
    if (now - petSent > 1500) { petSent = now; presence.emote('pet'); }
    return true;
  }

  function interact() {
    if (leaving || driver || overlay.blocked()) return;
    if (sitting) { if (sitting.use) sitting.use(stage); else stand(); return; }
    if (spot) spot.use(stage);
  }

  function go(path) {
    if (leaving) return;
    leaving = true;
    controls.clear();
    hud.fade(true);
    if (roomPath(path)) showLoader();
    sound.play('join');
    const t = setTimeout(() => navigate(path), 260);
    cleanups.push(() => clearTimeout(t));
  }

  controls.on('interact', interact);
  controls.on('chat', () => hud.openChat());
  controls.on('wave', () => emote('wave'));
  controls.on('dance', () => emote('dance'));

  const hands = createHands({ T, scene, camera });
  cleanups.push(() => hands.dispose());

  engine.onUpdate((dt, time) => {
    light.update(time);
    const open = overlay.menu();
    if (open && !hadMenu) { controls.unlock(); controls.clear(); }
    else if (!open && hadMenu) relock();
    hadMenu = open;
    if ((hands.busy || hands.petting) && (driver || overlay.blocked() || leaving)) hands.cancel();
    hands.update(dt);
    hud.lockHint(!touch && !leaving && !mouse.held() && !needsCursor() && !host.querySelector('.pk-card-wrap.on'));
    if (driver) {
      engine.paused = overlay.covered();
      spot = null;
      hud.prompt('');
      driver(dt, time);
      presence.update(dt);
      return;
    }
    const blocked = overlay.blocked();
    if (blocked && !wasBlocked) controls.clear();
    wasBlocked = blocked;
    engine.paused = overlay.covered();

    const input = blocked || leaving || hud.typing ? { x: 0, y: 0, run: false, jump: false } : controls.read();
    const moving = Math.hypot(input.x, input.y) > 0.05;
    if (sitting && (moving || input.jump)) stand();
    if (dancing && moving) { dancing = false; presence.emote('none'); }
    const yaw = controls.look.yaw;
    if (!sitting) {
      const speed = input.run ? RUN : WALK;
      const dx = (input.x * Math.cos(yaw) - input.y * Math.sin(yaw)) * speed * dt;
      const dz = (-input.x * Math.sin(yaw) - input.y * Math.cos(yaw)) * speed * dt;
      world.move(player, dx, dz, dt, input.jump);
      if (player.y < -15) teleport(home.x, home.z, home.yaw, home.y);
      if (!leaving) world.step(player);
    }
    if (moving && player.grounded && !sitting) bob += dt * (input.run ? 13 : 9);
    const dance = dancing ? Math.sin(time * 6) * 0.06 : 0;
    camera.position.set(player.x, sitting ? sitting.y + 0.72 : player.y + EYE + Math.sin(bob) * 0.025 + Math.abs(dance), player.z);
    camera.rotation.set(controls.look.pitch, yaw, dance * 0.5);
    hands.place();

    spot = blocked || leaving || sitting ? null : world.pick(player, yaw);
    hud.prompt(hands.busy || hands.petting ? '' : sitting ? sitting.useLabel || 'Stand up' : spot ? (typeof spot.label === 'function' ? spot.label() : spot.label) : '');
    controls.use.classList.toggle('ready', Boolean(spot || sitting));
    presence.update(dt);
  });

  const winter = () => { if (!store.state.season || !store.state.season.id) music.setSeason('winter'); };
  winter();
  cleanups.push(store.on('season', () => queueMicrotask(winter)));
  cleanups.push(() => music.setSeason(seasonNow()));

  const stage = {
    T,
    engine,
    world,
    kit,
    light,
    controls,
    overlay,
    hud,
    presence,
    sync: presence.sync,
    player,
    navigate,
    reidentify,
    net,
    store,
    spawn,
    teleport,
    sit,
    stand,
    emote,
    consume,
    pet,
    hands,
    mouse,
    relock,
    interact,
    go,
    disposed: false,
    drive(fn, { keep = false } = {}) { driver = fn || null; seated = Boolean(driver) && keep; if (driver && !keep) stand(); },
    get driving() { return Boolean(driver) && !seated; },
    get leaving() { return leaving; },
    get sitting() { return sitting; },
    onDispose(fn) { cleanups.push(fn); },
    start() {
      presence.join(space);
      engine.start();
      mouse.keep();
      if (mouse.wanted) relock();
      try { if (localStorage.getItem('bullis.debug')) window.__hub = stage; } catch {}
    },
    dispose() {
      stage.disposed = true;
      off = true;
      mouse.lapse(400);
      if (window.__hub === stage) delete window.__hub;
      overlay.close();
      for (const fn of cleanups.splice(0).reverse()) {
        try { fn(); } catch (err) { console.warn(err); }
      }
      engine.dispose();
    },
  };
  return stage;
}

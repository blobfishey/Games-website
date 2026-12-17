import { h, toast } from '../../../js/core/ui.js';
import { sound } from '../../../js/core/sound.js';
import { PI, FONT } from '../build.js';

sound.define('mgpick', (tone) => { tone({ freq: 740, type: 'triangle', dur: 0.07, gain: 0.14 }); tone({ freq: 1180, type: 'triangle', dur: 0.09, gain: 0.12, delay: 0.05 }); });
sound.define('mgbad', (tone, noise) => { tone({ freq: 170, type: 'sawtooth', dur: 0.2, gain: 0.12, slideTo: 90 }); noise({ dur: 0.12, gain: 0.1, filterFrom: 900, filterTo: 200 }); });
sound.define('mghop', (tone) => tone({ freq: 320, type: 'sine', dur: 0.16, gain: 0.14, slideTo: 720 }));
sound.define('mgclack', (tone, noise, gain = 0.2) => { noise({ dur: 0.025, gain, filterFrom: 6000, filterTo: 1500 }); tone({ freq: 420, type: 'square', dur: 0.03, gain: gain * 0.4 }); });
sound.define('mgthunk', (tone, noise) => { noise({ dur: 0.05, gain: 0.22, filterFrom: 1800, filterTo: 200 }); tone({ freq: 140, type: 'sine', dur: 0.09, gain: 0.2 }); });
sound.define('mggoal', (tone) => [523, 659, 784].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.14, gain: 0.16, delay: i * 0.07 })));

const KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter', 'KeyE', 'KeyR', 'Escape', 'ShiftLeft', 'ShiftRight']);

export const readBest = (id) => { try { return Math.max(0, Number(localStorage.getItem(`bullis.mini.${id}`)) || 0); } catch { return 0; } };
export const writeBest = (id, value) => { try { localStorage.setItem(`bullis.mini.${id}`, String(value)); } catch {} };

export function screenView(T, center, ry, w, h, distance) {
  const normal = new T.Vector3(Math.sin(ry), 0, Math.cos(ry));
  const at = center.clone().addScaledVector(normal, distance);
  return (aspect) => {
    const tan = Math.max((h / 2) * 1.3, (w / 2) * 1.06 / aspect) / distance;
    return { at, look: center, fov: Math.atan(tan) * 360 / PI };
  };
}

export function createMini(ctx) {
  const { T, stage } = ctx;
  const { camera, canvas } = stage.engine;
  const host = canvas.parentElement;
  const ray = new T.Raycaster();
  const point = new T.Vector2();
  const aim = new T.Object3D();
  let now = null;

  function stop(quiet = false) {
    if (!now) return;
    const was = now;
    now = null;
    window.removeEventListener('keydown', was.down, true);
    window.removeEventListener('keyup', was.up, true);
    window.removeEventListener('blur', was.blur);
    was.layer.remove();
    host.classList.remove('hub-mini');
    camera.fov = camera.aspect < 1 ? 84 : 72;
    camera.updateProjectionMatrix();
    stage.drive(null);
    stage.controls.clear();
    stage.relock();
    try { was.game.stop?.(); } catch (err) { console.warn('mini game', err); }
    if (!quiet) sound.play('click');
  }

  function play(game) {
    if (now || stage.disposed || stage.driving) return;
    if (ctx.room_().countdown) { toast('The round is about to start!', 'info'); return; }
    stage.controls.unlock();
    stage.controls.clear();

    const score = h('b.mg-score');
    const best = h('span.mg-best');
    const note = h('div.mg-note');
    const buttons = h('div.mg-buttons');
    const bar = h('div.mg-bar',
      h('div.mg-title', game.title),
      h('div.mg-scores', score, best),
      h('button.btn.btn-sm.hub-btn', { type: 'button', onclick: () => stop() }, '✕ Stop'));
    const pad = h('div.mg-pad');
    const help = h('div.mg-help', stage.engine.touch ? game.help.touch : game.help.keys);
    const layer = h('div.mg-layer', pad, bar, note, help, buttons);
    host.append(layer);
    host.classList.add('hub-mini');

    const keys = new Set();
    let noteKey = '';
    const api = {
      keys,
      note,
      score(text, top) {
        if (score.textContent !== text) score.textContent = text;
        const line = top == null ? '' : `Best ${top}`;
        if (best.textContent !== line) best.textContent = line;
      },
      say(title = '', sub = '', action = '') {
        const k = `${title}|${sub}|${action}`;
        if (k === noteKey) return;
        noteKey = k;
        note.replaceChildren();
        note.hidden = !title;
        if (!title) return;
        note.append(h('h3', title), sub && h('p', sub), action && h('button.btn.btn-go', { type: 'button', onclick: (e) => { e.currentTarget.blur(); game.press?.('Enter'); } }, action));
      },
      button(label, code) {
        const el = h('button.mg-btn', {
          type: 'button',
          onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); sound.wake(); keys.add(code); game.press?.(code); },
          onpointerup: () => keys.delete(code),
          onpointercancel: () => keys.delete(code),
          onpointerleave: () => keys.delete(code),
        }, label);
        buttons.append(el);
        return el;
      },
      hit(e, mesh) {
        const box = canvas.getBoundingClientRect();
        point.set(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
        ray.setFromCamera(point, camera);
        return ray.intersectObject(mesh, false)[0] || null;
      },
      stop,
    };
    note.hidden = true;

    const typing = (t) => Boolean(t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]'));
    const down = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !KEYS.has(e.code) || stage.overlay.blocked()) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') { stop(); return; }
      keys.add(e.code);
      if (!e.repeat) game.press?.(e.code);
    };
    const up = (e) => keys.delete(e.code);
    const blur = () => keys.clear();
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', blur);

    let held = false;
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); sound.wake(); held = true; try { pad.setPointerCapture(e.pointerId); } catch {} game.pointer?.('down', e); });
    pad.addEventListener('pointermove', (e) => { if (held || e.pointerType === 'mouse') game.pointer?.(held ? 'drag' : 'hover', e); });
    pad.addEventListener('pointerleave', () => game.leave?.());
    for (const name of ['pointerup', 'pointercancel']) pad.addEventListener(name, (e) => { held = false; game.pointer?.('up', e); });

    now = { game, layer, down, up, blur };
    stage.drive((dt, time) => {
      if (!now) return;
      if (ctx.room_().countdown) { stop(true); toast('The round is starting. Game saved for later!', 'info', 2600); return; }
      if (stage.overlay.blocked()) { keys.clear(); return; }
      const view = game.view(camera.aspect);
      camera.position.copy(view.at);
      aim.position.copy(view.at);
      aim.up.set(0, 1, 0);
      camera.lookAt(view.look);
      if (Math.abs(camera.fov - view.fov) > 0.01) { camera.fov = view.fov; camera.updateProjectionMatrix(); }
      game.update(Math.min(dt, 0.05), time);
    }, { keep: true });
    game.start(api);
    sound.play('join');
  }

  stage.onDispose(() => stop(true));
  return { play, stop, get active() { return now?.game || null; } };
}

export function screenCanvas(T, pw, ph) {
  const canvas = document.createElement('canvas');
  canvas.width = pw;
  canvas.height = ph;
  const g = canvas.getContext('2d');
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = T.LinearFilter;
  return { canvas, g, tex, w: pw, h: ph, font: (size, weight = 700) => `${weight} ${size}px ${FONT}` };
}

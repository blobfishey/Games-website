import * as T from '/vendor/three/three.module.js';
import { disposeTree } from './kit.js';

export function createEngine(host, { onFail = null } = {}) {
  const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
  const renderer = new T.WebGLRenderer({ antialias: !touch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch ? 1.25 : 1.5));
  const canvas = renderer.domElement;
  canvas.className = 'hub-canvas';
  host.append(canvas);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(72, 1, 0.08, 90);
  camera.rotation.order = 'YXZ';
  const updates = new Set();
  let raf = 0; let last = 0; let time = 0; let errors = 0; let dead = false;

  const resize = () => {
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 84 : 72;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  const lost = (e) => { e.preventDefault(); if (!dead && onFail) onFail(new Error('WebGL context lost')); };
  canvas.addEventListener('webglcontextlost', lost);

  const engine = {
    T,
    renderer,
    scene,
    camera,
    canvas,
    touch,
    paused: false,
    onUpdate(fn) { updates.add(fn); return () => updates.delete(fn); },
    step(dt) {
      time += dt;
      for (const fn of updates) fn(dt, time);
      if (!engine.paused) renderer.render(scene, camera);
    },
    start() {
      const frame = (now) => {
        if (dead) return;
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        try {
          engine.step(dt);
          errors = 0;
        } catch (err) {
          console.error(err);
          if (++errors > 20) { cancelAnimationFrame(raf); if (onFail) onFail(err); }
        }
      };
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    dispose() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      updates.clear();
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
  return engine;
}

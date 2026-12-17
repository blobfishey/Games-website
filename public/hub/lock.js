const NEEDS_CURSOR = '#modal-root > *, .advent, .update-overlay, .ban-screen';

let timer = null;
let watch = null;
let wanted = false;

const stopTimers = () => {
  clearTimeout(timer);
  clearInterval(watch);
  timer = null;
  watch = null;
};

export const mouse = {
  get el() { return document.documentElement; },
  get wanted() { return wanted; },
  held: () => document.pointerLockElement === document.documentElement,
  request() {
    const el = document.documentElement;
    if (mouse.held() || !el.requestPointerLock) return;
    try { el.requestPointerLock()?.catch?.(() => {}); } catch {}
  },
  release() {
    stopTimers();
    if (mouse.held()) document.exitPointerLock();
  },
  keep: stopTimers,
  lapse(ms) {
    stopTimers();
    timer = setTimeout(() => mouse.release(), ms);
    watch = setInterval(() => {
      if (mouse.held() && document.querySelector(NEEDS_CURSOR)) mouse.release();
    }, 100);
  },
};

document.addEventListener('pointerlockchange', () => { if (mouse.held()) wanted = true; });

const WATCHDOG_MS = 20000;
const BACK = 'linear-gradient(180deg, #060f1c 0%, #0a2220 55%, #0d3023 100%)';
const LINES = ['Hanging the lights…', 'Warming the cocoa…', 'Wrapping the presents…', 'Stoking the fire…', 'Dusting off the snow…', 'Polishing the ornaments…'];
const BULBS = ['#ff5a5a', '#ffc94d', '#5ad07a', '#5aa9ff', '#ff8fd0'];
let el = null;
let timer = 0;
let gone = 0;
let styled = false;
let cycle = 0;

const classicPicked = () => { try { return localStorage.getItem('bullis.classic') === '1'; } catch { return false; } };
export const roomPath = (path = location.pathname) => /^\/room\/[A-Za-z]{4}\/?$/.test(path);

const CSS = [
  '@keyframes hubLoadSnow{0%{transform:translate3d(0,-8vh,0)}100%{transform:translate3d(var(--dx),108vh,0)}}',
  '@keyframes hubLoadTwinkle{0%,100%{opacity:1}50%{opacity:.3}}',
  '@keyframes hubLoadSway{0%,100%{transform:rotate(-1.5deg)}50%{transform:rotate(1.5deg)}}',
  '@keyframes hubLoadStar{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}',
  '@keyframes hubLoadDot{0%,80%,100%{opacity:.2}40%{opacity:1}}',
  '@keyframes hubLoadLine{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}',
  '.hub-loader .hub-load-snow{position:absolute;inset:0;overflow:hidden;pointer-events:none}',
  '.hub-loader .hub-load-snow i{position:absolute;top:0;border-radius:50%;background:#e8f1ff;will-change:transform;animation:hubLoadSnow linear infinite}',
  '.hub-loader .hub-load-lights{position:absolute;left:0;right:0;top:0;height:64px;pointer-events:none}',
  '.hub-loader .hub-load-lights svg{position:absolute;left:0;top:0;width:100%;height:40px}',
  '.hub-loader .hub-load-bulb{position:absolute;width:9px;height:13px;margin-left:-4.5px;border-radius:50% 50% 50% 50%/40% 40% 60% 60%;background:var(--c);box-shadow:0 0 10px 1px var(--c);animation:hubLoadTwinkle 1.6s ease-in-out infinite}',
  '.hub-loader .hub-load-bulb::before{content:"";position:absolute;left:50%;top:-4px;width:5px;height:5px;margin-left:-2.5px;border-radius:1px;background:#0a1410}',
  '.hub-loader .hub-load-tree{position:relative;width:132px;height:156px;transform-origin:50% 100%;animation:hubLoadSway 3.4s ease-in-out infinite}',
  '.hub-loader .hub-load-tree svg{display:block;width:100%;height:100%;overflow:visible}',
  '.hub-loader .hub-load-star{transform-box:fill-box;transform-origin:center;animation:hubLoadStar 1.4s ease-in-out infinite}',
  '.hub-loader .hub-load-orn{animation:hubLoadTwinkle 1.8s ease-in-out infinite}',
  '.hub-loader .hub-load-text{color:#ffe7b8;text-shadow:0 2px 10px rgba(0,0,0,.5)}',
  '.hub-loader .hub-load-sub{min-height:1.4em;font-size:15px;font-weight:600;color:#d9b774;opacity:.9}',
  '.hub-loader .hub-load-sub span{display:inline-block;animation:hubLoadLine .5s ease-out}',
  '.hub-loader .hub-load-dots span{animation:hubLoadDot 1.2s infinite;display:inline-block}',
  '.hub-loader .hub-load-dots span:nth-child(2){animation-delay:.2s}',
  '.hub-loader .hub-load-dots span:nth-child(3){animation-delay:.4s}',
  '@media (prefers-reduced-motion:reduce){.hub-loader .hub-load-snow i,.hub-loader .hub-load-bulb,.hub-loader .hub-load-tree,.hub-loader .hub-load-star,.hub-loader .hub-load-orn,.hub-loader .hub-load-sub span,.hub-loader .hub-load-dots span{animation:none}.hub-loader .hub-load-snow i{transform:translate3d(0,var(--y),0)}}',
].join('');

const TREE = '<svg viewBox="0 0 132 156" aria-hidden="true">'
  + '<rect x="58" y="136" width="16" height="16" rx="2" fill="#5a3a22"/>'
  + '<polygon points="66,34 118,92 14,92" fill="#1c6a43"/>'
  + '<polygon points="66,12 112,64 20,64" fill="#228050"/>'
  + '<polygon points="66,70 126,138 6,138" fill="#165a38"/>'
  + '<path d="M26 86 Q66 106 106 86" fill="none" stroke="#e8c15a" stroke-width="2.5" stroke-linecap="round"/>'
  + '<path d="M34 58 Q66 74 98 58" fill="none" stroke="#e8c15a" stroke-width="2.5" stroke-linecap="round"/>'
  + '<path d="M18 128 Q66 152 114 128" fill="none" stroke="#e8c15a" stroke-width="2.5" stroke-linecap="round"/>'
  + '<polygon class="hub-load-star" points="66,-8 70,3 82,3 72,10 76,22 66,15 56,22 60,10 50,3 62,3" fill="#ffd45a"/>'
  + '<circle class="hub-load-orn" cx="48" cy="80" r="5" fill="#ff5a5a"/>'
  + '<circle class="hub-load-orn" cx="86" cy="76" r="5" fill="#5aa9ff" style="animation-delay:.4s"/>'
  + '<circle class="hub-load-orn" cx="66" cy="50" r="4.5" fill="#ffc94d" style="animation-delay:.8s"/>'
  + '<circle class="hub-load-orn" cx="40" cy="116" r="5" fill="#ff8fd0" style="animation-delay:1.2s"/>'
  + '<circle class="hub-load-orn" cx="92" cy="120" r="5" fill="#ff5a5a" style="animation-delay:.2s"/>'
  + '<circle class="hub-load-orn" cx="66" cy="104" r="5" fill="#5ad07a" style="animation-delay:.6s"/>'
  + '</svg>';

function paint() {
  if (styled) return;
  styled = true;
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.append(css);
}

function snow() {
  const box = document.createElement('div');
  box.className = 'hub-load-snow';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 44; i++) {
    const f = document.createElement('i');
    const size = 2 + Math.random() * 3.5;
    const dur = 7 + Math.random() * 7;
    f.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;opacity:${(0.35 + Math.random() * 0.45).toFixed(2)};--dx:${(Math.random() * 60 - 30).toFixed(0)}px;--y:${(Math.random() * 100).toFixed(0)}vh;animation-duration:${dur.toFixed(1)}s;animation-delay:-${(Math.random() * dur).toFixed(1)}s`;
    box.append(f);
  }
  return box;
}

function lights() {
  const box = document.createElement('div');
  box.className = 'hub-load-lights';
  box.setAttribute('aria-hidden', 'true');
  const swags = 4;
  const per = 6;
  let d = 'M0 0';
  for (let k = 0; k < swags; k++) d += ` Q${25 * k + 12.5} 32 ${25 * (k + 1)} 0`;
  box.innerHTML = `<svg viewBox="0 0 100 40" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="#2a4a3a" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
  for (let k = 0; k < swags; k++) {
    for (let j = 0; j < per; j++) {
      const f = (j + 0.5) / per;
      const b = document.createElement('span');
      b.className = 'hub-load-bulb';
      b.style.cssText = `left:${(25 * (k + f)).toFixed(2)}%;top:${(64 * f * (1 - f)).toFixed(1)}px;--c:${BULBS[(k * per + j) % BULBS.length]};animation-delay:-${((k * per + j) * 0.37 % 1.6).toFixed(2)}s`;
      box.append(b);
    }
  }
  return box;
}

function build(text) {
  paint();
  const node = document.createElement('div');
  node.className = 'hub-loader';
  node.setAttribute('role', 'status');
  node.setAttribute('aria-live', 'polite');
  Object.assign(node.style, { position: 'fixed', inset: '0', zIndex: '40', background: BACK, color: '#ffe7b8', overflow: 'hidden', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: '12px', textAlign: 'center', fontFamily: 'Fredoka, Nunito, system-ui, sans-serif', fontSize: '22px', fontWeight: '600', transition: 'opacity 0.3s ease-out', opacity: '1' });
  const tree = document.createElement('div');
  tree.className = 'hub-load-tree';
  tree.setAttribute('aria-hidden', 'true');
  tree.innerHTML = TREE;
  const line = document.createElement('div');
  line.className = 'hub-load-text';
  line.append(document.createTextNode(text));
  const dots = document.createElement('span');
  dots.className = 'hub-load-dots';
  for (let i = 0; i < 3; i++) { const d = document.createElement('span'); d.textContent = '.'; dots.append(d); }
  line.append(dots);
  const sub = document.createElement('div');
  sub.className = 'hub-load-sub';
  let at = Math.floor(Math.random() * LINES.length);
  const say = () => { const s = document.createElement('span'); s.textContent = LINES[at++ % LINES.length]; sub.replaceChildren(s); };
  say();
  clearInterval(cycle);
  cycle = setInterval(say, 2200);
  node.append(snow(), lights(), tree, line, sub);
  return node;
}

let saved = null;
let held = false;
let growing = false;

function covered() {
  if (!growing) return;
  growing = false;
  window.dispatchEvent(new Event('bullis:loader-covered'));
}

export const loaderGrowing = () => growing;

function grow(node, r) {
  const box = node.getBoundingClientRect();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    node.style.setProperty('transition', 'opacity 0.25s linear', 'important');
    node.style.opacity = '0';
    void node.offsetWidth;
    node.style.opacity = '1';
    return;
  }
  node.style.transition = 'opacity 0.3s ease-out, clip-path 0.6s cubic-bezier(0.65, 0, 0.25, 1)';
  node.style.clipPath = `inset(${r.top}px ${box.width - r.right}px ${box.height - r.bottom}px ${r.left}px round ${Math.round(r.height / 2)}px)`;
  void node.offsetWidth;
  node.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
  growing = true;
  setTimeout(() => {
    if (node.isConnected) { node.style.clipPath = ''; node.style.transition = 'opacity 0.3s ease-out'; }
    covered();
  }, 650);
}

export function holdLoader() { held = true; }

export function releaseLoader() {
  held = false;
  hideLoader();
}

export function showLoader(text = 'Heading in', { from = null } = {}) {
  clearTimeout(gone);
  gone = 0;
  if (el && el.isConnected) {
    el.style.opacity = '1';
    el.querySelector('.hub-load-text').firstChild.textContent = text;
  } else {
    el = build(text);
    if (saved === null) { saved = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden'; }
    document.body.append(el);
    if (from) grow(el, from);
  }
  clearTimeout(timer);
  timer = setTimeout(() => { console.warn('The loading screen timed out.'); hideLoader(true); }, WATCHDOG_MS);
}

export function hideLoader(now = false) {
  if (held && now !== true) return;
  held = false;
  clearTimeout(timer);
  timer = 0;
  const node = el;
  if (!node) return;
  clearTimeout(gone);
  const drop = () => { covered(); gone = 0; if (el === node) { el = null; clearInterval(cycle); cycle = 0; if (saved !== null) { document.documentElement.style.overflow = saved; saved = null; } } node.remove(); };
  if (now) { drop(); return; }
  node.style.opacity = '0';
  node.style.pointerEvents = 'none';
  gone = setTimeout(drop, 360);
}

export function expectRoom() {
  if (!classicPicked()) showLoader();
}

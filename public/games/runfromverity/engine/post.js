// Run from Verity — the camera: Verity's office camera (ambient occlusion, bloom, filmic tone mapping, grain,
// vignette, the fear warp), plus three things for this game: his "hunter" sight (a sick, drained yellow that sees
// a little into the dark), a digital glitch (his jump scares, walking through walls, being sensed), and a tint. And
// 🌈 Fun mode (fun: 1): a brighter, more colourful grade with no deep shadows, and every fade to black a fade to a
// soft pastel instead (the game turns the fear, the red and the glitch off itself: fun.js). And two for the hiders'
// abilities (engine/gear.js): night vision (nv: green, grainy, bright, the lights blooming: the game turns the exposure
// up, no extra lights) and a flashbang's white (blind: one smooth white, never a flicker; blindFun: Fun mode's soft one).

import { Post } from '../../verity/engine/post.js';

export class HuntPost extends Post {
  constructor(T, renderer) {
    super(T, renderer);
    const u = this.comp.uniforms;
    u.hunter = { value: 0 };
    u.glitch = { value: 0 };
    u.tint = { value: new T.Vector3(1, 0.85, 0.2) };
    u.tintAmt = { value: 0 };
    u.fun = { value: 0 };
    u.nv = { value: 0 };
    u.blind = { value: 0 };
    u.blindFun = { value: 0 };
    const fs = this.comp.fragmentShader;
    const a = 'uniform float gamma;';
    const b = 'vec2 uv = 0.5 + c * (1.0 + 0.035 * r2 - 0.02 * fear);';
    const d = 'col = toSRGB(clamp(col, 0.0, 1.0));';
    const e = 'col *= 1.0 - black;';
    if (!fs.includes(a) || !fs.includes(b) || !fs.includes(d) || !fs.includes(e)) return; // the shared shader changed: just go without the extras
    this.comp.fragmentShader = fs
      .replace(a, `${a} uniform float hunter; uniform float glitch; uniform vec3 tint; uniform float tintAmt; uniform float fun; uniform float nv; uniform float blind; uniform float blindFun;`)
      .replace(b, `${b}
          if (glitch > 0.001) {
            float gt = floor(time * 30.0);
            float row = floor(vUv.y * 42.0);
            float jr = fract(sin(row * 91.7 + gt * 13.1) * 43758.5);
            if (jr < glitch * 0.55) uv.x += (fract(sin(row * 12.3 + gt) * 9631.7) - 0.5) * 0.16 * glitch;
            uv.y += (fract(sin(gt * 3.7) * 437.5) - 0.5) * 0.01 * glitch;
          }`)
      .replace('float ca = (chroma + fear * 0.004) * (0.4 + r2 * 4.0);', 'float ca = (chroma + fear * 0.004 + glitch * 0.02) * (0.4 + r2 * 4.0);')
      .replace(d, `if (hunter > 0.001) {
            float hl = dot(col, vec3(0.2126, 0.7152, 0.0722));
            vec3 hv = vec3(hl) * vec3(1.2, 0.93, 0.62) + vec3(0.014, 0.006, 0.0);
            hv = mix(hv, hv * hv * 1.8, 0.35); // harder contrast
            col = mix(col, hv, hunter * 0.6);
          }
          col = mix(col, tint * dot(col, vec3(0.3, 0.55, 0.15)) * 1.6, tintAmt);
          if (fun > 0.001) {
            float fl = dot(col, vec3(0.2126, 0.7152, 0.0722));
            vec3 fc = max(mix(vec3(fl), col, 1.22), vec3(0.0)) * 0.92 + vec3(0.035, 0.03, 0.04);
            col = mix(col, fc, fun);
          }
          if (nv > 0.001) {
            // night vision: one channel, green, with heavy grain, faint scan lines and the round edge of the tubes
            float nl = dot(col, vec3(0.3, 0.59, 0.11));
            float ng = hash(vUv * res * 0.5 + fract(time * 23.1) * 61.0) - 0.5;
            nl = clamp(nl * 1.15 + ng * 0.16 + 0.025, 0.0, 1.0);
            nl *= 0.93 + 0.07 * sin(vUv.y * res.y * 1.6);
            vec3 nc = vec3(0.16, 1.0, 0.32) * pow(nl, 0.85) + vec3(0.0, 0.03, 0.0);
            float tube = smoothstep(0.86, 0.5, length((vUv - 0.5) * vec2(res.x / res.y, 1.0) * 1.05));
            col = mix(col, nc * tube, nv);
          }
          ${d}`)
      .replace(e, `col = mix(col * (1.0 - black), mix(col, vec3(1.0, 0.9, 0.96), black), fun);
          col = mix(col, mix(vec3(1.0), vec3(1.0, 0.86, 0.95) + 0.04 * sin(vUv.xyx * 3.0 + time), blindFun), blind);`);
  }

  /** u: { time, exposure, fear, flash, red, black, gamma, hunter, glitch, tintAmt, tint: [r, g, b], nv, blind, blindFun } */
  render(scene, camera, u) {
    const cu = this.comp.uniforms;
    if (cu.hunter) {
      cu.hunter.value = u.hunter || 0;
      cu.glitch.value = u.glitch || 0;
      cu.tintAmt.value = u.tintAmt || 0;
      if (u.tint) cu.tint.value.set(u.tint[0], u.tint[1], u.tint[2]);
      cu.nv.value = u.nv || 0;
      cu.blind.value = u.blind || 0;
      cu.blindFun.value = u.blindFun || 0;
      const fun = u.fun ? 1 : 0;
      if (cu.fun.value !== fun) { cu.fun.value = fun; cu.vignette.value = fun ? 0.3 : 0.85; cu.grain.value = fun ? 0.012 : 0.05; } // (Fun mode: hardly any vignette or grain)
    }
    super.render(scene, camera, u);
  }
}

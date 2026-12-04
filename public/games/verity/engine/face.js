// Verity — his face, as GLSL shared by his ball and every screen in the building.
//
// Matched to the real thing (ThatMob's series): on a lemon-yellow ball, two small black oval eyes with no shine
// in them, set close together above the middle, and one thin, smooth U of a smile that takes up most of the lower
// half, with a tiny upturned tick at each end like a dimple. It changes with his mood: a big grin, a slight
// smile, a poker face, a frown, angry brows, and the creepy one: a wide crescent grin full of gritted teeth.
//
// Face space: p is the face as seen straight on, in units of the ball's radius (−1..1), y up.

export const FACE_GLSL = /* glsl */ `
float vfSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float vfEllipse(vec2 p, vec2 c, vec2 r) { vec2 q = (p - c) / r; return (length(q) - 1.0) * min(r.x, r.y); }
float vfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vfFill(float d, float aa) { return 1.0 - smoothstep(-aa, aa, d); }
/** Distance to a parabola y = c + k (x / w)^2 for |x| <= w (rounded caps at the ends). */
float vfCurve(vec2 p, float c, float k, float w) {
  float x = clamp(p.x, -w, w);
  float y = c + k * (x * x) / (w * w);
  float slope = 2.0 * k * x / (w * w);
  float d = abs(p.y - y) / sqrt(1.0 + slope * slope);
  if (abs(p.x) > w) d = length(vec2(abs(p.x) - w, p.y - (c + k)));
  return d;
}
/**
 * His face at p. Returns (ink, white): black marks, and the white of his teeth.
 * mood: -1 frown .. 0 poker face .. 1 big smile. blink 0..1. look: where his eyes point (-1..1).
 * brow: -1 sad .. 1 angry. open: mouth open (talking) 0..1. grit: 0..1 the gritted-teeth grin.
 */
vec2 verityFace(vec2 p, float mood, float blink, vec2 look, float brow, float open, float grit, float aa) {
  float ink = 0.0; float white = 0.0;
  // eyes: little upright ovals, pure black
  vec2 er = vec2(0.058, 0.12 * (1.0 - 0.9 * blink));
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    ink = max(ink, vfFill(vfEllipse(p, vec2(0.2 * s, 0.18) + look * vec2(0.05, 0.035), er), aa));
  }
  // the smile: one smooth U; flat for a poker face, upside down for a frown
  float m = clamp(mood, -1.0, 1.0);
  float w = m >= 0.0 ? mix(0.42, 0.72, m) : 0.42 + 0.04 * m;
  float k = m >= 0.0 ? 0.38 * m : 0.18 * m;
  float c = m >= 0.0 ? -0.32 - 0.13 * m : -0.32 - 0.06 * m;
  float line = vfFill(vfCurve(p, c, k, w) - 0.026, aa);
  // the little dimple ticks at the ends of a real smile
  float tick = 0.0;
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    vec2 e = vec2(s * w, c + k);
    vec2 t = normalize(vec2(s, 2.0 * k / w));
    vec2 n = vec2(-t.y, t.x);
    tick = max(tick, vfFill(vfSeg(p, e - n * 0.05 + t * 0.006, e + n * 0.05 + t * 0.006) - 0.02, aa));
  }
  line = max(line, tick * smoothstep(0.45, 0.85, m));
  // talking: the smile opens into a dark D
  float yTop = c + k * (p.x * p.x) / (w * w);
  float depth = open * 0.2 * max(0.0, 1.0 - (p.x * p.x) / (w * w));
  float mouth = step(abs(p.x), w) * smoothstep(yTop - depth - aa, yTop - depth + aa, p.y) * (1.0 - smoothstep(yTop - aa, yTop + aa, p.y));
  float normalInk = max(line, mouth * step(0.02, open));
  // the creepy grin: a wide crescent of gritted teeth
  float gw = 0.76;
  float xx = (p.x * p.x) / (gw * gw);
  float yb = -0.48 + 0.43 * xx; // bottom lip
  float yt = -0.19 + 0.14 * xx; // top lip
  float inside = step(abs(p.x), gw) * smoothstep(yb - aa, yb + aa, p.y) * (1.0 - smoothstep(yt - aa, yt + aa, p.y));
  float rim = vfFill(min(vfCurve(p, -0.48, 0.43, gw), vfCurve(p, -0.19, 0.14, gw)) - 0.022, aa);
  float ym = (yt + yb) * 0.5;
  float gap = vfFill(abs(p.y - ym) - 0.012, aa) * inside;
  float cell = abs(fract((p.x + gw) / 0.105) - 0.5) * 0.105;
  float seams = vfFill(cell - 0.011, aa) * inside;
  float gritInk = max(rim, max(gap, seams));
  ink = max(ink, mix(normalInk, gritInk, grit));
  white = inside * (1.0 - max(gap, seams)) * grit;
  // brows: angry slants down to the middle, sad slants up
  if (abs(brow) > 0.01) {
    for (int i = 0; i < 2; i++) {
      float s = i == 0 ? -1.0 : 1.0;
      float db = vfSeg(p, vec2(0.07 * s, 0.37 - brow * 0.07), vec2(0.34 * s, 0.39 + brow * 0.06));
      ink = max(ink, vfFill(db - 0.022, aa) * min(1.0, abs(brow) * 2.0));
    }
  }
  return vec2(ink, white * (1.0 - ink));
}
`;

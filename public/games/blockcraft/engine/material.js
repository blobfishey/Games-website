// Bullis Craft — voxel shader: texture × face shade/AO × max(sunlight × daylight, warm block light) + fog.
// Liquids (sky light + 2 from the mesher) get a gently moving surface and a shimmer.

const VERT = /* glsl */ `
attribute float shade;
attribute vec2 light;
uniform float time;
varying vec2 vUv;
varying float vShade;
varying vec2 vLight;
varying float vDepth;
varying float vLiquid;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vShade = shade;
  vLiquid = step(1.5, light.x);
  vLight = vec2(light.x - vLiquid * 2.0, light.y);
  vec3 p = position;
  vec4 world = modelMatrix * vec4(p, 1.0);
  // Liquid surfaces (their tops sit below a whole block) bob a little.
  if (vLiquid > 0.5 && fract(p.y) > 0.5) {
    world.y += sin(time * 1.6 + world.x * 0.9 + world.z * 0.7) * 0.035 - 0.035;
  }
  vWorld = world.xyz;
  vec4 mv = viewMatrix * world;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform sampler2D map;
uniform float daylight;
uniform float bright;
uniform float alphaTest;
uniform float opacity;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
uniform float time;
varying vec2 vUv;
varying float vShade;
varying vec2 vLight;
varying float vDepth;
varying float vLiquid;
varying vec3 vWorld;
void main() {
  vec4 tex = texture2D(map, vUv);
  if (tex.a < alphaTest) discard;
  if (vLiquid > 0.5) {
    float w = sin(time * 2.1 + vWorld.x * 1.7 + vWorld.z * 1.3) * sin(time * 1.3 - vWorld.z * 2.1 + vWorld.x * 0.6);
    tex.rgb *= 0.93 + 0.1 * w;
  }
  // Minecraft-style falloff: each light level is 80% as bright as the one above it.
  float sky = pow(0.8, 15.0 - vLight.x * 15.0) * daylight;
  float blk = pow(0.8, 15.0 - vLight.y * 15.0);
  // Torch light is warm and a little stronger than moonlight-grey so it reads at night.
  vec3 l = max(vec3(sky), vec3(blk) * vec3(1.18, 0.98, 0.7));
  l = max(l, vec3(0.035));
  l = mix(l, vec3(1.0), bright);
  vec3 c = tex.rgb * vShade * l;
  float f = smoothstep(fogNear, fogFar, vDepth);
  gl_FragColor = vec4(mix(c, fogColor, f), tex.a * opacity);
}`;

/** Shared uniforms so day/night and fog update every chunk material at once. */
export function makeVoxelUniforms(T) {
  return {
    daylight: { value: 1 },
    fogColor: { value: new T.Color(0x8ec5ff) },
    fogNear: { value: 60 },
    fogFar: { value: 170 },
    time: { value: 0 },
  };
}

export function makeVoxelMaterial(T, map, shared, { alphaTest = 0, transparent = false, bright = 0, doubleSide = false, opacity = 1 } = {}) {
  return new T.ShaderMaterial({
    uniforms: {
      map: { value: map },
      daylight: shared.daylight,
      fogColor: shared.fogColor,
      fogNear: shared.fogNear,
      fogFar: shared.fogFar,
      time: shared.time,
      bright: { value: bright },
      alphaTest: { value: alphaTest },
      opacity: { value: opacity },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent,
    depthWrite: !transparent,
    side: doubleSide ? T.DoubleSide : T.FrontSide,
  });
}

/** Brightness (0–1) for lighting simple meshes (players, mobs, held item) from a cell's light. */
export function brightnessAt(world, x, y, z, daylight) {
  const [s, b] = world.lightAt(Math.floor(x), Math.floor(y), Math.floor(z));
  return Math.max(0.12, Math.max(0.8 ** (15 - s) * daylight, 0.8 ** (15 - b)));
}

// Granny — the "camera": HDR render → ambient occlusion (soft contact shadows) → bloom → filmic tone mapping,
// film grain, vignette, lens distortion, chromatic aberration, and a fear effect (desaturate + red pulse + warp)
// when she's close. setQuality() trades these off for slower computers.

const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Post {
  constructor(T, renderer) {
    this.T = T;
    this.r = renderer;
    this.q = { msaa: 4, ao: true, bloom: true };
    const rt = (o = {}) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false, ...o });
    this.rt = rt;
    this.makeSceneRT();
    this.brightRT = rt();
    this.blurA = rt();
    this.blurB = rt();
    this.aoRT = rt();
    this.aoBlur = rt();
    this.aoMat = new T.ShaderMaterial({
      uniforms: {
        tDepth: { value: null }, projInv: { value: new T.Matrix4() }, projY: { value: 1 }, radius: { value: 0.55 }, aspect: { value: 1 },
      },
      vertexShader: FS_VERT,
      fragmentShader: `
        uniform sampler2D tDepth; uniform mat4 projInv; uniform float projY; uniform float radius; uniform float aspect;
        varying vec2 vUv;
        vec3 viewPos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 v = projInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          float d0 = texture2D(tDepth, vUv).x;
          if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
          vec3 P = viewPos(vUv);
          vec3 N = normalize(cross(dFdx(P), dFdy(P)));
          float rs = radius * projY * 0.5 / max(0.2, -P.z); // sample radius in screen units
          float ao = 0.0;
          float rot = hash(gl_FragCoord.xy) * 6.2831;
          const int S = 12;
          for (int i = 0; i < S; i++) {
            float t = (float(i) + 0.5) / float(S);
            float a = rot + float(i) * 2.39996;
            vec2 off = vec2(cos(a) / aspect, sin(a)) * rs * t;
            vec3 V = viewPos(vUv + off) - P;
            float vv = dot(V, V);
            ao += max(0.0, dot(N, V) * inversesqrt(vv + 1e-4) - 0.08) / (1.0 + vv / (radius * radius));
          }
          gl_FragColor = vec4(vec3(clamp(1.0 - ao * 2.2 / float(S), 0.0, 1.0)), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.qScene = new T.Scene();
    this.qScene.add(this.quad);
    this.brightMat = new T.ShaderMaterial({
      uniforms: { t: { value: null }, threshold: { value: 1.6 }, exposure: { value: 1 } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D t; uniform float threshold; uniform float exposure; varying vec2 vUv;
        void main(){ vec3 c = texture2D(t, vUv).rgb * exposure; float l = max(c.r, max(c.g, c.b));
          gl_FragColor = vec4(c * smoothstep(threshold, threshold * 2.5, l), 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.blurMat = new T.ShaderMaterial({
      uniforms: { t: { value: null }, dir: { value: new T.Vector2(1, 0) } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(t, vUv).rgb * 0.227027;
          c += texture2D(t, vUv + dir * 1.3846).rgb * 0.3162162; c += texture2D(t, vUv - dir * 1.3846).rgb * 0.3162162;
          c += texture2D(t, vUv + dir * 3.2307).rgb * 0.0702702; c += texture2D(t, vUv - dir * 3.2307).rgb * 0.0702702;
          gl_FragColor = vec4(c, 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.comp = new T.ShaderMaterial({
      uniforms: {
        tScene: { value: null }, tBloom: { value: null }, tAO: { value: null }, aoAmt: { value: 0 }, res: { value: new T.Vector2(1, 1) }, time: { value: 0 },
        exposure: { value: 1 }, bloom: { value: 0.38 }, grain: { value: 0.05 }, vignette: { value: 0.85 },
        chroma: { value: 0.0015 }, fear: { value: 0 }, flash: { value: 0 }, red: { value: 0 }, black: { value: 0 }, gamma: { value: 1 },
      },
      vertexShader: FS_VERT,
      fragmentShader: `
        uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tAO; uniform float aoAmt; uniform vec2 res; uniform float time;
        uniform float exposure; uniform float bloom; uniform float grain; uniform float vignette; uniform float chroma;
        uniform float fear; uniform float flash; uniform float red; uniform float black; uniform float gamma;
        varying vec2 vUv;
        vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
        void main(){
          vec2 c = vUv - 0.5;
          float r2 = dot(c, c);
          vec2 uv = 0.5 + c * (1.0 + 0.035 * r2 - 0.02 * fear);
          uv += fear * 0.0025 * vec2(sin(time * 7.0 + uv.y * 23.0), cos(time * 5.0 + uv.x * 19.0));
          float ca = (chroma + fear * 0.004) * (0.4 + r2 * 4.0);
          vec3 col;
          col.r = texture2D(tScene, uv + c * ca).r;
          col.g = texture2D(tScene, uv).g;
          col.b = texture2D(tScene, uv - c * ca).b;
          col *= mix(1.0, texture2D(tAO, uv).r, aoAmt);
          col = col * exposure + texture2D(tBloom, uv).rgb * bloom;
          col = aces(col);
          float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(col, vec3(l), fear * 0.6);
          col = mix(col, col * vec3(1.35, 0.7, 0.7), fear * (0.15 + 0.15 * sin(time * 6.5)));
          col = toSRGB(clamp(col, 0.0, 1.0));
          col = pow(col, vec3(1.0 / gamma));
          float v = smoothstep(0.95, 0.2, length(c * vec2(1.0, 0.92)) * (1.0 + fear * 0.7));
          col *= mix(1.0, v, vignette);
          float n = hash(vUv * res + fract(time * 13.7) * 100.0) - 0.5;
          col += n * grain * (1.15 - l);
          col = mix(col, vec3(0.92, 0.95, 1.0), flash);
          col = mix(col, vec3(0.55, 0.0, 0.0), red * (0.6 + 0.4 * (1.0 - length(c) * 1.5)));
          col *= 1.0 - black;
          gl_FragColor = vec4(col, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
  }

  makeSceneRT() {
    const T = this.T;
    if (this.sceneRT) this.sceneRT.dispose();
    this.sceneRT = this.rt({ depthBuffer: true, samples: this.q.msaa });
    this.sceneRT.depthTexture = new T.DepthTexture(4, 4);
    this.sceneRT.depthTexture.type = T.UnsignedIntType;
    if (this.size) this.setSize(...this.size);
  }

  /** { msaa: 0 | 4, ao: bool, bloom: bool } */
  setQuality(q) {
    const msaaChanged = q.msaa !== this.q.msaa;
    this.q = { ...this.q, ...q };
    if (msaaChanged) this.makeSceneRT();
  }

  setSize(w, h, pr) {
    this.size = [w, h, pr];
    const W = Math.max(4, Math.floor(w * pr)); const H = Math.max(4, Math.floor(h * pr));
    this.sceneRT.setSize(W, H);
    this.aoRT.setSize(Math.max(4, Math.floor(W / 2)), Math.max(4, Math.floor(H / 2)));
    this.aoBlur.setSize(Math.max(4, Math.floor(W / 2)), Math.max(4, Math.floor(H / 2)));
    this.aoMat.uniforms.aspect.value = W / H;
    this.aw = Math.floor(W / 2); this.ah = Math.floor(H / 2);
    const bw = Math.max(4, Math.floor(W / 4)); const bh = Math.max(4, Math.floor(H / 4));
    this.brightRT.setSize(bw, bh);
    this.blurA.setSize(bw, bh);
    this.blurB.setSize(bw, bh);
    this.comp.uniforms.res.value.set(W, H);
    this.bw = bw; this.bh = bh;
  }

  /** u: { time, exposure, fear, flash, red, black, gamma } */
  render(scene, camera, u) {
    const r = this.r;
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);
    // ambient occlusion from the depth buffer (half resolution, then blurred)
    if (this.q.ao) {
      const am = this.aoMat.uniforms;
      am.tDepth.value = this.sceneRT.depthTexture;
      am.projInv.value.copy(camera.projectionMatrixInverse);
      am.projY.value = camera.projectionMatrix.elements[5];
      this.quad.material = this.aoMat;
      r.setRenderTarget(this.aoRT);
      r.render(this.qScene, this.cam);
      this.quad.material = this.blurMat;
      this.blurMat.uniforms.t.value = this.aoRT.texture;
      this.blurMat.uniforms.dir.value.set(1 / this.aw, 0);
      r.setRenderTarget(this.aoBlur);
      r.render(this.qScene, this.cam);
      this.blurMat.uniforms.t.value = this.aoBlur.texture;
      this.blurMat.uniforms.dir.value.set(0, 1 / this.ah);
      r.setRenderTarget(this.aoRT);
      r.render(this.qScene, this.cam);
    }
    if (this.q.bloom) {
      this.quad.material = this.brightMat;
      this.brightMat.uniforms.t.value = this.sceneRT.texture;
      this.brightMat.uniforms.exposure.value = u.exposure;
      r.setRenderTarget(this.brightRT);
      r.render(this.qScene, this.cam);
      this.quad.material = this.blurMat;
      let src = this.brightRT;
      for (let i = 0; i < 2; i++) {
        this.blurMat.uniforms.t.value = src.texture;
        this.blurMat.uniforms.dir.value.set((1 + i) / this.bw, 0);
        r.setRenderTarget(this.blurA);
        r.render(this.qScene, this.cam);
        this.blurMat.uniforms.t.value = this.blurA.texture;
        this.blurMat.uniforms.dir.value.set(0, (1 + i) / this.bh);
        r.setRenderTarget(this.blurB);
        r.render(this.qScene, this.cam);
        src = this.blurB;
      }
    }
    const cu = this.comp.uniforms;
    cu.tScene.value = this.sceneRT.texture;
    cu.tBloom.value = this.blurB.texture;
    cu.tAO.value = this.aoRT.texture;
    cu.aoAmt.value = this.q.ao ? 0.85 : 0;
    cu.bloom.value = this.q.bloom ? 0.38 : 0;
    cu.time.value = u.time;
    cu.exposure.value = u.exposure;
    cu.fear.value = u.fear;
    cu.flash.value = u.flash;
    cu.red.value = u.red;
    cu.black.value = u.black;
    cu.gamma.value = u.gamma;
    this.quad.material = this.comp;
    r.setRenderTarget(null);
    r.render(this.qScene, this.cam);
  }

  dispose() {
    [this.sceneRT, this.brightRT, this.blurA, this.blurB, this.aoRT, this.aoBlur].forEach((t) => t.dispose());
    [this.brightMat, this.blurMat, this.comp, this.aoMat].forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}

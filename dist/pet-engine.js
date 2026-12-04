var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// vendor/kit/rig.js
var rig_exports = {};
__export(rig_exports, {
  createRig: () => createRig
});
function shader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function createRig(canvas, model) {
  const attrs = { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true };
  const gl = canvas.getContext("webgl2", attrs) || canvas.getContext("webgl", attrs);
  if (!gl) throw new Error("webgl unavailable");
  const pot = (n) => (n & n - 1) === 0;
  const gl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
  const canMip = (src) => gl2 || pot(src.width) && pot(src.height);
  const defs = model.deformers;
  let view = model.view;
  const textures = /* @__PURE__ */ new Map(), sources = /* @__PURE__ */ new Map();
  function upload(key, src) {
    if (disposed) return null;
    sources.set(key, src);
    let t = textures.get(key);
    if (!t) {
      t = gl.createTexture();
      textures.set(key, t);
    }
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const mip = canMip(src);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  const chainOf = (id) => {
    const c = [];
    for (let d = id; d; d = defs[d].parent) c.push(d);
    return c;
  };
  let prog, loc, meshes = [];
  let shaders = [];
  function buildGL() {
    shaders = [shader(gl, gl.VERTEX_SHADER, VS), shader(gl, gl.FRAGMENT_SHADER, FS)];
    prog = gl.createProgram();
    for (const s of shaders) gl.attachShader(prog, s);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    loc = {
      aPos: gl.getAttribLocation(prog, "aPos"),
      aUv: gl.getAttribLocation(prog, "aUv"),
      uView: gl.getUniformLocation(prog, "uView"),
      uTex: gl.getUniformLocation(prog, "uTex"),
      uAlpha: gl.getUniformLocation(prog, "uAlpha"),
      uTint: gl.getUniformLocation(prog, "uTint"),
      uTex2: gl.getUniformLocation(prog, "uTex2"),
      uMix: gl.getUniformLocation(prog, "uMix")
    };
    meshes = model.parts.map((p) => {
      const [nx, ny] = p.grid || [6, 6];
      const [x, y, w, h] = p.box;
      const [u0, v0, u1, v1] = p.uvBox || [0, 0, 1, 1];
      const rest = new Float32Array((nx + 1) * (ny + 1) * 2), uv = new Float32Array(rest.length);
      let k = 0;
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        rest[k] = x + w * i / nx;
        rest[k + 1] = y + h * j / ny;
        uv[k] = u0 + (u1 - u0) * i / nx;
        uv[k + 1] = v0 + (v1 - v0) * j / ny;
        k += 2;
      }
      const idx = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      const pos = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pos);
      gl.bufferData(gl.ARRAY_BUFFER, rest.byteLength, gl.DYNAMIC_DRAW);
      const uvb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvb);
      gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      return { part: p, rest, out: new Float32Array(rest.length), pos, uvb, ib, count: idx.length };
    });
    meshes.forEach((m) => {
      m.chain = chainOf(m.part.parent);
    });
    gl.enableVertexAttribArray(loc.aPos);
    gl.enableVertexAttribArray(loc.aUv);
  }
  let lost = false;
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    lost = true;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    if (disposed) return;
    lost = false;
    textures.clear();
    buildGL();
    for (const [key, src] of sources) upload(key, src);
  });
  buildGL();
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    lost = true;
    try {
      for (const t of textures.values()) gl.deleteTexture(t);
      for (const m of meshes) {
        gl.deleteBuffer(m.pos);
        gl.deleteBuffer(m.uvb);
        gl.deleteBuffer(m.ib);
      }
      if (prog) gl.deleteProgram(prog);
      for (const s of shaders) gl.deleteShader(s);
    } finally {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }
  function applyChain(chain, st, x, y) {
    for (const id of chain) {
      const d = defs[id], s = st[id];
      if (!s) continue;
      if (d.kind === "rot") {
        const [px, py] = d.pivot, a = (s.a || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
        const sx = s.sx ?? s.s ?? 1, sy = s.sy ?? s.s ?? 1;
        const lx = (x - px) * sx, ly = (y - py) * sy;
        x = px + (s.tx || 0) + lx * c - ly * sn;
        y = py + (s.ty || 0) + lx * sn + ly * c;
      } else if (d.kind === "warp" && s.fn) {
        const [x0, y0, x1, y1] = d.rect;
        const u = Math.min(1, Math.max(0, (x - x0) / (x1 - x0))), v = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
        const r = s.fn(u, v, x, y);
        x += r[0];
        y += r[1];
      }
    }
    return [x, y];
  }
  function render(st, opts = {}) {
    if (lost || gl.isContextLost()) return;
    const W = canvas.width, H = canvas.height;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(loc.uView, view[0], view[1], 1 / (view[2] - view[0]), 1 / (view[3] - view[1]));
    gl.uniform1i(loc.uTex, 0);
    gl.uniform1i(loc.uTex2, 1);
    const mixK = Math.min(1, Math.max(0, st.mix || 0));
    const order = meshes.filter((m) => !(opts.hidden && opts.hidden[m.part.id])).map((m) => ({ m, z: st.z?.[m.part.id] ?? m.part.z })).sort((a, b) => a.z - b.z);
    for (const { m } of order) {
      const p = m.part, alpha = st.alpha?.[p.id] ?? p.alpha ?? 1;
      const tex = textures.get(p.tex);
      if (!tex || alpha <= 1e-3) continue;
      for (let i = 0; i < m.rest.length; i += 2) {
        const q = applyChain(m.chain, st, m.rest[i], m.rest[i + 1]);
        m.out[i] = q[0];
        m.out[i + 1] = q[1];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pos);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.out);
      gl.vertexAttribPointer(loc.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.uvb);
      gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      const tex2 = mixK > 0 ? textures.get(p.tex + "@mix") : null;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex2 || tex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1f(loc.uMix, tex2 ? mixK : 0);
      gl.uniform1f(loc.uAlpha, alpha);
      const tint = st.tint?.[p.id];
      gl.uniform4f(loc.uTint, ...tint || [1, 1, 1, 0]);
      if (p.blend === "multiply") gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
      if (p.blend === "multiply") gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
  }
  return {
    gl,
    upload,
    render,
    dispose,
    /** Where a rest point lands this frame (for overlays and hit tests). */
    point(deformer, st, x, y) {
      return applyChain(chainOf(deformer), st, x, y);
    },
    setView(v) {
      view = v;
    },
    get view() {
      return view;
    }
  };
}
var VS, FS;
var init_rig = __esm({
  "vendor/kit/rig.js"() {
    VS = `
attribute vec2 aPos; attribute vec2 aUv;
uniform vec4 uView; // x0, y0, 1/w, 1/h
varying vec2 vUv;
void main() {
  vec2 n = (aPos - uView.xy) * uView.zw;
  gl_Position = vec4(n.x * 2.0 - 1.0, 1.0 - n.y * 2.0, 0.0, 1.0);
  vUv = aUv;
}`;
    FS = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uTex2;
uniform float uMix;
uniform float uAlpha;
uniform vec4 uTint; // rgb multiply, a = mix toward it
void main() {
  vec4 c = mix(texture2D(uTex, vUv), texture2D(uTex2, vUv), uMix);
  c.rgb = mix(c.rgb, c.rgb * uTint.rgb, uTint.a);
  gl_FragColor = c * uAlpha;
}`;
  }
});

// vendor/kit/body.js
init_rig();
var f = (n) => Math.round(n * 10) / 10;
var clamp = (v, a, b) => Math.max(a, Math.min(b, v));
var lerp = (a, b, k) => a + (b - a) * k;
var rnd = (a, b) => a + Math.random() * (b - a);
var ease = (rate, dt) => 1 - Math.exp(-rate * dt);
var smooth = (k) => k * k * (3 - 2 * k);
var envelope = (k, a, b) => smooth(clamp(k / a, 0, 1)) * (1 - smooth(clamp((k - b) / (1 - b), 0, 1)));
var HIPS = [[104, 212], [150, 212]];
var LEG_W = 30;
var FOOT_Y = 256 - LEG_W / 2;
var STAND = HIPS.map((h) => [h[0], h[1], h[0], FOOT_Y]);
var DROP = "M0 -9C4 -3 6 0 6 3.5A6 6 0 0 1 -6 3.5C-6 0 -4 -3 0 -9Z";
function heartD(cx, cy, s) {
  const p = (x, y) => `${f(cx + x * s)} ${f(cy + y * s)}`;
  return `M${p(0, 14)}C${p(-7, 8)} ${p(-19, 1)} ${p(-19, -6)}C${p(-19, -15)} ${p(-8, -18)} ${p(0, -9)}C${p(8, -18)} ${p(19, -15)} ${p(19, -6)}C${p(19, 1)} ${p(7, 8)} ${p(0, 14)}Z`;
}
var ring = (o) => ({ shape: "ring", rx: 16, ry: 16, ...o });
var yawn = (t) => {
  const p = t % 4.2 / 1.6;
  return p < 1 ? Math.sin(Math.PI * p) ** 2 : 0;
};
var FACES = {
  neutral: { label: "平静", kao: "(0 0", f: () => ({ gap: [50, 50], eyes: [ring(), ring()] }) },
  happy: { label: "开心", kao: "(^ ^", f: () => ({ gap: [58, 58], eyes: [{ shape: "up" }, { shape: "up" }], blush: 0.45 }) },
  wink: { label: "眨眼", kao: "(0 ^", f: () => ({ gap: [56, 52], eyes: [ring(), { shape: "up" }] }) },
  love: { label: "喜欢", kao: "(♡ ♡", f: (t) => {
    const s = 0.8 + 0.08 * Math.sin(t * 9);
    return { gap: [56, 56], eyes: [{ shape: "heart", s, sw: 8 }, { shape: "heart", s, sw: 8 }], blush: 0.7, emit: "heart" };
  } },
  shy: { label: "害羞", kao: "(o o *", f: () => ({ gap: [40, 40], eyes: [ring({ rx: 13, ry: 12, dx: -3, dy: 5 }), ring({ rx: 13, ry: 12, dx: -3, dy: 5 })], blush: 1, lookLock: true }) },
  surprised: { label: "惊讶", kao: "(O O", f: () => ({ gap: [62, 62], eyes: [ring({ rx: 20, ry: 21 }), ring({ rx: 20, ry: 21 })], bang: true }) },
  angry: { label: "生气", kao: "(ò ó", f: () => ({ gap: [36, 36], eyes: [ring({ ry: 11, dy: 4 }), ring({ ry: 11, dy: 4 })], brows: "angry", anger: true, shake: true }) },
  sad: { label: "难过", kao: "(ó ò", f: () => ({ gap: [34, 40], eyes: [ring({ ry: 14, dy: 4 }), ring({ ry: 14, dy: 4 })], brows: "sad", emit: "tear" }) },
  // a yawn narrows the eyes without squeezing them to a slit
  sleepy: { label: "犯困", kao: "(- -", f: (t) => {
    const y = yawn(t);
    return { gap: [50 + 14 * y, 50 + 14 * y], eyes: [{ shape: "lid", ry: 10 - 5 * y }, { shape: "lid", ry: 10 - 5 * y }] };
  } },
  sleep: { label: "睡着", kao: "(u u", f: (t) => {
    const b = 40 + 6 * Math.sin(t * 1.7);
    return { gap: [b, b], eyes: [{ shape: "down" }, { shape: "down" }], emit: "z" };
  } },
  dizzy: { label: "晕乎", kao: "(@ @", f: (t) => ({ gap: [54 + 5 * Math.sin(t * 5), 48], eyes: [{ shape: "spiral", rot: t * 7 }, { shape: "spiral", rot: t * 7 + 1.4 }], orbit: true }) },
  dragged: { label: "被拎起", kao: "(> <", f: (t) => {
    const g = 55 + 3 * Math.sin(t * 22);
    return { gap: [g, g], eyes: [{ shape: "gt" }, { shape: "lt" }], sweat: true };
  } },
  // seated eyes rest open; once drowse passes .7 they are the closed sleep sprite (the shape swap hides under a blink)
  content: { label: "惬意", f: (t, p) => {
    const d = p ? p.drowse : 0;
    const e = d > 0.7 ? { shape: "down" } : { shape: "lid", ry: 13.5 - 10 * d };
    return { gap: [46, 46], eyes: [e, { ...e }] };
  } },
  waking: { label: "醒来", f: (t, p) => {
    const mt = p ? p.modeT : 1;
    const k = clamp(mt / 0.5, 0, 1), y = mt > 0.5 ? Math.sin(clamp((mt - 0.5) / 0.9, 0, 1) * Math.PI) : 0;
    const r = Math.max(0, 10 * k * (1 - 0.7 * y));
    return { gap: [50 + 12 * y, 50 + 12 * y], eyes: [{ shape: "lid", ry: r }, { shape: "lid", ry: r }] };
  } },
  squeeze: { label: "回神", f: () => ({ gap: [44, 44], eyes: [{ shape: "lid", ry: 0 }, { shape: "lid", ry: 0 }] }) },
  listening: { label: "倾听", f: () => ({ gap: [44, 44], eyes: [ring({ rx: 17, ry: 18, dy: -1 }), ring({ rx: 17, ry: 18, dy: -1 })], listen: true }) },
  thinking: { label: "思考", f: (t) => ({ gap: [46, 46], eyes: [ring({ rx: 14, ry: 15, dx: 3, dy: -4 }), ring({ rx: 14, ry: 15, dx: 3, dy: -4 })], think: true }) },
  run: { label: "冲刺", f: (t) => {
    const g = 55 + 4 * Math.sin(t * 16);
    return { gap: [g, g], eyes: [ring(), ring()], sweat: true };
  } },
  smug: { label: "得意", kao: "(¬ ¬", f: () => ({ gap: [52, 46], eyes: [{ shape: "lid", ry: 8, dx: 4 }, { shape: "lid", ry: 8, dx: 4 }], blush: 0.25 }) },
  // `lookAt` holds the gaze (and with it a figure's head) on a point, here away from whoever is there
  pout: { label: "嘟嘴", kao: "(o o 3", f: () => ({ gap: [28, 28], eyes: [ring({ rx: 14, ry: 13 }), ring({ rx: 14, ry: 13 })], blush: 0.6, lookAt: [-5, -1] }) },
  worried: { label: "担心", kao: "(ó ò ;", f: () => ({ gap: [40, 44], eyes: [ring({ ry: 17, dy: 2 }), ring({ ry: 17, dy: 2 })], brows: "sad", sweat: true }) },
  determined: { label: "认真", kao: "(ò ó", f: () => ({ gap: [42, 42], eyes: [ring({ ry: 13, dy: 1 }), ring({ ry: 13, dy: 1 })], brows: "angry" }) },
  flustered: { label: "慌张", kao: "(> <;", f: (t) => ({ gap: [50 + 3 * Math.sin(t * 22), 48], eyes: [{ shape: "gt" }, { shape: "lt" }], blush: 1, sweat: true }) },
  // `wide`: eyes wider than open (a figure with drawn eyes may use its surprised ones)
  scared: { label: "害怕", kao: "(O O;", f: () => ({ gap: [38, 38], eyes: [ring({ rx: 18, ry: 19 }), ring({ rx: 18, ry: 19 })], brows: "sad", wide: true, shake: true, sweat: true }) },
  excited: { label: "期待", kao: "(☆ ☆", f: () => ({ gap: [60, 60], eyes: [ring({ rx: 18, ry: 19, dy: -1 }), ring({ rx: 18, ry: 19, dy: -1 })], sparkle: true, blush: 0.4 }) },
  cry: { label: "大哭", kao: "(T T", f: (t) => {
    const g = 36 + 6 * Math.abs(Math.sin(t * 9));
    return { gap: [g, g], eyes: [{ shape: "lid", ry: 0 }, { shape: "lid", ry: 0 }], brows: "sad", emit: "tears", streams: true };
  } },
  // a motion's own face (not one to ask for): eyes shut through a bow
  bowing: { label: "鞠躬", f: () => ({ gap: [48, 48], eyes: [{ shape: "lid", ry: 0 }, { shape: "lid", ry: 0 }] }) },
  confused: { label: "疑惑", kao: "(0 o ?", f: () => ({ gap: [44, 40], eyes: [ring(), ring({ rx: 14, ry: 11 })], question: true }) }
};
var KIT_EXPRESSIONS = [
  "neutral",
  "happy",
  "wink",
  "love",
  "shy",
  "surprised",
  "angry",
  "sad",
  "sleepy",
  "thinking",
  "smug",
  "pout",
  "worried",
  "determined",
  "flustered",
  "scared",
  "excited",
  "cry",
  "confused"
];
var KIT_MOTIONS = [
  "stand",
  "jump",
  "hop",
  "look",
  "turn",
  "nod",
  "shake",
  "spin",
  "sit",
  "sleep",
  "dizzy",
  "walk",
  "run",
  "wave",
  "bow",
  "shiver",
  "flap",
  "dance"
];
var FACE_TONES = {
  happy: "happy",
  wink: "wink",
  love: "love",
  surprised: "surprised",
  angry: "angry",
  sad: "sad",
  shy: "shy",
  sleepy: "yawn",
  smug: "wink",
  worried: "hmm",
  determined: "pop",
  flustered: "shy",
  scared: "surprised",
  excited: "sparkle",
  cry: "sad",
  confused: "hmm"
};
var MOVING_MODES = /* @__PURE__ */ new Set(["drag", "air", "crouch", "land", "walk", "run", "dance"]);
var ANCHORS = { gaze: [140, 117], tear: [166, 136], z: [196, 40], hearts: [90, 175, 34], bubble: [128, 0] };
var EXTENT = [20, 12, 236, 256];
var DEFAULT_HITS = [[128, 128, 108]];
var DEFAULT_HALF_WIDTH = 104;
var EDGE_INSET = 8;
var boxAround = (a, b) => {
  if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
var SCRUFF_Y = 36;
function createPet(els, opts) {
  const { petG, shadowEl, fxG } = els;
  let custom = opts.figure;
  const sfx = opts.sfx;
  const play = (name, kind, ...args) => sfx.play ? sfx.play(name, kind, ...args) : sfx[name]?.(...args);
  const onEvent = opts.onEvent || (() => {
  });
  const words = opts.words || {};
  let W = 0, H = 0, floorY = 0, S = 0.42, T = 0;
  let roam = opts.roam ?? "free";
  let skin = opts.skin || null;
  let hold = 0;
  const freeGround = opts.ground === "free";
  const startFacing = opts.startFacing === -1 ? -1 : 1;
  const pet = {
    x: 260,
    fy: 0,
    gy: 0,
    gvy: 0,
    targetY: 0,
    vx: 0,
    vy: 0,
    facing: startFacing,
    faceVis: startFacing,
    mode: "idle",
    modeT: 0,
    dur: 0,
    target: 0,
    speed: 0,
    stride: 0,
    lift: 0,
    bob: 0,
    phase: 0,
    lastHalf: 0,
    lean: 0,
    tilt: 0,
    tiltV: 0,
    sq: 0,
    sqv: 0,
    sitK: 0,
    stretch: 0,
    low: 0,
    gap: [50, 50],
    look: [0, 0],
    drowse: 0,
    feet: STAND.map((l) => [l[2], l[3]]),
    blinkT: 1.5,
    blinkAge: 9,
    expr: null,
    exprUntil: 0,
    nextAt: 1.2,
    emitAt: 0,
    airKind: "jump",
    turned: false,
    startle: false,
    lastAct: "",
    turnAcc: 0,
    dx: 0,
    dy: 0,
    jumpV: 700,
    jumpVx: 0,
    xf: null,
    blushK: 0,
    eyeSig: "",
    eyeCur: null,
    eyePrev: null,
    eyeDims: [[16, 16, 0, 0], [16, 16, 0, 0]],
    swapAge: 9,
    glance: [0, 0],
    glanceAt: 0,
    swing: 0,
    swingV: 0,
    prevA: null,
    velX: 0,
    talkK: 0,
    sfxAt: 0,
    skid: false,
    cue: 0,
    pulse: null,
    walkId: 0,
    walkWord: null,
    listening: false,
    thinking: false,
    thoughtShown: false,
    placed: false,
    noteAt: 0,
    tearN: 0,
    cursor: "",
    status: null
  };
  const pointer = { x: -1e4, y: -1e4, inside: false, vx: 0, samples: [] };
  let press = null, strokeAcc = 0, petCool = 0;
  let velXBad = false;
  const P = [];
  const anchors = () => ({ ...ANCHORS, ...custom?.anchors });
  let A = anchors();
  const figureExtent = () => custom?.extent ?? null;
  const sideReach = (e = figureExtent(), face = pet.faceVis) => {
    if (!e) return [DEFAULT_HALF_WIDTH, DEFAULT_HALF_WIDTH];
    const scale = custom?.drawsPose ? 1 : face;
    const a = (e[0] - 128) * scale, b = (e[2] - 128) * scale;
    return [-Math.min(a, b), Math.max(a, b)];
  };
  const halfWidth = (e = figureExtent()) => Math.max(...sideReach(e, 1));
  const minX = (face) => Math.min(W / 2, sideReach(void 0, face)[0] * S + EDGE_INSET);
  const maxX = (face) => Math.max(W / 2, W - sideReach(void 0, face)[1] * S - EDGE_INSET);
  const walkEnd = (x) => {
    const face = !freeGround || Math.abs(x - pet.x) > 2 ? Math.sign(x - pet.x) || pet.facing : pet.facing;
    return clamp(x, minX(face), maxX(face));
  };
  const bodyBox = () => figureExtent() ?? EXTENT;
  const above = () => (256 - bodyBox()[1]) * S;
  const under = () => (bodyBox()[3] - 256) * S;
  const maxY = () => floorY - under();
  const minY = () => Math.min(maxY(), above() + EDGE_INSET);
  const clampY = (y) => clamp(y, minY(), maxY());
  const groundY = () => freeGround ? pet.gy : floorY;
  const at = () => ({ x: Math.round(pet.x), ...freeGround ? { y: Math.round(pet.gy) } : {} });
  const faceDef = (n) => FACES[n] ?? FACES[words[n]?.expression?.like] ?? FACES.neutral;
  function resize() {
    const b = opts.bounds();
    W = b.W;
    H = b.H;
    floorY = b.floorY;
    S = b.S;
    if (!pet.placed && W > 0) {
      pet.x = opts.startX != null ? opts.startX : W * 0.7;
      pet.placed = true;
      pet.gy = freeGround && opts.startY != null ? opts.startY : floorY;
      if (opts.enter === "drop") {
        pet.fy = -8;
        pet.vy = 0;
        pet.vx = 0;
        pet.airKind = "drop";
        setMode("air");
      }
    }
    pet.x = clamp(pet.x, minX(), maxX());
    pet.gy = freeGround ? clampY(pet.gy) : floorY;
    if (pet.mode !== "air" && pet.mode !== "drag") pet.fy = pet.gy;
  }
  function toStage(lx, ly) {
    const c = pet.xf;
    if (!c) return { x: pet.x, y: groundY() };
    const x = (lx - c.ax) * c.kx, y = (ly - c.ay) * c.ky, r = c.rot * Math.PI / 180;
    return { x: c.AX + x * Math.cos(r) - y * Math.sin(r), y: c.AY + x * Math.sin(r) + y * Math.cos(r) };
  }
  function fromStage(p) {
    const c = pet.xf;
    if (!c) return { x: 128, y: 256 };
    const x = p.x - c.AX, y = p.y - c.AY, r = -c.rot * Math.PI / 180;
    return { x: c.ax + (x * Math.cos(r) - y * Math.sin(r)) / c.kx, y: c.ay + (x * Math.sin(r) + y * Math.cos(r)) / c.ky };
  }
  function stageBox(e) {
    const x0 = e[0], y0 = e[1], x1 = e[2], y1 = e[3];
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x2, y2]) => toStage(x2, y2));
    const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  function hits() {
    return (custom?.hits ?? DEFAULT_HITS).map(([x, y, r]) => ({ ...toStage(x, y), r: r * S }));
  }
  function hitPet(p) {
    return hits().some((c) => Math.hypot(p.x - c.x, p.y - c.y) < c.r);
  }
  function setMode(m, o = {}) {
    const prev = pet.mode;
    if ((prev === "walk" || prev === "run") && pet.walkId) {
      onEvent("interrupted", { walkId: pet.walkId, ...at(), by: m });
      pet.walkId = 0;
    }
    if ((prev === "walk" || prev === "run") && pet.walkWord && m !== prev) {
      onEvent("done", { word: pet.walkWord });
      pet.walkWord = null;
    }
    pet.mode = m;
    pet.modeT = 0;
    pet.turned = false;
    pet.startle = false;
    pet.skid = false;
    pet.cue = 0;
    Object.assign(pet, o);
    if (prev !== m) onEvent("mode", { mode: m });
  }
  const busy = () => pet.mode === "drag" || pet.mode === "air" || pet.mode === "crouch";
  function pickTarget(minDist) {
    for (let i = 0; i < 12; i++) {
      const x = walkEnd(rnd(minX(-1), maxX(1)));
      if (Math.abs(x - pet.x) > minDist) return x;
    }
    return pet.x - minX(-1) > maxX(1) - pet.x ? minX(-1) : maxX(1);
  }
  const pickY = () => freeGround ? rnd(minY(), maxY()) : pet.gy;
  function act(a) {
    if (busy()) return false;
    pet.expr = null;
    pet.lastAct = a;
    const seated = pet.mode === "sleep" || pet.mode === "sit";
    switch (a) {
      case "stand":
        setMode(seated ? "wake" : "idle", seated ? { startle: false } : {});
        pet.nextAt = T + 3;
        break;
      case "walk":
        setMode("walk", { target: pickTarget(160), targetY: pickY() });
        break;
      case "run":
        setMode("run", { target: pet.x < W / 2 ? maxX(1) - rnd(0, 30) : minX(-1) + rnd(0, 30), targetY: pickY() });
        break;
      case "jump":
        setMode("crouch", { jumpV: 720, jumpVx: pet.facing * 40 });
        break;
      case "hop":
        setMode("crouch", { jumpV: 480, jumpVx: 0 });
        break;
      case "look":
        setMode("look");
        break;
      case "turn":
        if (!seated) setMode("idle");
        pet.facing *= -1;
        play("tick", "move");
        break;
      case "nod":
        pulse("nod", 0.7);
        play("nod", "move");
        break;
      case "shake":
        pulse("shake", 0.7);
        play("shake", "move");
        break;
      case "spin":
        if (!seated) setMode("idle");
        pulse("spin", 0.6);
        play("spin", "move");
        break;
      case "sit":
        setMode("sit", { dur: 1e9, willSleep: false });
        break;
      case "sleep":
        setMode("sleep", { dur: 1e9 });
        break;
      case "dizzy":
        setMode("dizzy");
        break;
      case "wave":
        pulse("wave", 1.6);
        holdFace("happy", 1.8);
        break;
      case "bow":
        if (!seated) setMode("idle");
        pulse("bow", 1.6);
        holdFace("bowing", 1.5);
        play("tick", "move");
        break;
      case "shiver":
        pulse("shiver", 1.8);
        play("shiver", "move");
        break;
      case "flap":
        setMode("crouch", { jumpV: 540, jumpVx: 0 });
        pulse("flap", 1.4);
        holdFace("happy", 1.6);
        play("chirps", "move");
        break;
      case "dance":
        setMode("dance", { dur: 3.2 });
        holdFace("happy", 3.4);
        play("dance", "move");
        break;
      default: {
        const m = words[a]?.motion;
        if (!m) return false;
        if (!seated) setMode("idle");
        pulse(a, m.seconds);
        if (m.face) holdFace(m.face, m.seconds);
        if (m.sound) play(m.sound, "move");
      }
    }
    return true;
  }
  function pulse(kind, dur) {
    pet.pulse = { kind, t0: T, dur };
  }
  function holdFace(n, seconds) {
    pet.expr = n;
    pet.exprUntil = T + seconds;
    pet.nextAt = Math.max(pet.nextAt, pet.exprUntil + 0.6);
  }
  function setExpr(n, seconds) {
    if (n === "sleep") {
      act("sleep");
      return;
    }
    if (busy()) return;
    if (n === "dragged") {
      pet.expr = null;
      pet.vy = -1150;
      pet.vx = rnd(-120, 120);
      pet.airKind = "throw";
      pet.sqv -= 3;
      play("whoosh", "move");
      play("jump", "move");
      setMode("air");
      return;
    }
    if (n === "dizzy") {
      pet.expr = null;
      setMode("dizzy");
      return;
    }
    if (pet.mode === "look" || pet.mode === "land") setMode("idle");
    const own = words[n]?.expression;
    pet.expr = n;
    pet.exprUntil = T + (seconds ?? own?.seconds ?? (n === "sleepy" ? 4.4 : 3.2));
    pet.nextAt = Math.max(pet.nextAt, pet.exprUntil + 0.6);
    pet.sqv += n === "surprised" ? -2.2 : 0.8;
    const tone = own?.sound ?? FACE_TONES[n];
    if (tone) play(tone, "face");
    if (n === "love") for (let i = 0; i < 4; i++) emitHeart();
  }
  function doWord(w) {
    if (w === "neutral") {
      setExpr("neutral", 0.1);
      return true;
    }
    if (w === "walk" || w === "run") {
      const x = pet.x < W / 2 ? W * (0.55 + Math.random() * 0.35) : W * (0.1 + Math.random() * 0.35);
      if (!walkTo(x, w === "run", 0, pickY())) return false;
      if (pet.mode === w) pet.walkWord = w;
      else onEvent("done", { word: w });
      return true;
    }
    if (KIT_MOTIONS.includes(w) || words[w]?.motion) return act(w);
    if (KIT_EXPRESSIONS.includes(w) || words[w]?.expression) {
      if (busy()) return false;
      setExpr(w);
      return true;
    }
    return false;
  }
  function walkTo(x, run, walkId, y) {
    if (busy()) return false;
    if (pet.mode === "sleep" || pet.mode === "sit") setMode("wake", { startle: true });
    const targetY = freeGround && typeof y === "number" && Number.isFinite(y) ? y : pet.gy;
    pet.expr = null;
    if (Math.hypot(walkEnd(x) - pet.x, walkTarget(targetY) - pet.gy) < 2) {
      onEvent("arrived", { walkId, ...at() });
      return true;
    }
    setMode(run ? "run" : "walk", { target: x, targetY, walkId });
    return true;
  }
  const walkTarget = (y) => freeGround ? clampY(y) : pet.gy;
  function stopWalk(walkId) {
    if ((pet.mode === "walk" || pet.mode === "run") && pet.walkId === walkId) setMode("idle");
  }
  function faceName() {
    const m = pet.mode;
    if (m === "drag") return "dragged";
    if (m === "air" && pet.airKind === "throw") return pet.vy < 0 ? "dragged" : "surprised";
    if (m === "air" && pet.airKind === "drop") return "surprised";
    if (m === "dizzy") return pet.modeT < 2.4 ? "dizzy" : "squeeze";
    if (m === "wake") return pet.startle ? "surprised" : "waking";
    if (pet.listening && m !== "sleep") return "listening";
    if (m === "sleep") return "sleep";
    if (pet.expr && T < pet.exprUntil) return pet.expr;
    if (pet.thinking) return "thinking";
    if (m === "sit") return "content";
    if (m === "run") return "run";
    return "neutral";
  }
  function decide() {
    const calm = roam === "calm";
    const opts2 = [["walk", calm ? 10 : 28], ["run", calm ? 0 : 12], ["look", 14], ["jump", calm ? 2 : 8], ["sit", 16], ["expr", 12], ["wait", calm ? 30 : 10]].filter((o) => o[1] > 0 && (o[0] !== pet.lastAct || o[0] === "wait"));
    let r = Math.random() * opts2.reduce((a, o) => a + o[1], 0), pick2 = "wait";
    for (const o of opts2) {
      if ((r -= o[1]) < 0) {
        pick2 = o[0];
        break;
      }
    }
    if (pick2 === "look") {
      setMode("look");
      pet.lastAct = "look";
    } else if (pick2 === "expr") {
      setExpr(["happy", "wink", "love", "sleepy", "surprised", "shy"][Math.floor(Math.random() * 6)]);
      pet.lastAct = "expr";
    } else if (pick2 === "sit") {
      setMode("sit", { dur: rnd(6, 9), willSleep: Math.random() < 0.6 });
      pet.lastAct = "sit";
    } else if (pick2 !== "wait") act(pick2);
    if (pet.mode === "idle" && T >= pet.nextAt) pet.nextAt = T + rnd(2, 4);
  }
  function emit(type, p, o = {}) {
    if (custom?.particles === false) return;
    P.push({ type, x: p.x, y: p.y, vx: 0, vy: 0, age: 0, life: 1, ...o });
  }
  function emitHeart() {
    emit("heart", toStage(rnd(A.hearts[0], A.hearts[1]), A.hearts[2] + pet.low), { vx: rnd(-20, 20), vy: rnd(-70, -45), life: 1.6 });
  }
  function dustAt(lx, n, spread) {
    for (let i = 0; i < n; i++) {
      emit("dust", toStage(lx, 250), { vx: rnd(-spread, spread) - pet.facing * rnd(10, 40), vy: rnd(-30, -8), life: rnd(0.4, 0.65) });
    }
  }
  function step(dt) {
    if (!(dt > 0 && dt < Infinity)) return;
    T += dt;
    pet.modeT += dt;
    A = anchors();
    const m = pet.mode, mt = pet.modeT;
    if (m !== "drag" && m !== "air") pet.x = clamp(pet.x, minX(), maxX());
    let sqT = 0, strideT = 0, liftT = 0, leanT = 0, sitT = 0, bobT = 0, rate = 0, lookT = [0, 0], tiltT = 0;
    let tk = 160, tc = 12, drowseT = 0;
    const still = !!opts.still?.();
    const free = roam !== "off" && T > hold && !opts.dialogOpen?.() && !still;
    pet.blinkT -= dt;
    pet.blinkAge += dt;
    if (pet.blinkT <= 0) {
      pet.blinkAge = 0;
      pet.blinkT = Math.random() < 0.2 ? 0.28 : rnd(2.2, 5.2);
    }
    const head = toStage(A.gaze[0], A.gaze[1]);
    const pdx = pointer.x - head.x, pdy = pointer.y - head.y, pm = Math.hypot(pdx, pdy) || 1;
    const track = () => {
      if (!pointer.inside) {
        if (T > pet.glanceAt) {
          pet.glance = Math.random() < 0.45 ? [0, 0] : [rnd(-3, 5), rnd(-3, 3)];
          pet.glanceAt = T + rnd(1.2, 3);
        }
        return pet.glance;
      }
      const k = Math.min(1, pm / 120);
      return [pdx * pet.facing / pm * 5 * k, pdy / pm * 4 * k];
    };
    switch (m) {
      case "idle": {
        lookT = track();
        if (pointer.inside && !press && pdx * pet.facing < -50 && pm < 600) {
          pet.turnAcc += dt;
          if (pet.turnAcc > 0.9) {
            pet.facing *= -1;
            pet.turnAcc = 0;
          }
        } else pet.turnAcc = 0;
        if (pet.listening) {
          lookT = [3, -4];
          tiltT = -7;
          leanT = -2;
        }
        if (free && !pet.listening && T > pet.nextAt && !(pet.expr && T < pet.exprUntil)) decide();
        break;
      }
      case "walk":
      case "run": {
        if (still) {
          pet.speed = 0;
          lookT = track();
          break;
        }
        const run = m === "run", d = walkEnd(pet.target) - pet.x, dy = walkTarget(pet.targetY) - pet.gy, dist = Math.hypot(d, dy), dir = Math.sign(d) || pet.facing;
        if (!freeGround || Math.abs(d) > 2) pet.facing = dir;
        const vMax = run ? 250 : 78;
        const vT = Math.min(vMax, run ? dist * 4 + 20 : dist * 3 + 14);
        strideT = run ? 17 : 10;
        liftT = run ? 15 : 8;
        bobT = run ? 7 : 3;
        rate = run ? 4.4 : 2.1;
        leanT = run ? dist < 50 && pet.speed > 120 ? -6 : 11 : 4;
        if (leanT < 0 && !pet.skid) {
          pet.skid = true;
          play("skid", "move");
        }
        const ramp = Math.min(1, mt / (run ? 0.35 : 0.25));
        const desired = opts.travelSpeed?.({ run, elapsed: mt, remaining: dist }) ?? vT * smooth(ramp);
        pet.speed = lerp(pet.speed, desired, ease(run ? 6 : 9, dt));
        const go2 = Math.min(dist, pet.speed * dt);
        if (dist > 0) {
          pet.x += d / dist * go2;
          pet.gy += dy / dist * go2;
          pet.fy = pet.gy;
        }
        const k = clamp(pet.speed / vMax, 0, 1);
        strideT *= 0.4 + 0.6 * k;
        liftT *= 0.4 + 0.6 * k;
        pet.phase += Math.PI * 2 * rate * dt * Math.max(0.35, k);
        lookT = [run ? 4 : 3, run ? 1 : 0];
        const half = Math.floor(pet.phase / Math.PI);
        if (half !== pet.lastHalf) {
          play("step", "move", run, half & 1);
          if (run && pet.speed > 120) dustAt(128, dist < 50 ? 3 : 1, 20);
        }
        pet.lastHalf = half;
        if (dist < 1.5) {
          pet.speed = 0;
          const id = pet.walkId;
          pet.walkId = 0;
          setMode("idle");
          pet.nextAt = T + rnd(1.2, 3.2);
          if (id) onEvent("arrived", { walkId: id, ...at() });
        }
        break;
      }
      case "look": {
        if (!pet.cue) {
          pet.cue = 1;
          play("look", "move");
        }
        if (mt < 0.9) lookT = [4, -4];
        else if (mt < 1.8) {
          if (!pet.turned) {
            pet.turned = true;
            pet.facing *= -1;
          }
          lookT = [5, 0];
        } else if (mt < 2.6) lookT = [1, 4];
        else {
          setMode("idle");
          pet.nextAt = T + rnd(1, 2.5);
        }
        break;
      }
      case "sit": {
        sitT = 1;
        lookT = track().map((v) => v * (1 - pet.drowse));
        if (pet.listening) {
          lookT = [3, -4];
          tiltT = -7;
        }
        drowseT = pet.willSleep && free ? clamp((mt - (pet.dur - 1.6)) / 1.2, 0, 1) : 0.15;
        if (pet.drowse > 0.5) leanT = 7 * pet.drowse * Math.pow(Math.max(0, Math.sin(T * 1.3)), 6);
        if (free && mt > pet.dur) {
          if (pet.willSleep) setMode("sleep", { dur: rnd(8, 12) });
          else {
            setMode("idle");
            pet.sqv -= 1.2;
            pet.nextAt = T + rnd(1.5, 3);
          }
        }
        break;
      }
      case "sleep": {
        sitT = 1;
        drowseT = 1;
        leanT = 5;
        if (free && mt > pet.dur) setMode("wake");
        break;
      }
      case "wake": {
        if (pet.startle) {
          sitT = 0;
          lookT = [3, -2];
          if (mt > 0.9) {
            setMode("idle");
            pet.nextAt = T + rnd(1.5, 3);
          }
        } else {
          sitT = mt < 1.1 ? 1 : 0;
          if (mt > 0.5 && !pet.cue) {
            pet.cue = 1;
            play("yawn", "face");
          }
          sqT = mt > 0.5 && mt < 1.3 ? -0.1 : 0;
          leanT = mt < 0.5 ? 5 : mt < 1.2 ? -5 : 0;
          lookT = mt > 1.2 ? track() : [0, 0];
          if (mt > 1.8) {
            setMode("idle");
            pet.nextAt = T + rnd(1, 2);
          }
        }
        break;
      }
      case "crouch": {
        sqT = 0.24;
        sitT = 0.3;
        if (mt > 0.16) {
          pet.vy = -pet.jumpV;
          pet.vx = pet.jumpVx;
          pet.airKind = "jump";
          pet.sqv -= 2.6;
          play("jump", "move");
          setMode("air");
        }
        break;
      }
      case "air": {
        pet.vy += 2300 * dt;
        pet.vx *= Math.exp(-dt * 0.4);
        pet.x += pet.vx * dt;
        pet.fy += pet.vy * dt;
        if (freeGround && pet.gvy) {
          pet.gvy *= Math.exp(-dt * 1.2);
          pet.gy += pet.gvy * dt;
          pet.fy += pet.gvy * dt;
          if (pet.gy < minY()) {
            pet.fy += minY() - pet.gy;
            pet.gy = minY();
            pet.gvy = Math.abs(pet.gvy) * 0.55;
            pet.sqv += 0.6;
          }
          if (pet.gy > maxY()) {
            pet.fy -= pet.gy - maxY();
            pet.gy = maxY();
            pet.gvy = -Math.abs(pet.gvy) * 0.55;
            pet.sqv += 0.6;
          }
        }
        if (pet.x < minX()) {
          pet.x = minX();
          pet.vx = Math.abs(pet.vx) * 0.55;
          pet.sqv += 0.6;
        }
        if (pet.x > maxX()) {
          pet.x = maxX();
          pet.vx = -Math.abs(pet.vx) * 0.55;
          pet.sqv += 0.6;
        }
        if (pet.fy - above() < 0 && pet.vy < 0) {
          pet.fy = above();
          pet.vy = Math.abs(pet.vy) * 0.3;
        }
        sqT = -Math.min(0.12, Math.abs(pet.vy) / 6e3);
        tiltT = clamp(pet.vx * 0.025, -30, 30);
        tk = 70;
        tc = 8;
        if (pet.fy >= pet.gy && pet.vy > 0) land();
        break;
      }
      case "land": {
        sitT = 0.35 * (1 - smooth(clamp(mt / 0.35, 0, 1)));
        lookT = [2, 2];
        if (mt > 0.4) setMode("idle");
        break;
      }
      case "dizzy": {
        sitT = mt < 2.6 ? 1 : 0;
        if (mt < 2.4 && T > pet.sfxAt) {
          play("chirps", "move");
          pet.sfxAt = T + 0.9;
        }
        if (mt >= 2.4 && !pet.cue) {
          pet.cue = 1;
          play("shake", "move");
        }
        if (mt < 2.4) tiltT = 8 * Math.sin(T * 4.5) * Math.min(1, mt * 2);
        else if (mt < 3) {
          const k = (mt - 2.4) / 0.6;
          tiltT = 12 * Math.sin(mt * 34) * (1 - k);
        } else {
          setMode("idle");
          pet.sqv -= 1;
          pet.nextAt = T + rnd(1.5, 3);
        }
        break;
      }
      case "dance": {
        strideT = 5;
        liftT = 10;
        bobT = 3;
        pet.phase += Math.PI * 2 * 1.1 * dt;
        tiltT = 7 * Math.sin(pet.phase);
        lookT = [3, -2];
        const half = Math.floor(pet.phase / Math.PI);
        if (half !== pet.lastHalf) play("step", "move", false, half & 1);
        pet.lastHalf = half;
        if (T > pet.noteAt) {
          emit("note", toStage(A.z[0], A.z[1] + pet.low), { vx: pet.facing * rnd(10, 30), vy: -34, life: 1.8 });
          pet.noteAt = T + 0.6;
        }
        if (mt > pet.dur) {
          setMode("idle");
          pet.nextAt = T + rnd(1.5, 3);
        }
        break;
      }
      case "drag": {
        pet.dx = lerp(pet.dx, pointer.x, ease(28, dt));
        pet.dy = lerp(pet.dy, pointer.y, ease(28, dt));
        tiltT = clamp(pointer.vx * 0.035, -40, 40);
        tk = 90;
        tc = 5;
        if (Math.abs(pointer.vx) > 500 && T > pet.sfxAt) {
          play("squeak", "touch");
          pet.sfxAt = T + rnd(0.4, 0.7);
        }
        break;
      }
    }
    if (pet.pulse) {
      const k = (T - pet.pulse.t0) / pet.pulse.dur;
      if (k >= 1) pet.pulse = null;
      else if (custom?.gestures?.includes(pet.pulse.kind)) {
      } else if (pet.pulse.kind === "nod") leanT += 9 * Math.abs(Math.sin(k * Math.PI * 2));
      else if (pet.pulse.kind === "shake") tiltT += 10 * Math.sin(k * Math.PI * 6) * (1 - k);
      else if (pet.pulse.kind === "wave") tiltT += 6 * Math.sin(k * Math.PI * 6) * Math.sin(k * Math.PI);
      else if (pet.pulse.kind === "bow") leanT += 16 * envelope(k, 0.25, 0.7);
      else if (pet.pulse.kind === "flap") {
        tiltT += 7 * Math.sin(k * Math.PI * 8) * (1 - k);
        sqT -= 0.06 * Math.abs(Math.sin(k * Math.PI * 8)) * (1 - k);
      } else if (pet.pulse.kind === "spin" && k > 0.5 && !pet.pulse.flipped) {
        pet.pulse.flipped = true;
        pet.facing *= -1;
      } else if (pet.pulse.kind === "spin" && k < 0.5 && !pet.pulse.first) {
        pet.pulse.first = true;
        pet.facing *= -1;
        pet.sqv -= 1;
      }
    }
    const fname = faceName(), fc = faceDef(fname).f(T, pet);
    if (pet.thinking && pet.thoughtShown && fname === "thinking") fc.think = false;
    if (fc.lookLock || pet.mode === "sleep" || pet.mode === "drag") lookT = [0, 0];
    else if (fc.lookAt) lookT = fc.lookAt;
    const sig = fc.eyes.map((e) => e.shape).join();
    if (sig !== pet.eyeSig) {
      if (pet.eyeCur) {
        pet.eyePrev = pet.eyeCur;
        pet.swapAge = 0;
      }
      pet.eyeSig = sig;
      fc.eyes.forEach((e, i) => {
        pet.eyeDims[i] = [e.rx ?? 16, e.ry ?? 16, e.dx || 0, e.dy || 0];
      });
    }
    pet.swapAge += dt;
    pet.eyeCur = fc.eyes.map((e, i) => {
      if (e.shape !== "ring" && e.shape !== "lid") return e;
      const d = pet.eyeDims[i], tgt = [e.rx ?? 16, e.ry ?? 16, e.dx || 0, e.dy || 0];
      for (let j = 0; j < 4; j++) d[j] = lerp(d[j], tgt[j], ease(16, dt));
      return { ...e, rx: d[0], ry: d[1], dx: d[2], dy: d[3] };
    });
    pet.blushK = lerp(pet.blushK, fc.blush || 0, ease(6, dt));
    pet.sqv += ((sqT - pet.sq) * 280 - pet.sqv * 14) * dt;
    pet.sq = clamp(pet.sq + pet.sqv * dt, -0.35, 0.45);
    pet.tiltV += ((tiltT - pet.tilt) * tk - pet.tiltV * tc) * dt;
    pet.tilt += pet.tiltV * dt;
    pet.lean = lerp(pet.lean, leanT, ease(7, dt));
    pet.sitK = lerp(pet.sitK, sitT, ease(m === "land" ? 18 : 6, dt));
    pet.drowse = lerp(pet.drowse, drowseT, ease(m === "sleep" ? 1.5 : m === "sit" ? 4 : 6, dt));
    pet.stretch = lerp(pet.stretch, m === "drag" ? 1 : 0, ease(8, dt));
    pet.stride = lerp(pet.stride, strideT, ease(10, dt));
    pet.lift = lerp(pet.lift, liftT, ease(10, dt));
    pet.bob = lerp(pet.bob, bobT, ease(10, dt));
    pet.look[0] = lerp(pet.look[0], lookT[0], ease(9, dt));
    pet.look[1] = lerp(pet.look[1], lookT[1], ease(9, dt));
    pet.gap[0] = lerp(pet.gap[0], fc.gap[0], ease(8, dt));
    pet.gap[1] = lerp(pet.gap[1], fc.gap[1], ease(8, dt));
    pet.faceVis = lerp(pet.faceVis, pet.facing, ease(15, dt));
    if (m !== "walk" && m !== "run" && m !== "dance") pet.phase = lerp(pet.phase, Math.round(pet.phase / Math.PI) * Math.PI, ease(6, dt));
    pointer.vx *= Math.exp(-dt * 6);
    const AX = pet.mode === "drag" ? pet.dx : pet.x;
    if (pet.prevA != null) pet.velX = lerp(pet.velX, (AX - pet.prevA) / dt, 0.25);
    if (!Number.isFinite(pet.velX)) {
      if (!velXBad) console.warn(`[pet] 横向速度不是有限数,已归零:velX=${pet.velX} x=${AX} 上一帧x=${pet.prevA} dt=${dt} 模式=${m}`);
      velXBad = true;
      pet.velX = 0;
    } else velXBad = false;
    pet.prevA = AX;
    const swingT = clamp(-(pet.velX * 0.06 + (m === "dance" ? pet.tiltV * 0.22 : 0)) * Math.sign(pet.faceVis || 1), -28, 28);
    pet.swingV += ((swingT - pet.swing) * 110 - pet.swingV * 7) * dt;
    pet.swing = clamp(pet.swing + pet.swingV * dt, -40, 40);
    pet.low = pet.sitK * 29 + pet.bob * Math.abs(Math.sin(pet.phase));
    pet.feet.forEach((ft, i) => {
      const hx = HIPS[i][0], hy = HIPS[i][1] + pet.low;
      let tx, ty;
      if (m === "drag") {
        tx = hx + 7 * Math.sin(T * 11 + i * 2.2);
        ty = hy + 36;
      } else if (m === "air") {
        tx = hx + (i ? 9 : -9);
        ty = hy + 33;
      } else {
        const ph = pet.phase + i * Math.PI;
        const sx = hx + pet.stride * Math.sin(ph), sy = FOOT_Y - pet.lift * Math.max(0, Math.cos(ph));
        tx = lerp(sx, hx + 26, pet.sitK);
        ty = lerp(sy, FOOT_Y, pet.sitK);
      }
      const r = m === "drag" || m === "air" ? 14 : 40;
      ft[0] = lerp(ft[0], tx, ease(r, dt));
      ft[1] = lerp(ft[1], ty, ease(r, dt));
    });
    if (fc.emit && T > pet.emitAt) {
      if (fc.emit === "heart") {
        emitHeart();
        pet.emitAt = T + 0.45;
      }
      if (fc.emit === "z") {
        emit("z", toStage(A.z[0], A.z[1] + pet.low), { vx: pet.facing * 16, vy: -26, life: 2.4 });
        pet.emitAt = T + 1.3;
        play("snore", "snore", pet.modeT);
      }
      if (fc.emit === "tear") {
        emit("drop", toStage(A.tear[0] + pet.look[0], A.tear[1] + pet.low), { vx: pet.facing * rnd(10, 30), vy: -20, life: 3 });
        pet.emitAt = T + 0.8;
      }
      if (fc.emit === "tears") {
        const eyes = A.tears ?? [A.tear], [ex, ey] = eyes[pet.tearN++ % eyes.length];
        emit("drop", toStage(ex + pet.look[0] + rnd(-6, 6), ey + pet.low), { vx: pet.facing * rnd(-20, 50), vy: rnd(-60, -20), life: 3 });
        pet.emitAt = T + 0.22;
      }
    }
    strokeAcc *= Math.exp(-dt * 1.5);
    petCool -= dt;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type === "drop") {
        p.vy += 900 * dt;
        if (p.y > groundY()) p.age = p.life;
      }
      if (p.type === "dust") p.vx *= Math.exp(-dt * 4);
      if (p.age >= p.life) P.splice(i, 1);
    }
    pet.talkK *= Math.exp(-dt * 12);
    pet._fc = fc;
    pet._fname = fname;
  }
  function land() {
    const impact = pet.vy, kind = pet.airKind;
    pet.fy = pet.gy;
    pet.vy = 0;
    pet.vx = 0;
    pet.gvy = 0;
    pet.sqv += clamp(impact * 24e-4, 0.8, 4.5);
    play("land", "move", kind !== "jump" && impact > 1e3);
    dustAt(128, impact > 900 ? 7 : 3, 70);
    if (kind === "throw" && impact > 1e3) {
      setMode("dizzy");
      onEvent("touch", { kind: "crash" });
      return;
    }
    setMode("land");
    if (kind === "throw") {
      pet.expr = "surprised";
      pet.exprUntil = T + 0.9;
      pet.nextAt = T + 2;
    } else if (kind === "drop") {
      pet.expr = "happy";
      pet.exprUntil = T + 1.6;
      pet.nextAt = T + 2.6;
    } else pet.nextAt = T + rnd(0.8, 2);
  }
  const drawn = { xf: "", shadow: "", fx: "" };
  function render(draw = true) {
    const fc = pet._fc || FACES.neutral.f(0), fname = pet._fname || "neutral";
    const drag = pet.mode === "drag";
    const br = Math.sin(T * (pet.mode === "sleep" ? 1.7 : 2.4));
    const own = !!custom?.drawsPose;
    const sx = own ? 1 : (1 + pet.sq * 0.7) * (1 - 0.05 * pet.stretch) * (1 - 9e-3 * br);
    const sy = own ? 1 : (1 - pet.sq) * (1 + 0.09 * pet.stretch) * (1 + 0.016 * br);
    const ax = 128, ay = drag ? SCRUFF_Y : 256;
    let AX = drag ? pet.dx : pet.x, AY = drag ? pet.dy : pet.fy;
    if (!own && fc.shake) AX += Math.sin(T * 60) * 1.4;
    else if (!own && pet.pulse?.kind === "shiver") AX += Math.sin(T * 75) * 1.1 * envelope((T - pet.pulse.t0) / pet.pulse.dur, 0.08, 0.85);
    const kx = S * (own ? 1 : pet.faceVis) * sx, ky = S * sy, lean = pet.lean * pet.faceVis;
    const rot2 = custom?.groupTilt ? custom.groupTilt(pet.mode, pet.tilt, lean) : own ? 0 : pet.tilt + lean;
    pet.xf = { AX, AY, ax, ay, kx, ky, rot: rot2 };
    if (drag) {
      const held = stageBox(bodyBox()), over = held.y + held.h - floorY;
      if (over > 0) {
        AY -= over;
        pet.dy -= over;
        pet.xf.AY = AY;
      }
    }
    const extent = figureExtent();
    if (!drag && extent && Math.min(...sideReach(extent)) < DEFAULT_HALF_WIDTH) {
      const box = stageBox(extent);
      const inset = Math.min(EDGE_INSET, (W - box.w) / 2);
      AX += clamp(0, inset - box.x, W - inset - box.x - box.w);
      pet.xf.AX = AX;
    }
    if (!draw) return fname;
    const place = () => {
      const xf = `translate(${f(AX)} ${f(AY)}) rotate(${f(rot2)}) scale(${kx.toFixed(4)} ${ky.toFixed(4)}) translate(${-ax} ${-ay})`;
      if (xf !== drawn.xf) {
        petG.setAttribute("transform", xf);
        drawn.xf = xf;
      }
    };
    place();
    const legs = pet.feet.map((ft, i) => [HIPS[i][0], HIPS[i][1] + pet.low, ft[0], ft[1]]);
    const bd = 0.16 + 0.3 * pet.drowse, blink = pet.blinkAge < bd ? Math.sin(Math.PI * pet.blinkAge / bd) : 0;
    let eyes = pet.eyeCur || fc.eyes, eyeClose = 0;
    if (pet.swapAge < 0.07 && pet.eyePrev) {
      eyes = pet.eyePrev;
      eyeClose = pet.swapAge / 0.07;
    } else if (pet.swapAge < 0.16) eyeClose = 1 - (pet.swapAge - 0.07) / 0.09;
    const face = { ...fc, eyes, gap: pet.gap.map((g) => Math.min(64, g + pet.talkK * 12)), blush: pet.blushK };
    const gesture = pet.pulse ? { kind: pet.pulse.kind, k: clamp((T - pet.pulse.t0) / pet.pulse.dur, 0, 1) } : null;
    custom.draw(petG, face, {
      look: pet.look,
      legs,
      low: pet.low,
      t: T,
      blink,
      eyeClose,
      acc: skin,
      swing: pet.swing,
      face: fname,
      mode: pet.mode,
      modeT: pet.modeT,
      talk: pet.talkK,
      status: pet.status,
      drowse: pet.drowse,
      sit: pet.sitK,
      facing: pet.faceVis,
      tilt: pet.tilt,
      lean,
      groupRot: rot2,
      gesture
    });
    if (custom.outline) {
      const box = stageBox(custom.outline);
      const insetX = Math.min(EDGE_INSET, (W - box.w) / 2), top = Math.min(EDGE_INSET, floorY - box.h);
      AX += clamp(0, insetX - box.x, W - insetX - box.x - box.w);
      AY += clamp(0, top - box.y, floorY - box.y - box.h);
      pet.xf.AX = AX;
      pet.xf.AY = AY;
      place();
    }
    const footY = drag ? pet.dy + (256 - SCRUFF_Y) * S * 1.09 : pet.fy;
    const shadowY = freeGround && drag ? footY + 40 * S : groundY();
    const k = clamp(1 - (shadowY - footY) / 420, 0.3, 1);
    const shadow = [f(AX), f(shadowY - 2), f(72 * S * k * (1 + pet.sq * 0.5)), f(10 * S * k + 1), f(k)];
    if (shadow.join() !== drawn.shadow) {
      ["cx", "cy", "rx", "ry", "opacity"].forEach((name, i) => shadowEl.setAttribute(name, shadow[i]));
      drawn.shadow = shadow.join();
    }
    let s = "";
    const sc = S / 0.48;
    const zPaint = custom?.colors?.z ? `stroke="${custom.colors.z}"` : 'class="eye"';
    for (const p of P) {
      const a = p.age / p.life;
      if (p.type === "z") {
        const op = a < 0.15 ? a / 0.15 : 1 - (a - 0.15) / 0.85, z = (0.7 + 0.9 * a) * sc;
        s += `<path ${zPaint} fill="none" stroke-width="${f(3 / z)}" stroke-linecap="round" stroke-linejoin="round" opacity="${f(op)}" transform="translate(${f(p.x + Math.sin(p.age * 2.5) * 6)} ${f(p.y)}) scale(${f(z)})" d="M-6 -7H6L-6 7H6"/>`;
      } else if (p.type === "heart") {
        s += `<path class="p-heart" fill="none" stroke-width="5" stroke-linejoin="round" opacity="${f(1 - a * a)}" transform="translate(${f(p.x + Math.sin(p.age * 4) * 5)} ${f(p.y)}) scale(${f((0.45 + 0.35 * a) * sc)})" d="${heartD(0, 0, 1)}"/>`;
      } else if (p.type === "dust") {
        s += `<circle class="p-dust" fill="none" stroke-width="2" cx="${f(p.x)}" cy="${f(p.y)}" r="${f((3 + 8 * a) * sc)}" opacity="${f(0.7 * (1 - a))}"/>`;
      } else if (p.type === "note") {
        const op = a < 0.15 ? a / 0.15 : 1 - (a - 0.15) / 0.85, z = (0.8 + 0.4 * a) * sc;
        s += `<g opacity="${f(op)}" transform="translate(${f(p.x + Math.sin(p.age * 3) * 8)} ${f(p.y)}) scale(${f(z)})"><path ${zPaint} fill="none" stroke-width="2.4" stroke-linecap="round" d="M3 4V-9L9 -6"/><circle ${zPaint} fill="none" stroke-width="3.6" cx="0" cy="4.5" r="1.8"/></g>`;
      } else if (p.type === "drop") {
        s += `<path class="tearf" transform="translate(${f(p.x)} ${f(p.y)}) scale(${f(0.9 * sc)})" d="${DROP}"/>`;
      }
    }
    if (s !== drawn.fx) {
      fxG.innerHTML = s;
      drawn.fx = s;
    }
    return fname;
  }
  const now = (p) => p?.t ?? performance.now();
  function velocity() {
    const s = pointer.samples;
    if (s.length < 2) return { x: 0, y: 0 };
    const a = s[0], b = s[s.length - 1], dt = Math.max(0.016, (b.t - a.t) / 1e3);
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  }
  function grab() {
    const scruff = toStage(128, SCRUFF_Y);
    pet.expr = null;
    setMode("drag", { dx: scruff.x, dy: scruff.y });
    play("grab", "touch");
    pet.sqv -= 1.2;
    pet.tiltV = 0;
    onEvent("touch", { kind: "grab" });
  }
  function pointerDown(p) {
    Object.assign(pointer, { x: p.x, y: p.y, inside: true });
    if (!hitPet(p)) return false;
    press = { x: p.x, y: p.y, t: now(p) };
    pointer.samples = [{ t: now(p), x: p.x, y: p.y }];
    if (pet.mode === "air") grab();
    return true;
  }
  function pointerMove(p) {
    const t = now(p);
    const ddx = p.x - pointer.x, ddy = p.y - pointer.y;
    Object.assign(pointer, { x: p.x, y: p.y, inside: true });
    pointer.samples.push({ t, x: p.x, y: p.y });
    while (pointer.samples.length > 2 && t - pointer.samples[0].t > 110) pointer.samples.shift();
    pointer.vx = lerp(pointer.vx, velocity().x, 0.35);
    if (press && pet.mode !== "drag" && Math.hypot(p.x - press.x, p.y - press.y) > 6) grab();
    if (press) return pet.cursor = "grabbing";
    const over = hitPet(p);
    if (over && ["idle", "look", "sit", "sleep"].includes(pet.mode)) {
      strokeAcc += Math.hypot(ddx, ddy);
      if (strokeAcc > 320 && petCool <= 0) {
        strokeAcc = 0;
        petCool = 2.5;
        play("purr", "touch");
        if (pet.mode === "sleep") emitHeart();
        else setExpr(Math.random() < 0.5 ? "love" : "shy");
        onEvent("touch", { kind: "pet", asleep: pet.mode === "sleep" });
      }
    }
    return pet.cursor = over ? "grab" : "";
  }
  function pointerUp(p, cancelled = false) {
    pet.cursor = "";
    if (!press) return;
    if (pet.mode === "drag") {
      const foot = toStage(128, 256);
      const v = velocity();
      pet.x = clamp(foot.x, minX(), maxX());
      const speed = Math.hypot(v.x, v.y);
      if (freeGround) {
        const held = stageBox(bodyBox()), low = held.y + held.h - under();
        pet.gy = clampY(low);
        pet.fy = Math.min(pet.gy, foot.y);
        pet.vx = clamp(v.x, -1800, 1800);
        pet.gvy = clamp(v.y, -1800, 1800) * 0.6;
        pet.vy = -Math.min(1400, speed * 0.6);
      } else {
        pet.fy = Math.min(floorY, foot.y);
        pet.vx = clamp(v.x, -1800, 1800);
        pet.vy = clamp(v.y, -1800, 1400);
      }
      pet.airKind = "throw";
      if (speed > 700) play("whoosh", "move");
      setMode("air");
      onEvent("touch", speed > 700 ? { kind: "throw", x: Math.round(pet.x) } : { kind: "drop", ...at() });
    } else if (!cancelled && now(p) - press.t < 400) {
      if (custom?.poke) {
        const asleep = pet.mode === "sleep";
        if (asleep || pet.mode === "sit") setMode("wake", { startle: false });
        const said = custom.poke(fromStage(p));
        const part = typeof said?.part === "string" ? said.part : void 0;
        onEvent("touch", { kind: "poke", ...part && { part }, ...asleep && { woke: true } });
        press = null;
        return;
      }
      if (pet.mode === "sleep" || pet.mode === "sit") {
        const wasAsleep = pet.mode === "sleep";
        setMode("wake", { startle: true });
        pet.sqv -= 2.2;
        pet.nextAt = T + 2.4;
        play("surprised", "face");
        onEvent("touch", { kind: "poke", woke: wasAsleep });
      } else if (pet.mode !== "dizzy") {
        play("poke", "touch");
        const r = ["happy", "wink", "surprised", "love", "angry"][Math.floor(Math.random() * 5)];
        setExpr(r);
        if (Math.random() < 0.5 && pet.mode === "idle") setMode("crouch", { jumpV: 480, jumpVx: 0 });
        onEvent("touch", { kind: "poke" });
      }
    }
    press = null;
  }
  function dropAt(p) {
    press = null;
    if (pet.mode !== "drag") return;
    Object.assign(pointer, { x: p.x, y: p.y, vx: 0, samples: [] });
    pet.x = clamp(p.x, minX(), maxX());
    pet.fy = Math.min(freeGround ? maxY() : floorY, p.y + (256 - SCRUFF_Y) * S);
    if (freeGround) pet.gy = clampY(pet.fy);
    pet.vx = 0;
    pet.vy = 0;
    pet.gvy = 0;
    if (freeGround && custom?.holdsAltitude) setMode("idle");
    else {
      pet.airKind = "drop";
      setMode("air");
    }
    onEvent("touch", { kind: "drop", ...at() });
  }
  function shiftDrag(dx, dy) {
    if (pet.mode !== "drag") return;
    pet.dx += dx;
    pet.dy += dy;
    pet.x += dx;
    pointer.x += dx;
    pointer.y += dy;
    for (const s of pointer.samples) {
      s.x += dx;
      s.y += dy;
    }
    if (press) {
      press.x += dx;
      press.y += dy;
    }
  }
  function pointerLeave() {
    if (!press) pointer.inside = false;
  }
  const anchor = () => toStage(A.bubble[0], A.bubble[1] + pet.low);
  function layout() {
    const extent = figureExtent();
    const box = boxAround(stageBox(extent ?? EXTENT), custom?.outline && stageBox(custom.outline));
    const side = toStage(128, 128 + pet.low);
    const half = halfWidth(extent), [left, right] = sideReach(extent);
    const narrow = half < DEFAULT_HALF_WIDTH && pet.mode !== "drag";
    const reachLeft = narrow ? Math.max(left * S, pet.x - box.x) : left * S;
    const reachRight = narrow ? Math.max(right * S, box.x + box.w - pet.x) : right * S;
    const reach = narrow ? Math.max(half * S, reachLeft, reachRight) : half * S;
    return {
      x: pet.x,
      ...freeGround ? { y: pet.gy } : {},
      facing: pet.facing,
      mode: pet.mode,
      busy: busy(),
      pressing: !!press,
      cursor: pet.cursor,
      moving: !!press || MOVING_MODES.has(pet.mode) || !!pet.pulse || Math.abs(pet.faceVis - pet.facing) > 0.05,
      box,
      hit: hits(),
      bubble: anchor(),
      ...custom?.anchors?.head && { head: toStage(...custom.anchors.head) },
      side: { x: side.x, y: side.y, reach, reachLeft, reachRight }
    };
  }
  resize();
  custom?.setSkin?.(skin);
  return {
    pet,
    step,
    render,
    resize,
    act,
    setExpr,
    doWord,
    walkTo,
    stopWalk,
    toStage,
    hitPet,
    busy,
    layout,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerLeave,
    dropAt,
    shiftDrag,
    get pressing() {
      return !!press;
    },
    /** Pressed, carried, airborne, walking, running, dancing, turning round, or in a short gesture (nod, wave, bow…): motion that frames far apart show as jumps. */
    get moving() {
      return !!press || MOVING_MODES.has(pet.mode) || !!pet.pulse || Math.abs(pet.faceVis - pet.facing) > 0.05;
    },
    get time() {
      return T;
    },
    /** The stage, where the body's middle may stand as it faces now (`minX`, `maxX`), and the highest and lowest ground lines of a free body (`minY`, `maxY`). */
    get bounds() {
      return { W, H, floorY, S, minX: minX(), maxX: maxX(), minY: minY(), maxY: maxY() };
    },
    /** Where the walk under way ends as the body is now: its target in reach of the stage edges. */
    travelTarget: () => ({ x: walkEnd(pet.target), y: walkTarget(pet.targetY) }),
    /** Where a walk to the left ends at the farthest (`minX`), and one to the right (`maxX`). */
    get walkBounds() {
      return { minX: minX(-1), maxX: maxX(1) };
    },
    /** A free body stands anywhere on the stage (`opts.ground`). */
    freeGround,
    setSkin(s) {
      skin = s;
      custom?.setSkin?.(s);
    },
    /** Swaps the body's drawing (see `opts.figure`). */
    setFigure(fig) {
      if (fig === custom) return;
      custom?.dispose?.();
      custom = fig;
      custom.setSkin?.(skin);
      A = anchors();
      petG.textContent = "";
      render();
    },
    get figure() {
      return custom;
    },
    get skin() {
      return skin;
    },
    setRoam(r) {
      roam = r;
      if (r !== "off") pet.nextAt = T + 1;
    },
    get roam() {
      return roam;
    },
    /** Outside orders keep free roaming quiet for `seconds`. */
    holdRoam(seconds) {
      hold = Math.max(hold, T + seconds);
    },
    talk() {
      pet.talkK = 1;
    },
    setListening(on) {
      pet.listening = on;
      if (on && (pet.mode === "walk" || pet.mode === "run")) setMode("idle");
    },
    setThinking(on) {
      pet.thinking = on;
    },
    /** What the bot is busy with as the page's status bubble names it (`kind`), or null; the figure reads it from `frame.status`. */
    setStatus(kind) {
      pet.status = typeof kind === "string" ? kind : null;
    },
    /** The page shows the bot's thinking in a bubble of its own. */
    setThoughtShown(on) {
      pet.thoughtShown = on;
    },
    anchor,
    emitHeart
  };
}

// vendor/whale/figure.js
var f1 = (n) => Math.round(n * 100) / 100;
var clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
var lerp2 = (a, b, k) => a + (b - a) * k;
var ease2 = (rate, dt) => 1 - Math.exp(-rate * dt);
var bump = (u) => Math.sin(Math.PI * clamp2(u, 0, 1));
var smooth2 = (a, b, x) => {
  const k = clamp2((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
var SVGNS = "http://www.w3.org/2000/svg";
var FACE = { x: 520, y: 578, w: 390, h: 252 };
var HEAD = [30, 12, 215, 168];
function hinge([px, py], a, ty) {
  const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
  return (u, v, x, y) => {
    const w = smooth2(py - 6, py + 14, y), lx = x - px, ly = y - py;
    return [(lx * c - ly * s - lx) * w, (lx * s + ly * c - ly + ty) * w];
  };
}
var badTargetLogged = false;
function spring(k, c, lim = Infinity) {
  return {
    x: 0,
    v: 0,
    step(target, dt) {
      if (!Number.isFinite(target) || !Number.isFinite(dt)) {
        if (!badTargetLogged) {
          badTargetLogged = true;
          console.warn(`[大肥鱼] 弹簧收到的目标不是有限数,这一帧不动:target=${target} dt=${dt}`);
        }
        return this.x;
      }
      this.v += ((target - this.x) * k - this.v * c) * dt;
      this.x += this.v * dt;
      if (Math.abs(this.x) > lim) {
        this.x = Math.sign(this.x) * lim;
        this.v = 0;
      }
      return this.x;
    }
  };
}
function loadImage(url) {
  return new Promise((ok, bad) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = bad;
    im.src = url;
  });
}
async function createWhaleFigure(base = new URL("./", import.meta.url), opts = {}) {
  const createRig2 = opts.kit?.createRig ?? (await Promise.resolve().then(() => (init_rig(), rig_exports))).createRig;
  const model = opts.model || await (await fetch(new URL("model.json", base))).json();
  const asset = opts.asset || ((p) => new URL(p, base));
  const load = opts.loadImage || loadImage;
  const { S, X0, FEET } = model.units;
  const U = (x) => 128 + (x - X0) * S, V = (y) => 256 - (FEET - y) * S;
  const feat = model.feat;
  const EYES = ["eyeL", "eyeR"];
  const featNames = [...Object.keys(feat.sprites), ...EYES.flatMap((k) => ["lash", "ball", "iris", ...feat.eyes[k].rim ? ["rim"] : []].map((n) => `${k}_${n}`))];
  const SCHEMES = (model.schemes || [{ id: "deepseek" }]).filter((sc) => sc.ready !== false);
  const schemeInfo = (id) => SCHEMES.find((sc) => sc.id === id) || SCHEMES[0];
  const OUTFITS2 = model.outfits || [{ id: "maid" }];
  const outfitInfo = (id) => OUTFITS2.find((o) => o.id === id) || OUTFITS2[0];
  const pickOf = (id) => {
    const [c, o] = String(id ?? "").split("-");
    return { scheme: schemeInfo(c).id, outfit: outfitInfo(o).id };
  };
  const partsOf = (id) => outfitInfo(id).parts || model.parts;
  const accent = () => schemeInfo(scheme).accent || "#4d6bfe";
  const loaded = {}, ready = {};
  function loadScheme(sc, of) {
    const key = `${sc}-${of}`;
    if (loaded[key]) return loaded[key];
    const dir = sc === SCHEMES[0].id ? "" : `schemes/${sc}/`;
    const set = { tex: {}, img: {} };
    loaded[key] = Promise.all([
      // an outfit's own part with a `src` is drawn in the outfit's colours
      ...partsOf(of).map(async (p) => {
        set.tex[p.tex] = await load(asset(p.src || `${dir}tex/${p.tex}.png`));
      }),
      ...featNames.map(async (n) => {
        set.img[n] = await load(asset(`${dir}feat/${n}.png`));
      }),
      // a scheme with `eyeHighlights` has each eye's highlights as their own sprite and an iris without them
      ...schemeInfo(sc).eyeHighlights ? EYES.map(async (k) => {
        set.img[`${k}_hl`] = await load(asset(`${dir}feat/${k}_hl.png`));
      }) : []
    ]).then(() => ready[key] = set);
    return loaded[key];
  }
  let { scheme, outfit } = pickOf(opts.scheme);
  let { tex, img } = await loadScheme(scheme, outfit);
  const BROWS = [
    { outer: [610, 559.5], inner: [703, 548.7], x0: 596, x1: 765 },
    // near
    { outer: [890, 560.8], inner: [837, 555.6], x0: 765, x1: 904 }
    // far
  ];
  function layoutOf(of) {
    const list = partsOf(of);
    const PV = { ...model.pivots, ...outfitInfo(of).pivots };
    const box = Object.fromEntries([...model.parts, ...list].map((p) => [p.id, p.box]));
    const rectOf = (id) => {
      const [x, y, w, h] = box[id];
      return [x, y, x + w, y + h];
    };
    const deformers = {
      body: { kind: "rot", pivot: PV.body },
      skirt: { kind: "warp", parent: "body", rect: rectOf("skirt") },
      skirtSit: { kind: "warp", parent: "body", rect: rectOf("skirt_sit") },
      // the upper body (bodice, arms, head) turns about the waist for a bow; the skirt and legs stay put
      waist: { kind: "rot", parent: "body", pivot: PV.waist },
      armNear: { kind: "rot", parent: "waist", pivot: PV.armNear },
      armFar: { kind: "rot", parent: "waist", pivot: PV.armFar },
      // the legs swing about the hip (see `hinge`), as warps so the bloomer above it stays under the skirt
      legBack: { kind: "warp", parent: "body", rect: rectOf("leg_back") },
      legFront: { kind: "warp", parent: "body", rect: rectOf("leg_front") },
      tail: { kind: "rot", parent: "body", pivot: PV.tail },
      tailBend: { kind: "warp", parent: "tail", rect: rectOf("tail") },
      neck: { kind: "rot", parent: "waist", pivot: PV.neck },
      headBack: { kind: "warp", parent: "neck", rect: HEAD },
      headMid: { kind: "warp", parent: "neck", rect: HEAD },
      headFeat: { kind: "warp", parent: "neck", rect: HEAD },
      headFront: { kind: "warp", parent: "neck", rect: HEAD },
      hairSway: { kind: "warp", parent: "headBack", rect: rectOf("hair_back") },
      bangsSway: { kind: "warp", parent: "headFront", rect: rectOf("bangs") },
      finNear: { kind: "rot", parent: "headMid", pivot: PV.finNear },
      finFar: { kind: "rot", parent: "headBack", pivot: PV.finFar },
      ahoge: { kind: "rot", parent: "headFront", pivot: PV.ahoge }
    };
    const swings = outfitInfo(of).deformers || {};
    for (const [k, d] of Object.entries(swings)) deformers[k] = { kind: "rot", parent: d.parent, pivot: d.pivot };
    const parts = list.map((p) => ({ ...p, parent: p.id === "torso_up" ? "waist" : p.parent }));
    parts.push({ id: "faceFx", tex: "faceFx", box: [U(FACE.x), V(FACE.y), FACE.w * S, FACE.h * S], z: 9, parent: "headFeat", grid: [4, 4] });
    const brows = parts.find((p) => p.id === "brows");
    if (brows) {
      parts.splice(parts.indexOf(brows), 1);
      const [bx, by, bw, bh] = brows.box;
      BROWS.forEach((b, i) => {
        const x0 = Math.max(bx, U(b.x0)), x1 = Math.min(bx + bw, U(b.x1)), u0 = (x0 - bx) / bw, u1 = (x1 - bx) / bw;
        const mid = [U((b.outer[0] + b.inner[0]) / 2), V((b.outer[1] + b.inner[1]) / 2)];
        deformers[`brow${i}`] = { kind: "rot", parent: "headFeat", pivot: mid };
        deformers[`browBend${i}`] = { kind: "warp", parent: `brow${i}`, rect: [x0, by, x1, by + bh] };
        deformers[`browOver${i}`] = { kind: "rot", parent: `browBend${i}`, pivot: mid };
        for (const [layer, z, alpha] of [["", brows.z, 1], ["_through", 13.2, 0.55]]) {
          parts.push({ ...brows, id: `brow${i}${layer}`, box: [x0, by, x1 - x0, bh], uvBox: [u0, 0, u1, 1], parent: `browBend${i}`, z, alpha, grid: [12, 2] });
          parts.push({ ...brows, id: `browOver${i}${layer}`, box: [x0, 2 * mid[1] - by - bh, x1 - x0, bh], uvBox: [u0, 1, u1, 0], parent: `browOver${i}`, z, alpha, grid: [12, 2] });
        }
      });
    }
    const creases = parts.find((p) => p.id === "eye_creases");
    if (creases) {
      deformers.creases = { kind: "warp", parent: "headFeat", rect: rectOf("eye_creases") };
      creases.parent = "creases";
    }
    const heldArms = outfitInfo(of).heldArms ?? 1;
    const tailRoot = outfitInfo(of).tailRoot ? { x: PV.tail[0], tip: rectOf("tail")[0] } : null;
    return { PV, deformers, parts, brows, creases, swings, heldArms, tailRoot };
  }
  let L = layoutOf(outfit);
  const faceCv = document.createElement("canvas");
  faceCv.width = FACE.w;
  faceCv.height = FACE.h;
  const faceCv2 = document.createElement("canvas");
  faceCv2.width = FACE.w;
  faceCv2.height = FACE.h;
  const fg1 = faceCv.getContext("2d"), fg2 = faceCv2.getContext("2d");
  let fg = fg1;
  const eyeCv = document.createElement("canvas");
  const INK2 = "#5a2330";
  const poly22 = (c, x) => c[0] * x * x + c[1] * x + c[2];
  const EYE = Object.fromEntries(EYES.map((k) => {
    const e = feat.eyes[k], [x0, , x1] = e.ball;
    let h = 0;
    for (let x = x0 + 4; x < x1 - 4; x += 2) h = Math.max(h, poly22(e.rimFit, x) - poly22(e.lidFit, x));
    const cx = (e.iris[0] + e.iris[2]) / 2;
    return [k, { ...e, travel: h + 2, cx, cy: poly22(e.lidFit, cx) }];
  }));
  const hl = { dx: 0, dy: 0, scale: 1, quiver: 0, alpha: 1 };
  const HL_MOOD2 = {
    sad: { scale: 1.12, quiver: 1 },
    worried: { scale: 1.1, quiver: 0.8 },
    shy: { scale: 1.1, quiver: 0.6 },
    pout: { scale: 1.06, quiver: 0.4 },
    excited: { scale: 1.18 },
    listening: { scale: 1.06 },
    angry: { scale: 0.78 },
    determined: { scale: 0.86 },
    sleepy: { scale: 0.92, alpha: 0.7 },
    content: { alpha: 0.8 },
    waking: { alpha: 0.75 }
  };
  function paintOpenEye(k, open, ix, iy, tilt, glint, hl2, t) {
    const e = EYE[k], [bx0, by0, bx1, by1] = e.ball, w = bx1 - bx0, h = by1 - by0;
    if (eyeCv.width !== w + 40 || eyeCv.height !== h + 40) {
      eyeCv.width = w + 40;
      eyeCv.height = h + 40;
    }
    const g = eyeCv.getContext("2d");
    g.setTransform(1, 0, 0, 1, 20 - bx0, 20 - by0);
    g.clearRect(bx0 - 20, by0 - 20, w + 40, h + 40);
    g.globalCompositeOperation = "source-over";
    g.drawImage(img[`${k}_ball`], bx0, by0);
    g.globalCompositeOperation = "source-atop";
    g.drawImage(img[`${k}_iris`], e.iris[0] + ix, e.iris[1] + iy);
    const d = (1 - clamp2(open, 0, 1)) * e.travel, tn = Math.tan(tilt);
    const hlImg = img[`${k}_hl`];
    if (hlImg && e.hl) {
      const gx = k === "eyeL" ? 1 : 0.35, ph = k === "eyeL" ? 0 : 1.7, q = hl2.quiver;
      const w2 = hlImg.width * hl2.scale, h2 = hlImg.height * hl2.scale;
      const cx = (e.hl[0] + e.hl[2]) / 2 + ix + (hl2.dx + q * 0.8 * Math.sin(t * 29 + ph)) * gx;
      let cy = (e.hl[1] + e.hl[3]) / 2 + iy + hl2.dy + q * 0.6 * Math.sin(t * 37 + ph);
      const lid = poly22(e.lidFit, clamp2(cx, bx0, bx1)) + d + tn * (cx - e.cx) + 2;
      if (cy - h2 / 2 < lid) cy = Math.max(cy, Math.min(lid + h2 / 2, (e.iris[1] + e.iris[3]) / 2 + iy));
      g.globalAlpha = hl2.alpha;
      g.drawImage(hlImg, cx - w2 / 2, cy - h2 / 2, w2, h2);
      g.globalAlpha = 1;
    }
    if (e.rim) {
      g.globalCompositeOperation = "source-over";
      g.drawImage(img[`${k}_rim`], e.rim[0], e.rim[1]);
    }
    if (glint > 0) {
      g.globalCompositeOperation = "source-atop";
      const sc = k === "eyeL" ? 1 : 0.6, ic = [(e.iris[0] + e.iris[2]) / 2 + ix, (e.iris[1] + e.iris[3]) / 2 + iy];
      [[-0.16, -0.2, 24], [0.2, 0.2, 13]].forEach(([fx2, fy, r], j) => {
        const R = r * glint * (0.8 + 0.3 * Math.sin(t * 7 + j * 2 + (k === "eyeL" ? 0 : 1))), w2 = R * 0.28;
        const cx = ic[0] + fx2 * (e.iris[2] - e.iris[0]), cy = ic[1] + fy * (e.iris[3] - e.iris[1]);
        g.save();
        g.translate(cx, cy);
        g.scale(sc, 1);
        g.fillStyle = "rgba(255,255,255,.95)";
        g.beginPath();
        g.moveTo(0, -R);
        g.quadraticCurveTo(w2, -w2, R, 0);
        g.quadraticCurveTo(w2, w2, 0, R);
        g.quadraticCurveTo(-w2, w2, -R, 0);
        g.quadraticCurveTo(-w2, -w2, 0, -R);
        g.fill();
        g.restore();
      });
    }
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    g.moveTo(bx0 - 20, by0 - 20);
    for (let x = bx0 - 20; x <= bx1 + 20; x += 3) g.lineTo(x, poly22(e.lidFit, clamp2(x, bx0, bx1)) + d + tn * (x - e.cx) - 1);
    g.lineTo(bx1 + 20, by0 - 20);
    g.closePath();
    g.fill();
    g.globalCompositeOperation = "source-over";
    fg.drawImage(eyeCv, bx0 - 20 - FACE.x, by0 - 20 - FACE.y);
    const L2 = e.lash, sy = 0.55 + 0.45 * clamp2(open, 0, 1);
    fg.save();
    fg.translate(e.cx - FACE.x, e.cy + d - FACE.y);
    fg.rotate(tilt);
    fg.scale(1, sy);
    fg.drawImage(img[`${k}_lash`], L2[0] - e.cx, L2[1] - e.cy);
    fg.restore();
  }
  const MOUTH_DY = { happy_mouth: 9, drag_mouth: 16, sleep_mouth: 4 };
  function sprite(name, o = {}) {
    const b = feat.sprites[name];
    if (!b) return;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    fg.save();
    fg.globalAlpha = o.alpha ?? 1;
    fg.translate(cx - FACE.x, cy + (MOUTH_DY[name] || 0) - FACE.y);
    if (o.rot) fg.rotate(o.rot);
    fg.scale(o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1);
    fg.drawImage(img[name], b[0] - cx, b[1] - cy);
    fg.restore();
  }
  const CHEEKS = [[618, 770, 40, 20], [852, 762, 22, 15]];
  function paintBlush(a) {
    for (const [x, y, rx, ry] of CHEEKS) {
      fg.save();
      fg.translate(x - FACE.x, y - FACE.y);
      fg.scale(1, ry / rx);
      const gr = fg.createRadialGradient(0, 0, 0, 0, 0, rx);
      gr.addColorStop(0, `rgba(255,120,140,${f1(0.55 * a)})`);
      gr.addColorStop(1, "rgba(255,120,140,0)");
      fg.fillStyle = gr;
      fg.beginPath();
      fg.arc(0, 0, rx, 0, Math.PI * 2);
      fg.fill();
      fg.restore();
    }
  }
  function lineMouth(form, w = 1) {
    const cx = 766 - FACE.x, cy = 772 - FACE.y;
    fg.save();
    fg.strokeStyle = INK2;
    fg.lineWidth = 3;
    fg.lineCap = "round";
    fg.beginPath();
    fg.moveTo(cx - 9 * w, cy - form * 3);
    fg.quadraticCurveTo(cx, cy + form * 5, cx + 9 * w, cy - form * 3);
    fg.stroke();
    fg.restore();
  }
  const MOUTH2 = {
    neutral: "neutral_mouth",
    happy: "happy_mouth",
    wink: ["happy_mouth", 0.8],
    love: "love_mouth",
    shy: ["drag_mouth", 0.7],
    surprised: "surprised_mouth",
    sleepy: "sleep_mouth",
    sleep: "sleep_mouth",
    dizzy: "dizzy_mouth",
    dragged: "drag_mouth",
    content: "neutral_mouth",
    waking: ["surprised_mouth", 0.6],
    squeeze: "sleep_mouth",
    listening: "neutral_mouth",
    thinking: "sleep_mouth",
    run: ["happy_mouth", 0.7],
    angry: -1,
    sad: -1.2,
    smug: 0.7,
    pout: ["surprised_mouth", 0.45],
    worried: ["drag_mouth", 0.6],
    determined: 0.15,
    flustered: ["drag_mouth", 0.8],
    scared: ["drag_mouth", 0.8],
    excited: "happy_mouth",
    cry: ["surprised_mouth", 0.8],
    confused: -0.35
  };
  const TEAR_END = { eyeL: 816, eyeR: 786 };
  function paintStreams(t) {
    fg.save();
    EYES.forEach((k, i) => {
      const e = EYE[k], [bx0, , bx1, by1] = e.ball, w = (bx1 - bx0) * (k === "eyeL" ? 0.22 : 0.2);
      const x = bx0 + (bx1 - bx0) * (k === "eyeL" ? 0.55 : 0.5) - FACE.x, y0 = by1 - 6 - FACE.y;
      const y1 = Math.min(FACE.h - 4, TEAR_END[k] - FACE.y, y0 + 110), wob = 4 * Math.sin(t * 6 + i);
      const gr = fg.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, "rgba(120,195,255,.95)");
      gr.addColorStop(1, "rgba(120,195,255,.3)");
      fg.fillStyle = gr;
      fg.beginPath();
      fg.moveTo(x - w * 0.15, y0);
      fg.bezierCurveTo(x - w * 0.5 + wob, y0 + 25, x - w * 0.55 + wob, y1 - 20, x - w * 0.4, y1);
      fg.quadraticCurveTo(x, y1 + 6, x + w * 0.4, y1);
      fg.bezierCurveTo(x + w * 0.55 + wob, y1 - 20, x + w * 0.5 + wob, y0 + 25, x + w * 0.15, y0);
      fg.closePath();
      fg.fill();
    });
    fg.restore();
  }
  function faceOps(fc, face, o, t) {
    const ops = [];
    if ((fc.blush || 0) >= 0.02) ops.push(["blush", fc.blush]);
    if (fc.streams) ops.push(["streams", t]);
    const shut = Math.max(o.blink || 0, o.eyeClose || 0);
    const lx = clamp2(o.look[0], -6, 6), ly = clamp2(o.look[1], -5, 5);
    const tilt = fc.brows === "angry" ? 0.2 : fc.brows === "sad" ? -0.16 : 0;
    const h = { ...hl, quiver: hl.quiver < 0.01 ? 0 : hl.quiver };
    fc.eyes.forEach((e, i) => {
      const k = EYES[i], side = k === "eyeL" ? 1 : -1;
      const squash = { sy: 1 - 0.85 * (o.eyeClose || 0) };
      if ((face === "surprised" || fc.wide) && e.shape === "ring") {
        ops.push(["sprite", `surprised_${k}`, squash]);
        return;
      }
      switch (e.shape) {
        case "ring":
        case "lid": {
          const open2 = (e.shape === "ring" ? clamp2(e.ry / e.rx, 0, 1) * (tilt ? 0.8 : 1) : clamp2(e.ry / 16, 0, 1)) * (1 - shut);
          const gx = k === "eyeL" ? 1 : 0.35;
          const ix = clamp2((lx + (e.dx || 0)) * gx, -6 * gx, 6 * gx), iy = clamp2(ly * 0.7 + (e.dy || 0) * 0.7, -3.5, 3.5);
          const glint = fc.sparkle ? 1 : 0;
          ops.push(["eye", k, open2, ix, iy + (e.shape === "lid" ? 3 : 0), tilt * side, glint, h, glint || h.quiver ? t : 0]);
          break;
        }
        case "up":
          ops.push(["sprite", `happy_${k}`, squash]);
          break;
        case "down":
          ops.push(["sprite", `sleep_${k}`, squash]);
          break;
        case "gt":
        case "lt":
          ops.push(["sprite", `drag_${k}`, { s: 1 + 0.03 * Math.sin(t * 22 + i) }]);
          break;
        case "heart":
          ops.push(["sprite", `love_${k}`, { s: 0.94 + 0.06 * (e.s ?? 1) / 0.8 }]);
          break;
        case "spiral":
          ops.push(["sprite", `dizzy_${k}`, { rot: (e.rot || 0) * 0.6 }]);
          break;
      }
    });
    const talk = o.talk || 0;
    const gapOpen = clamp2((Math.max(fc.gap[0], fc.gap[1]) - 50) / 14, 0, 1);
    const m = MOUTH2[face] ?? "neutral_mouth";
    const open = Math.max(talk * (0.45 + 0.45 * Math.abs(Math.sin(t * 17))), face === "sleepy" || face === "waking" ? gapOpen : 0);
    if (open > 0.12) ops.push(["sprite", face === "surprised" ? "surprised_mouth" : "happy_mouth", { sy: 0.35 + 0.65 * open, sx: 0.85 + 0.15 * open }]);
    else if (typeof m === "number") ops.push(["line", m]);
    else if (Array.isArray(m)) ops.push(["sprite", m[0], { s: m[1] }]);
    else ops.push(["sprite", m]);
    return ops;
  }
  const PAINT = { blush: paintBlush, streams: paintStreams, eye: paintOpenEye, sprite, line: lineMouth };
  const opsKey = (ops) => JSON.stringify(ops, (k, v) => typeof v === "number" ? f1(v) : v);
  function paintFace(ops) {
    fg.setTransform(1, 0, 0, 1, 0, 0);
    fg.clearRect(0, 0, FACE.w, FACE.h);
    for (const [what, ...args] of ops) PAINT[what](...args);
  }
  const VIEW = model.view;
  let fo = null, canvas = null, fxG = null, rig = null, mountedIn = null, pxScale = 0, frameN = 0;
  function mount(petG) {
    petG.textContent = "";
    rig?.dispose();
    rig = null;
    const box = (el) => {
      el.setAttribute("x", VIEW[0]);
      el.setAttribute("y", VIEW[1]);
      el.setAttribute("width", VIEW[2] - VIEW[0]);
      el.setAttribute("height", VIEW[3] - VIEW[1]);
      return el;
    };
    canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    if (opts.raster) {
      fo = box(document.createElementNS(SVGNS, "image"));
    } else {
      fo = box(document.createElementNS(SVGNS, "foreignObject"));
      canvas.style.cssText = "width:100%;height:100%;display:block";
      fo.appendChild(canvas);
    }
    fxG = document.createElementNS(SVGNS, "g");
    petG.append(fo, fxG);
    rig = createRig2(canvas, { deformers: L.deformers, parts: L.parts, view: VIEW });
    for (const n in tex) rig.upload(n, tex[n]);
    if (fade) for (const n in fade.set.tex) rig.upload(n + "@mix", fade.set.tex[n]);
    mountedIn = petG;
    pxScale = 0;
  }
  let fade = null;
  function endFade() {
    if (!fade) return;
    tex = fade.set.tex;
    img = fade.set.img;
    fade = null;
    if (rig) for (const n in tex) rig.upload(n, tex[n]);
  }
  function setScheme(id, o = {}) {
    const next = pickOf(id), key = `${next.scheme}-${next.outfit}`;
    const apply = (set) => {
      endFade();
      if (scheme === next.scheme && outfit === next.outfit && tex === set.tex) return;
      scheme = next.scheme;
      if (outfit !== next.outfit) {
        outfit = next.outfit;
        L = layoutOf(outfit);
        tex = set.tex;
        img = set.img;
        rig?.dispose();
        rig = null;
        mountedIn = null;
        return;
      }
      if (o.fade > 0 && rig) {
        fade = { set, dur: o.fade, t0: o.at ?? null };
        for (const n in set.tex) rig.upload(n + "@mix", set.tex[n]);
        return;
      }
      tex = set.tex;
      img = set.img;
      if (rig) for (const n in tex) rig.upload(n, tex[n]);
    };
    if (ready[key]) {
      apply(ready[key]);
      return Promise.resolve();
    }
    return loadScheme(next.scheme, next.outfit).then(apply);
  }
  let decoded = null;
  let fixedRes = 0;
  function fitCanvas() {
    const m = fixedRes ? null : mountedIn.getScreenCTM();
    if (!m && !fixedRes) return;
    const k = fixedRes || Math.hypot(m.c, m.d) * (window.devicePixelRatio || 1) * 1.25;
    if (Math.abs(k - pxScale) / (pxScale || 1) < 0.08) return;
    pxScale = k;
    canvas.width = Math.max(16, Math.round((VIEW[2] - VIEW[0]) * Math.min(k, 6)));
    canvas.height = Math.max(16, Math.round((VIEW[3] - VIEW[1]) * Math.min(k, 6)));
  }
  const sp = {
    hair: spring(55, 7, 1.8),
    hairY: spring(50, 8, 1.2),
    bangs: spring(110, 10, 1.6),
    skirt: spring(100, 9, 1.6),
    skirtY: spring(90, 10, 1.1),
    tail: spring(40, 5, 32),
    fins: spring(90, 9, 30),
    ahoge: spring(140, 6, 38),
    head: spring(70, 10, 16),
    armN: spring(60, 9, 125),
    armF: spring(60, 9, 95),
    hlX: spring(160, 9, 3),
    hlY: spring(160, 9, 3)
  };
  let lastT = null, prevTilt = 0, prevYaw = 0, prevLow = 0, headTilt = 0, fx = "";
  let prevLook = null, prevShut = 0;
  let painted = { key: "", img: null, rig: null };
  let rootWas = {};
  const GROUP = { air: [1, 1], drag: [1, 1], crouch: [1, 1], land: [1, 1], walk: [1, 0.5], run: [1, 0.5], dance: [0.6, 0] };
  let wTilt = 0, wLean = 0, facing = 1;
  let finMood = 0, tailMood = 0, wagAmp = 0, sitK = 0, walkK = 0, runK = 0, swingK = 0;
  const groupTilt = (mode, tilt, lean) => tilt * wTilt + lean * wLean + runK * 14 * facing;
  const st = { z: {}, alpha: {} };
  const MOOD = {
    happy: [0.8, 1],
    love: [0.9, 1],
    wink: [0.5, 0.7],
    surprised: [1, 0.2],
    angry: [0.9, 0.15],
    sad: [-1, 0],
    shy: [-0.5, 0.3],
    sleepy: [-0.7, 0],
    sleep: [-0.9, 0],
    dizzy: [-0.3, 0],
    dragged: [0.6, 0.6],
    content: [-0.2, 0.25],
    listening: [0.6, 0.2],
    thinking: [0.1, 0.15],
    run: [0.2, 0.4],
    waking: [-0.4, 0],
    squeeze: [-0.3, 0],
    neutral: [0, 0.25],
    smug: [0.5, 0.6],
    pout: [0.3, 0],
    worried: [-0.3, 0.1],
    determined: [0.9, 0.3],
    flustered: [0.4, 0.8],
    scared: [-1, 0],
    excited: [1, 1],
    cry: [-1, 0],
    confused: [0.2, 0.1],
    bowing: [-0.2, 0.2]
  };
  const both2 = (y, a = 0, f2 = 0, x = 0) => [[y, a, f2, x], [y, a * 0.6, f2 * 0.6, x * 0.6]];
  const BROW2 = {
    surprised: both2(32, 4, 12),
    excited: both2(20, 2, 9),
    happy: both2(9, 0, 6),
    love: both2(9, 4, 6),
    listening: both2(9, 0, 4),
    waking: both2(6, 6),
    wink: [[9, 0, 6, 0], [-5, 0, 3, 0]],
    angry: both2(-14, -44, -6, 8),
    determined: both2(-6, -28, -3, 5),
    pout: both2(-6, -22, -6, 5),
    run: both2(2, -12, -3),
    squeeze: both2(-12, -14, -8, 6),
    shy: both2(0, 16, -4, 4),
    sad: both2(-10, 30, -2, 6),
    cry: both2(-10, 38, -4, 8),
    worried: both2(-6, 24, 0, 5),
    scared: both2(6, 26, 0, 5),
    flustered: both2(2, 22, 0, 4),
    dragged: both2(-4, 24, 0, 6),
    sleepy: both2(-10, 2, -4),
    sleep: both2(-10, 4, -2),
    content: both2(-3, 0, 3),
    bowing: both2(-3, 3),
    dizzy: [[12, 14, 0, 0], [-6, -10, 0, 0]],
    thinking: [[-6, -14, -4, 4], [14, 4, 6, 0]],
    smug: [[-8, -18, 0, 0], [14, -6, 4, 0]],
    confused: [[-10, -12, -4, 3], [22, 6, 8, 0]]
  };
  const BROW_OVER2 = /* @__PURE__ */ new Set(["sad", "cry", "worried", "scared", "flustered", "dragged"]);
  const BROW_RATE2 = { surprised: 18, scared: 18, excited: 14, angry: 16, dragged: 16, squeeze: 16, sad: 4, cry: 4, worried: 6, sleepy: 3, sleep: 3, content: 4 };
  const BROW_STILL2 = /* @__PURE__ */ new Set(["angry", "sad", "cry", "sleepy", "sleep", "squeeze", "dizzy"]);
  const HEAD_TILT2 = { shy: 7, thinking: -8, smug: -6, pout: -4, confused: -7, worried: 3, cry: 4 };
  const HEAD_PITCH2 = { sad: 0.35, cry: 0.45, worried: 0.15 };
  const BROW_SPLIT = U(765);
  const browNow = [[0, 0, 0, 0], [0, 0, 0, 0]];
  let browOver = 0;
  let browFlashAt = -Infinity, talkedAt = -Infinity;
  const lidDrop = (e, k, tilt) => {
    const open = e.shape === "ring" ? clamp2((e.ry ?? 16) / (e.rx ?? 16), 0, 1) * (tilt ? 0.8 : 1) : e.shape === "lid" ? clamp2(e.ry / 16, 0, 1) : 1;
    return EYE[k].travel * (1 - open) * 0.75;
  };
  const lidOpen = (e) => e.shape === "ring" || e.shape === "lid" ? 1 : 0;
  const creaseDrop = [0, 0];
  let creaseA = 1;
  function draw(petG, fc, o) {
    var _a;
    if (mountedIn !== petG || !petG.contains(fo)) mount(petG);
    if (frameN++ % 20 === 0) fitCanvas();
    const t = o.t, dt = lastT == null ? 1 / 60 : clamp2(t - lastT, 0, 0.05);
    lastT = t;
    const mode = o.mode || "idle", face = o.face || "neutral";
    facing = Math.sign(o.facing || 1);
    const walking = mode === "walk" || mode === "run", held = mode === "drag", airborne = mode === "air";
    sitK = lerp2(sitK, clamp2(o.sit ?? 0, 0, 1), ease2(12, dt));
    const low = o.low || 0;
    const lowV = (low - prevLow) / Math.max(dt, 1e-3);
    prevLow = low;
    const breath = Math.sin(t * (mode === "sleep" ? 1.7 : 2.4));
    let tiltT = o.look[0] * 0.7 + Math.sin(t * 0.9) * 1.2 + o.look[1] * 0.4;
    if (mode === "sleep") tiltT += 6;
    tiltT += HEAD_TILT2[face] || 0;
    if (face === "dizzy") tiltT += 3 * Math.sin(t * 4.5);
    if (held) tiltT += o.swing * 0.25;
    headTilt = sp.head.step(tiltT, dt);
    const [gT, gL] = GROUP[mode] || [0, 0];
    const bend = (o.tilt ?? 0) * (1 - wTilt) + (o.lean ?? 0) * Math.sign(o.facing || 1) * (1 - wLean);
    wTilt = lerp2(wTilt, gT, ease2(10, dt));
    wLean = lerp2(wLean, gL, ease2(10, dt));
    const g = o.gesture, gk = g ? g.k : 0;
    const env = (a, b) => smooth2(0, a, gk) * (1 - smooth2(b, 1, gk));
    const nod = g?.kind === "nod" ? Math.sin(gk * Math.PI * 2) ** 2 * (1 - 0.3 * gk) : 0;
    const shake = g?.kind === "shake" ? Math.sin(gk * Math.PI * 6) * smooth2(0, 0.12, gk) * (1 - gk) : 0;
    const wave = g?.kind === "wave" ? env(0.15, 0.8) : 0;
    const bow = g?.kind === "bow" ? env(0.25, 0.7) : 0;
    const shiver = g?.kind === "shiver" ? env(0.08, 0.85) : 0;
    const flap = g?.kind === "flap" ? env(0.05, 0.75) : 0;
    const gNeck = nod * 7 + shake * 2.5 + bow * 10 + wave * 4, gYaw = shake * 1.1;
    const headA = headTilt + gNeck;
    const tiltVel = (headA - prevTilt) / Math.max(dt, 1e-3);
    prevTilt = headA;
    const yawVel = (gYaw - prevYaw) / Math.max(dt, 1e-3);
    prevYaw = gYaw;
    const angleX = clamp2(clamp2(o.look[0] / 5, -1, 1) * 0.9 + gYaw, -1.4, 1.4);
    const angleY = clamp2(clamp2(o.look[1] / 4, -1, 1) * 0.7 + (mode === "sleep" ? 0.8 : 0) + (HEAD_PITCH2[face] || 0) + nod * 0.9 + bow * 0.5, -1.4, 1.4);
    const sway = clamp2(o.swing / 26, -1.6, 1.6);
    const up = airborne || held ? 1 : 0;
    const hair = sp.hair.step(sway * 1.1 - tiltVel * 4e-3 - yawVel * 0.02 + (walking ? -0.25 : 0) - runK * 0.5, dt);
    const hairY = sp.hairY.step(up * -1 + lowV * 6e-3, dt);
    const bangs = sp.bangs.step(sway * 0.7 - tiltVel * 4e-3 - yawVel * 0.03, dt);
    const skirt = sp.skirt.step(sway * 0.8 + (walking ? -0.2 : 0), dt);
    const flare = sp.skirtY.step(up * 0.8 + sitK * 0.6 + clamp2(-lowV * 0.01, -0.3, 0.6), dt);
    const [fm, wg] = MOOD[face] || MOOD.neutral;
    finMood = lerp2(finMood, lerp2(fm, -0.6, shiver), ease2(6, dt));
    wagAmp = lerp2(wagAmp, wg, ease2(3, dt));
    tailMood = lerp2(tailMood, mode === "sleep" || face === "sad" || face === "cry" || face === "scared" ? -1 : 0, ease2(3, dt));
    const fins = sp.fins.step(finMood * 14 + sway * 10, dt) + (face === "angry" ? 2.5 * Math.sin(t * 40) : 0) + flap * 13 * Math.sin(t * 26);
    const ahoge = sp.ahoge.step(-tiltVel * 0.12 - yawVel * 0.5 + sway * 18 + (face === "surprised" ? -16 : 0) + (face === "confused" ? 20 : 0) + (mode === "sleep" ? 22 : 0) - hairY * 12, dt) + flap * 12 * Math.sin(t * 19);
    const tail = sp.tail.step(sway * 14 + tailMood * 12, dt) + wagAmp * 13 * Math.sin(t * (4 + 5 * wagAmp)) + Math.sin(t * 1.3) * 3 + flap * 14 * Math.sin(t * 17);
    const legA = o.legs.map((l) => -Math.atan2(l[2] - l[0], Math.max(4, l[3] - l[1])) * 180 / Math.PI);
    const lift = o.legs.map((l) => clamp2(29 - Math.hypot(l[2] - l[0], l[3] - l[1]), -8, 20));
    const sitIn = smooth2(0.44, 0.54, sitK), plop = Math.sin(Math.PI * smooth2(0.3, 0.8, sitK));
    walkK = lerp2(walkK, walking ? 1 : 0, ease2(8, dt));
    runK = lerp2(runK, mode === "run" ? 1 : 0, ease2(7, dt));
    let aN = 4, aF = -2, swing = walking ? 1 : 0;
    if (airborne) {
      aN = 40;
      aF = -30;
    }
    if (held) {
      aN = (70 + 16 * Math.sin(t * 13)) * L.heldArms;
      aF = (-45 - 12 * Math.sin(t * 13 + 1.3)) * L.heldArms;
    }
    if (sitK > 0.5 && !walking) {
      aN = lerp2(aN, -4, sitK);
      aF = lerp2(aF, -6, sitK);
    }
    if (face === "happy" || face === "love") {
      aN += 12 + 5 * Math.sin(t * 8);
      aF -= 8 + 4 * Math.sin(t * 8);
    }
    if (face === "angry") {
      aN = 20 + 3 * Math.sin(t * 30);
      aF = -18 - 3 * Math.sin(t * 30);
      swing = 0;
    }
    if (face === "determined") {
      aN = 14;
      aF = -10;
      swing = 0;
    }
    if (face === "excited") {
      aN += 18;
      aF -= 12;
    }
    if (mode === "dance") {
      const b = Math.sin((o.modeT || 0) * Math.PI * 2 * 1.1);
      aN = 16 + 24 * Math.max(0, b);
      aF = -8 - 22 * Math.max(0, -b);
    }
    if (runK > 1e-3) {
      aN = lerp2(aN, 38, runK);
      aF = lerp2(aF, 32, runK);
    }
    if (wave) aN = lerp2(aN, 108, wave);
    if (shiver) {
      aN = lerp2(aN, -10, shiver);
      aF = lerp2(aF, 8, shiver);
    }
    swingK = lerp2(swingK, swing, ease2(8, dt));
    const gait = swingK * (1 - runK) * (1 - wave) * (1 - shiver) * 0.5;
    const armN = sp.armN.step(aN, dt) - legA[0] * gait + wave * 13 * Math.sin(t * 15) + shiver * 1.4 * Math.sin(t * 47) + flap * 9 * Math.sin(t * 24);
    const armF = sp.armF.step(aF, dt) - legA[1] * gait - shiver * 1.2 * Math.sin(t * 43 + 1) - flap * 9 * Math.sin(t * 24 + 1);
    st.body = { a: -sway * 1.2 + (held ? o.swing * 0.15 : 0), ty: low - 9.6 * sitK, sx: (1 + 6e-3 * breath + 0.04 * plop) * (1 - 0.03 * shiver), sy: 1 - 0.012 * breath - 0.06 * plop };
    st.waist = { a: bow * 20 };
    st.skirt = {
      fn: (u, v) => {
        const k = v * v;
        return [skirt * 4 * k + flare * (u - 0.45) * 9 * v + sitK * (u - 0.45) * 10 * v, -flare * k * 3 - sitK * k * 8];
      }
    };
    st.skirtSit = { fn: (u, v) => [skirt * 1.5 * v * v, -Math.max(0, breath) * 0.4 * v] };
    st.alpha.skirt = st.alpha.waist_bow_front = st.alpha.skirt_shadow = 1 - sitIn;
    st.alpha.leg_back = st.alpha.leg_front = 1 - smooth2(0.42, 0.52, sitK);
    st.alpha.skirt_sit = st.alpha.waist_bow_sit_front = sitIn;
    st.armNear = { a: armN };
    st.armFar = { a: armF };
    st.alpha.arm_far_end_front = 1 - smooth2(12, 30, armF);
    const behind = o.legs.map((l) => Math.max(0, l[0] - l[2]) * 0.3 * walkK);
    st.legBack = { fn: hinge(L.PV.legBack, lerp2(legA[0], -55, sitK), (-lift[0] * 0.9 - behind[0]) * (1 - sitK)) };
    st.legFront = { fn: hinge(L.PV.legFront, lerp2(legA[1], -60, sitK), (-lift[1] * 0.9 - behind[1]) * (1 - sitK)) };
    st.tail = { a: tail - 10 * sitK };
    const tr = L.tailRoot;
    st.tailBend = tr ? { fn: (u, v, x) => {
      const k = clamp2((tr.x - x) / (tr.x - tr.tip), 0, 1);
      return [0, tail * 0.3 * k * k];
    } } : { fn: (u) => [0, -tail * 0.5 * u * u] };
    st.neck = { a: headA + clamp2(bend * 0.8, -10, 12) - runK * 12, ty: (mode === "sleep" ? 2.5 : 0) + breath * 0.35 };
    const parallax = (k, ky) => (u, v) => [angleX * k * bump(u) * (0.4 + 0.6 * bump(v)), angleY * ky * bump(v) * (0.4 + 0.6 * bump(u))];
    st.headFront = { fn: parallax(4.2, 2.8) };
    st.headFeat = { fn: parallax(2, 1.4) };
    if (L.brows) {
      if ((o.talk || 0) > 0.2) {
        if (t - talkedAt > 0.8 || t - browFlashAt > 2.5 && Math.random() < dt * 0.4) browFlashAt = t;
        talkedAt = t;
      }
      const ft = (t - browFlashAt) / 0.5, flash = ft >= 0 && ft < 1 && !BROW_STILL2.has(face) ? 7 * Math.sin(Math.PI * ft) ** 2 : 0;
      const pose = BROW2[face] || both2(0), rate = BROW_RATE2[face] || 9;
      browNow.forEach((b, i) => {
        b[0] = lerp2(b[0], pose[i][0] + flash - 2 * (o.blink || 0), ease2(rate, dt));
        for (let j = 1; j < 4; j++) b[j] = lerp2(b[j], pose[i][j], ease2(rate * 0.75, dt));
      });
      browOver = lerp2(browOver, BROW_OVER2.has(face) ? 1 : 0, ease2(14, dt));
      BROWS.forEach((b, i) => {
        const [Y, A, F, X] = browNow[i], outer = U(b.outer[0]), inner = U(b.inner[0]), toNose = Math.sign(inner - outer);
        st[`brow${i}`] = { a: -toNose * Math.atan2(A, Math.abs(b.inner[0] - b.outer[0])) * 180 / Math.PI, tx: X * toNose * S, ty: -Y * S };
        st[`browBend${i}`] = { fn: (u, v, x) => {
          const k = clamp2((2 * x - outer - inner) / (inner - outer), -1, 1);
          return [0, -F * (1 - k * k) * S];
        } };
        st[`browOver${i}`] = { a: 2 * Math.atan((b.outer[1] - b.inner[1]) / (b.outer[0] - b.inner[0])) * 180 / Math.PI };
        st.alpha[`brow${i}`] = 1 - browOver;
        st.alpha[`browOver${i}`] = browOver;
        st.alpha[`brow${i}_through`] = 0.55 * (1 - browOver);
        st.alpha[`browOver${i}_through`] = 0.55 * browOver;
      });
    }
    if (L.creases) {
      fc.eyes.forEach((e, i) => {
        creaseDrop[i] = lerp2(creaseDrop[i], lidDrop(e, EYES[i], fc.wide && e.shape === "ring" ? 0 : fc.brows), ease2(12, dt));
      });
      creaseA = lerp2(creaseA, (lidOpen(fc.eyes[0]) + lidOpen(fc.eyes[1])) / 2, ease2(12, dt));
      st.alpha.eye_creases = creaseA;
      st.creases = { fn: (u, v, x) => [0, (x < BROW_SPLIT ? creaseDrop[0] : creaseDrop[1]) * S] };
    }
    st.headMid = { fn: parallax(2, 1.4) };
    st.headBack = { fn: parallax(-1.4, -1) };
    const nk = L.PV.neck, na = headA * Math.PI / 180;
    st.hairSway = {
      fn: (u, v, x, y) => {
        const w = smooth2(0.3, 0.8, v), a = -na * w, c = Math.cos(a), s = Math.sin(a);
        const dx = x - nk[0], dy = y - nk[1];
        const wv = Math.pow(v, 1.6);
        return [
          nk[0] + dx * c - dy * s - x + hair * 8 * wv + Math.sin(t * 1.6 + v * 3) * wv,
          nk[1] + dx * s + dy * c - y + hairY * 12 * wv * wv - Math.abs(hair) * 1.5 * wv
        ];
      }
    };
    st.bangsSway = { fn: (u, v) => [bangs * 3.2 * v * v + Math.sin(t * 1.9 + u * 2) * 0.5 * v * v, hairY * 3 * v * v] };
    st.ahoge = { a: ahoge * 0.5 + Math.sin(t * 2.1) * 2 };
    st.finNear = { a: fins + Math.sin(t * 1.4) * 1.5 };
    st.finFar = { a: -fins * 0.8 - Math.sin(t * 1.4) * 1.2 };
    const faceTurn = (angleX - (rootWas.face ?? angleX)) / Math.max(dt, 1e-3);
    rootWas.face = angleX;
    for (const [k, d] of Object.entries(L.swings)) {
      let root = (o.groupRot || 0) * facing, onHead = false;
      for (let p = d.parent; p; p = L.deformers[p].parent) {
        if (L.deformers[p].kind === "rot") root += st[p]?.a || 0;
        if (p === "neck") onHead = true;
      }
      const kick = (root - (rootWas[k] ?? root)) / Math.max(dt, 1e-3);
      rootWas[k] = root;
      const pend = sp[_a = `pend_${k}`] || (sp[_a] = spring(28, 1.8, 55)), ph = d.pivot[0] * 0.05;
      const a = pend.step((-sway * 34 - kick * 0.15 + (onHead ? faceTurn * 8 : 0) + walkK * (legA[0] - legA[1]) * 0.3) * d.gain, dt);
      const idle2 = onHead ? Math.sin(t * 1.7 + ph) * 6 + Math.sin(t * 2.9 + ph * 1.3) * 2.5 : Math.sin(t * 1.7 + ph) * 2;
      st[k] = { a: a + idle2 * d.gain - root * Math.min(1, d.gain) };
    }
    const look = [clamp2(o.look[0], -6, 6), clamp2(o.look[1], -5, 5)], was = prevLook || look;
    prevLook = look;
    const shut = Math.max(o.blink || 0, o.eyeClose || 0), shutV = (shut - prevShut) / Math.max(dt, 1e-3);
    prevShut = shut;
    hl.dx = sp.hlX.step(-(look[0] - was[0]) / Math.max(dt, 1e-3) * 0.03 - yawVel * 0.8, dt);
    hl.dy = sp.hlY.step(-(look[1] - was[1]) / Math.max(dt, 1e-3) * 0.03 + shutV * 0.12, dt);
    const mood = HL_MOOD2[face] || {};
    hl.scale = lerp2(hl.scale, mood.scale ?? 1, ease2(6, dt));
    hl.quiver = lerp2(hl.quiver, mood.quiver ?? 0, ease2(4, dt));
    hl.alpha = lerp2(hl.alpha, mood.alpha ?? 1, ease2(4, dt));
    const ops = faceOps(fc, face, o, t), key = opsKey(ops);
    if (key !== painted.key || img !== painted.img || rig !== painted.rig) {
      paintFace(ops);
      rig.upload("faceFx", faceCv);
      painted = { key, img, rig };
    }
    st.mix = 0;
    if (fade) {
      if (fade.t0 == null) fade.t0 = t;
      st.mix = smooth2(0, 1, (t - fade.t0) / fade.dur);
      const own = img;
      img = fade.set.img;
      fg = fg2;
      paintFace(ops);
      img = own;
      fg = fg1;
      rig.upload("faceFx@mix", faceCv2);
    }
    rig.render(st);
    if (opts.raster) {
      fo.setAttribute("href", canvas.toDataURL("image/png"));
      decoded = fo.decode ? fo.decode().catch(() => {
      }) : null;
    }
    if (fade && st.mix >= 1) endFade();
    drawFx(fc, t);
  }
  const at = (x, y) => rig.point("neck", st, x, y);
  function drawFx(fc, t) {
    let s = "";
    const ac = accent();
    const top = at(124, 34), side = at(204, 52);
    if (fc.orbit) {
      for (let i = 0; i < 3; i++) {
        const a = t * 3.2 + i * 2.094, sn = Math.sin(a);
        s += `<path fill="#ffd23f" stroke="#3a2f7a" stroke-width="1.6" stroke-linejoin="round" opacity="${sn < 0 ? 0.55 : 1}" transform="translate(${f1(top[0] + 56 * Math.cos(a))} ${f1(top[1] - 4 + 10 * sn)}) scale(${sn < 0 ? 0.7 : 1})" d="M0 -7L2 -2L7 -2L3 1L4.5 6.5L0 3.3L-4.5 6.5L-3 1L-7 -2L-2 -2Z"/>`;
      }
    }
    if (fc.listen) {
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.9 + i / 3) % 1, r = 36 - 24 * p, c = at(214, 116);
        s += `<path fill="none" stroke="${ac}" stroke-width="5" stroke-linecap="round" opacity="${f1(Math.sin(Math.PI * p))}" d="M${f1(c[0] + r * Math.cos(-0.55))} ${f1(c[1] + r * Math.sin(-0.55))}A${f1(r)} ${f1(r)} 0 0 1 ${f1(c[0] + r * Math.cos(0.55))} ${f1(c[1] + r * Math.sin(0.55))}"/>`;
      }
    }
    if (fc.think) {
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.8 + i / 3) % 1;
        s += `<circle fill="#e8f0ff" stroke="${ac}" stroke-width="3" cx="${f1(side[0] + 10 * i)}" cy="${f1(side[1] - 20 * i - 6 * k)}" r="${4 + 3 * i}" opacity="${f1(0.4 + 0.6 * Math.sin(Math.PI * k))}"/>`;
      }
    }
    if (fc.sweat) {
      const c = at(196, 88 + 3 * Math.sin(t * 7));
      s += `<path fill="#8fd0ff" stroke="#2f5fae" stroke-width="1.4" transform="translate(${f1(c[0])} ${f1(c[1])}) scale(1.4)" d="M0 -9C4 -3 6 0 6 3.5A6 6 0 0 1 -6 3.5C-6 0 -4 -3 0 -9Z"/>`;
    }
    if (fc.anger) {
      const c = at(190, 62), k = 1 + 0.12 * Math.sin(t * 10);
      s += `<g transform="translate(${f1(c[0])} ${f1(c[1])}) scale(${f1(k)})" fill="none" stroke="#e5484d" stroke-width="5" stroke-linecap="round"><path d="M-11 -3Q-3 -3 -3 -11M3 -11Q3 -3 11 -3M11 3Q3 3 3 11M-3 11Q-3 3 -11 3"/></g>`;
    }
    if (fc.bang) {
      const c = at(206, 36);
      s += `<g transform="translate(${f1(c[0])} ${f1(c[1])})"><path fill="none" stroke="#252049" stroke-width="8" stroke-linecap="round" d="M0 -16V3"/><circle fill="#252049" cx="0" cy="14" r="4.5"/></g>`;
    }
    if (fc.question) {
      const c = at(206, 36), k = 1 + 0.06 * Math.sin(t * 3);
      s += `<g transform="translate(${f1(c[0])} ${f1(c[1])}) scale(${f1(k)})"><path fill="none" stroke="#252049" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" d="M-8 -9Q-8 -19 0 -19Q9 -19 9 -11Q9 -4 0 -1V4"/><circle fill="#252049" cx="0" cy="14" r="4.5"/></g>`;
    }
    if (fx !== s) {
      fxG.innerHTML = s;
      fx = s;
    }
  }
  return {
    draw,
    groupTilt,
    /** The gestures she draws herself, from the frame's `gesture` (the kit leaves them off the body). */
    gestures: ["nod", "shake", "wave", "bow"],
    setScheme,
    /** Forgets the motion state (springs, clocks), for callers that replay a timeline from its start. */
    /**
     * Renders `frames` frames of one pose (face `fc`, frame fields `o`, its clock starting at o.t) at `res` canvas
     * pixels per rig unit, then gives up the WebGL context; returns an SVG <image> for the result in rig space.
     * For pages showing many still figures, which would otherwise hold a GPU context each.
     */
    snapshot(fc, o, res = 3, frames = 60) {
      fixedRes = res;
      const g = document.createElementNS(SVGNS, "g");
      for (let i = 0; i < frames; i++) draw(g, fc, { ...o, t: (o.t || 0) + i / 60 });
      const href = canvas.toDataURL("image/png");
      rig.dispose();
      rig = null;
      mountedIn = null;
      fixedRes = 0;
      return `<image href="${href}" x="${VIEW[0]}" y="${VIEW[1]}" width="${VIEW[2] - VIEW[0]}" height="${VIEW[3] - VIEW[1]}"/>`;
    },
    /**
     * Releases the WebGL context and drops the mounted DOM (what `setFigure` switching away from
     * this figure calls). The figure object stays usable: the next `draw` re-mounts from scratch.
     */
    dispose() {
      rig?.dispose();
      rig = null;
      canvas = null;
      fo = null;
      fxG = null;
      mountedIn = null;
    },
    reset() {
      endFade();
      for (const k in sp) {
        sp[k].x = 0;
        sp[k].v = 0;
      }
      lastT = null;
      rootWas = {};
      prevTilt = 0;
      prevYaw = 0;
      prevLow = 0;
      headTilt = 0;
      wTilt = 0;
      wLean = 0;
      finMood = 0;
      tailMood = 0;
      wagAmp = 0;
      sitK = 0;
      walkK = 0;
      runK = 0;
      swingK = 0;
      prevLook = null;
      prevShut = 0;
      Object.assign(hl, { dx: 0, dy: 0, scale: 1, quiver: 0, alpha: 1 });
    },
    /** Loads every scheme's and outfit's textures, so later switches are immediate. */
    preload: () => Promise.all(SCHEMES.flatMap((sc) => OUTFITS2.map((of) => loadScheme(sc.id, of.id)))),
    get scheme() {
      return `${scheme}-${outfit}`;
    },
    /** Raster mode: a promise that settles once the last drawn frame is ready to be painted. */
    get painted() {
      return decoded || Promise.resolve();
    },
    get colors() {
      return { z: accent() };
    },
    schemes: SCHEMES,
    // points the kit uses: eye tracking, a tear and one under each eye (where the streams run), sleep z's, hearts [x from, x to, y], bubble
    anchors: {
      gaze: [U(745), V(690)],
      tear: [U(640), V(752)],
      tears: [[U(654), V(752)], [U(852), V(750)]],
      z: [196, 44],
      hearts: [96, 176, 62],
      bubble: [128, 18]
    },
    model
  };
}

// vendor/kitten/face.js
var SVG = "http://www.w3.org/2000/svg";
var SHAPES = { up: "happy", down: "closed", gt: "squeeze", lt: "squeeze", heart: "love", spiral: "dizzy" };
var SIDES = ["near", "far"];
var DRAWN = {
  angry: ["stern", "stern"],
  determined: ["stern", "closed"],
  sad: ["soft", "soft"],
  worried: ["soft", "squeeze"],
  sleepy: ["sleepy", "sleepy"],
  thinking: ["away", "closed"]
};
var MOUTH = {
  neutral: "neutral",
  happy: "happy",
  wink: ["happy", 0.8],
  love: "love",
  shy: ["squeeze", 0.7],
  surprised: "wide",
  sleepy: "closed",
  sleep: "closed",
  dizzy: "dizzy",
  dragged: "squeeze",
  content: "neutral",
  waking: ["wide", 0.6],
  squeeze: "closed",
  listening: "neutral",
  thinking: "closed",
  run: ["happy", 0.7],
  angry: -1,
  sad: -1.2,
  smug: 0.7,
  pout: ["wide", 0.45],
  worried: ["squeeze", 0.6],
  determined: 0.15,
  flustered: ["squeeze", 0.8],
  scared: ["squeeze", 0.8],
  excited: "happy",
  cry: ["wide", 0.8],
  confused: -0.35,
  bowing: "closed"
};
var HL_MOOD = {
  sad: { scale: 1.12, quiver: 1 },
  worried: { scale: 1.1, quiver: 0.8 },
  shy: { scale: 1.1, quiver: 0.6 },
  pout: { scale: 1.06, quiver: 0.4 },
  excited: { scale: 1.18 },
  listening: { scale: 1.06 },
  angry: { scale: 0.78 },
  determined: { scale: 0.86 },
  sleepy: { scale: 0.92, alpha: 0.7 },
  content: { alpha: 0.8 },
  waking: { alpha: 0.75 }
};
var both = (y, a = 0, x = 0) => [[y, a, x], [y, a * 0.6, x * 0.6]];
var BROW = {
  surprised: both(32, 4),
  excited: both(20, 2),
  happy: both(9),
  love: both(9, 4),
  listening: both(9),
  waking: both(6, 6),
  wink: [[9, 0, 0], [-5, 0, 0]],
  angry: both(-14, -44, 8),
  determined: both(-6, -28, 5),
  pout: both(-6, -22, 5),
  run: both(2, -12),
  squeeze: both(-12, -14, 6),
  shy: both(0, 16, 4),
  sad: both(-10, 30, 6),
  cry: both(-10, 38, 8),
  worried: both(-6, 24, 5),
  scared: both(6, 26, 5),
  flustered: both(2, 22, 4),
  dragged: both(-4, 24, 6),
  sleepy: both(-10, 2),
  sleep: both(-10, 4),
  content: both(-3),
  bowing: both(-3, 3),
  dizzy: [[12, 14, 0], [-6, -10, 0]],
  thinking: [[-6, -14, 4], [14, 4, 0]],
  smug: [[-8, -18, 0], [14, -6, 0]],
  confused: [[-10, -12, 3], [22, 6, 0]]
};
var BROW_RATE = { surprised: 18, scared: 18, excited: 14, angry: 16, dragged: 16, squeeze: 16, sad: 4, cry: 4, worried: 6, sleepy: 3, sleep: 3, content: 4 };
var BROW_STILL = /* @__PURE__ */ new Set(["angry", "sad", "cry", "sleepy", "sleep", "squeeze", "dizzy"]);
var K = 1.2;
var WHALE_BROW = [93, 53];
var BROW_OVER = /* @__PURE__ */ new Set(["sad", "cry", "worried", "scared", "flustered", "dragged"]);
var LID_SHARE = 0.64;
var clamp3 = (value, low, high) => Math.max(low, Math.min(high, value));
var lerp3 = (a, b, k) => a + (b - a) * k;
var ease3 = (rate, dt) => 1 - Math.exp(-rate * dt);
var poly2 = (c, x) => c[0] * x * x + c[1] * x + c[2];
var f12 = (v) => v.toFixed(1);
var nextId = 0;
function svg(parent, tag, attrs = {}) {
  const el = parent.ownerDocument.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  parent.append(el);
  return el;
}
function setSprite(el, texture) {
  if (el.getAttribute("href") === String(texture?.href ?? "")) return;
  if (!texture) {
    el.setAttribute("href", "");
    el.setAttribute("visibility", "hidden");
    return;
  }
  const [x, y, width, height] = texture.rect;
  for (const [name, value] of Object.entries({ x, y, width, height, href: texture.href, visibility: "visible" })) {
    el.setAttribute(name, value);
  }
}
function drawFace(head, art) {
  const id = "gemini-face-" + ++nextId;
  const defs = svg(head, "defs");
  const image = (parent, texture) => {
    const el = svg(parent, "image", { preserveAspectRatio: "none", visibility: "hidden" });
    if (texture) setSprite(el, texture);
    return el;
  };
  const EYE = SIDES.map((side) => {
    const layer = (name) => art[`eye-${side}-${name}`];
    const [bx, by, bw, bh] = layer("ball").rect, [ix, iy, iw, ih] = layer("iris").rect, [hx, hy, hw, hh] = layer("hl").rect;
    const { lidFit, rimFit } = art.eyes[side];
    let travel = 0;
    for (let x = bx + 4; x < bx + bw - 4; x += 2) travel = Math.max(travel, poly2(rimFit, x) - poly2(lidFit, x));
    const cx = ix + iw / 2;
    const room = [-Math.max(0, ix - bx - 2), Math.max(0, bx + bw - ix - iw - 2), Math.max(0, by + bh - iy - ih - 2)];
    return { side, layer, ball: [bx, by, bx + bw, by + bh], irisMid: [cx, iy + ih / 2], iris: [iw, ih], hl: [hx + hw / 2, hy + hh / 2, hw, hh], lidFit, rimFit, room, travel: travel + 2, cx, cy: poly2(lidFit, cx) };
  });
  const [nb, fb] = EYE.map((e) => e.ball);
  const cheeks = [[(nb[0] + nb[2]) / 2, nb[3] + 8, (nb[2] - nb[0]) * 0.3, 17], [(fb[0] + fb[2]) / 2, fb[3] + 6, (fb[2] - fb[0]) * 0.34, 13]];
  const [, faceTop, , faceH] = art.face.rect, jaw = faceTop + faceH;
  const tearsAt = [{ at: 0.55, k: 0.22, end: jaw - 30 }, { at: 0.5, k: 0.3, end: jaw - 36 }];
  const flush = svg(defs, "radialGradient", { id: id + "-flush" });
  svg(flush, "stop", { offset: 0, "stop-color": "#ff788c" });
  svg(flush, "stop", { offset: 1, "stop-color": "#ff788c", "stop-opacity": 0 });
  const blush = cheeks.map(([cx, cy, rx, ry]) => svg(head, "ellipse", { cx, cy, rx, ry, fill: `url(#${id}-flush)` }));
  const drawnBlush = image(head);
  const tearInk = svg(defs, "linearGradient", { id: id + "-tear", x2: "0%", y2: "100%" });
  svg(tearInk, "stop", { offset: 0, "stop-color": "#78c3ff", "stop-opacity": 0.95 });
  svg(tearInk, "stop", { offset: 1, "stop-color": "#78c3ff", "stop-opacity": 0.3 });
  const tears = svg(head, "path", { fill: `url(#${id}-tear)` });
  const lidY = Math.max(...EYE.map((e) => e.ball[3])) - 6;
  const streams = (t) => tearsAt.map(({ at, k, end }, i) => {
    const [x0, , x1] = EYE[i].ball, ew = x1 - x0, w = ew * k, x = x0 + ew * at, y0 = lidY, y1 = Math.min(end, y0 + 110);
    const wob = 4 * Math.sin(t * 6 + i);
    return `M${f12(x - w * 0.15)} ${f12(y0)}C${f12(x - w * 0.5 + wob)} ${f12(y0 + 25)} ${f12(x - w * 0.55 + wob)} ${f12(y1 - 20)} ${f12(x - w * 0.4)} ${f12(y1)}Q${f12(x)} ${f12(y1 + 6)} ${f12(x + w * 0.4)} ${f12(y1)}C${f12(x + w * 0.55 + wob)} ${f12(y1 - 20)} ${f12(x + w * 0.5 + wob)} ${f12(y0 + 25)} ${f12(x + w * 0.15)} ${f12(y0)}Z`;
  }).join("");
  const [fx, fy, fw, fh] = art.face.rect;
  const onFace = svg(defs, "mask", { id: id + "-face", maskUnits: "userSpaceOnUse", x: fx, y: fy, width: fw, height: fh });
  onFace.style.maskType = "alpha";
  image(onFace, art.face);
  const eyesOn = svg(head, "g", { mask: `url(#${id}-face)` });
  const eyes = EYE.map((e, i) => {
    const brow = image(head, art[`neutral-brow-${e.side}`]);
    const mask = svg(defs, "mask", { id: `${id}-ball-${i}`, maskUnits: "userSpaceOnUse", x: e.ball[0] - 20, y: e.ball[1] - 20, width: e.ball[2] - e.ball[0] + 40, height: e.ball[3] - e.ball[1] + 40 });
    mask.style.maskType = "alpha";
    image(mask, e.layer("ball"));
    const clip = svg(defs, "clipPath", { id: `${id}-lid-${i}`, clipPathUnits: "userSpaceOnUse" });
    const lid = svg(clip, "path");
    const group = svg(eyesOn, "g");
    const crease = image(group, e.layer("crease"));
    const open = svg(group, "g");
    const inner = svg(svg(open, "g", { mask: `url(#${id}-ball-${i})` }), "g", { "clip-path": `url(#${id}-lid-${i})` });
    image(inner, e.layer("ball"));
    const iris = image(inner, e.layer("iris"));
    const hl = image(inner, e.layer("hl"));
    const glint = svg(inner, "g", { fill: "#fff", opacity: 0 });
    const stars = [[-0.16, -0.2, 24], [0.2, 0.2, 13]].map(() => svg(glint, "path", { d: "M0 -1Q.28 -.28 1 0Q.28 .28 0 1Q-.28 .28 -1 0Q-.28 -.28 0 -1Z" }));
    const lash = image(open, e.layer("lash"));
    const drawn = image(group);
    return { ...e, brow, browOver: null, group, open, lid, crease, irisEl: iris, hlEl: hl, glint, stars, lashEl: lash, drawn };
  });
  const mouth = image(head);
  const line = svg(head, "path", { fill: "none", stroke: art.ink, "stroke-width": 3.6, "stroke-linecap": "round", visibility: "hidden" });
  const [mx, my, mw, mh] = art["neutral-mouth"].rect;
  const mouthAt = [mx + mw / 2, my + mh / 2];
  const hlNow = { scale: 1, alpha: 1, quiver: 0 };
  const browNow = [[0, 0, 0], [0, 0, 0]];
  let browOver = 0, flashAt = -Infinity, talkedAt = -Infinity, lastT = null;
  function wholeEye(face, fc, feature, shut) {
    if ((face === "surprised" || fc.wide) && feature.shape === "ring") return "wide";
    if (DRAWN[face] && (feature.shape === "ring" || feature.shape === "lid")) return shut > 0.55 ? "closed" : DRAWN[face][0];
    return SHAPES[feature.shape];
  }
  function draw(fc, frame) {
    const t = frame.t, face = frame.face || "neutral";
    const dt = lastT === null ? 0 : clamp3(t - lastT, 0, 0.1);
    lastT = t;
    const shut = clamp3(Math.max(frame.blink || 0, frame.eyeClose || 0), 0, 1);
    const drop = (frame.pitch || 0) * 22;
    const lx = clamp3(frame.look[0], -6, 6), ly = clamp3(frame.look[1], -5, 5);
    const tilt = fc.brows === "angry" ? 0.2 : fc.brows === "sad" ? -0.16 : 0;
    const mood = HL_MOOD[face] || {};
    hlNow.scale = lerp3(hlNow.scale, mood.scale ?? 1, ease3(6, dt));
    hlNow.alpha = lerp3(hlNow.alpha, mood.alpha ?? 1, ease3(6, dt));
    hlNow.quiver = lerp3(hlNow.quiver, mood.quiver ?? 0, ease3(6, dt));
    const sets = fc.eyes.map((feature) => wholeEye(face, fc, feature, shut));
    const strokes = sets[0] && sets[0] === sets[1] ? art[`${sets[0]}-blush`] : void 0;
    setSprite(drawnBlush, strokes);
    drawnBlush.setAttribute("transform", `translate(0 ${f12(drop)})`);
    blush.forEach((el) => el.setAttribute("opacity", strokes ? 0 : (0.55 * (fc.blush || 0)).toFixed(2)));
    tears.setAttribute("d", fc.streams ? streams(t) : "");
    eyes.forEach((eye, i) => {
      const feature = fc.eyes[i], set2 = sets[i];
      eye.group.setAttribute("transform", `translate(0 ${f12(drop)})`);
      eye.open.style.display = set2 ? "none" : "";
      if (set2) eye.crease.setAttribute("opacity", 0);
      if (set2) {
        const texture = art[`${set2}-${eye.side}`];
        setSprite(eye.drawn, texture);
        const [x, y, width, height] = texture.rect, [cx, cy] = texture.pivot ?? [x + width / 2, y + height / 2];
        let sx2 = 1, sy2 = 1, rot2 = 0;
        if (set2 === "squeeze") sx2 = sy2 = 1 + 0.03 * Math.sin(t * 22 + i);
        else if (set2 === "love") sx2 = sy2 = 0.94 + 0.06 * (feature.s ?? 1) / 0.8;
        else if (set2 === "dizzy") rot2 = (feature.rot || 0) * 0.6 * 180 / Math.PI % 360;
        else if (DRAWN[face]?.[0] === set2) sy2 = 1 - shut;
        else sy2 = 1 - 0.85 * (frame.eyeClose || 0);
        eye.drawn.setAttribute("transform", `translate(${f12(cx)} ${f12(cy)}) rotate(${f12(rot2)}) scale(${sx2.toFixed(3)} ${sy2.toFixed(3)}) translate(${f12(-cx)} ${f12(-cy)})`);
      } else {
        setSprite(eye.drawn, void 0);
        const side = i ? -1 : 1;
        const open = (feature.shape === "ring" ? clamp3(feature.ry / feature.rx, 0, 1) * (tilt ? 0.8 : 1) : clamp3(feature.ry / 16, 0, 1)) * (1 - shut);
        const gx = i ? 0.35 : 1;
        const ix = clamp3(clamp3((lx + (feature.dx || 0)) * gx, -6 * gx, 6 * gx) * K, eye.room[0], eye.room[1]);
        const iy = Math.min((clamp3(ly * 0.7 + (feature.dy || 0) * 0.7, -3.5, 3.5) + (feature.shape === "lid" ? 3 : 0)) * K, eye.room[2]);
        const closing = (1 - clamp3(open, 0, 1)) * eye.travel, d = closing * LID_SHARE, rise = closing * (1 - LID_SHARE), tn = Math.tan(tilt * side);
        const [x0, y0, x1, y1] = eye.ball;
        const lidAt = (x) => poly2(eye.lidFit, clamp3(x, x0, x1)) + d + tn * (x - eye.cx);
        const rimAt = (x) => poly2(eye.rimFit, clamp3(x, x0, x1)) - rise + tn * (x - eye.cx) + 4 * clamp3(open, 0, 1);
        let path = "";
        for (let x = x0 - 20; x <= x1 + 20; x += 4) path += `${path ? "L" : "M"}${f12(x)} ${f12(lidAt(x) - 1)}`;
        for (let x = x1 + 20; x >= x0 - 20; x -= 4) path += `L${f12(x)} ${f12(Math.max(rimAt(x), lidAt(x) - 1))}`;
        eye.lid.setAttribute("d", path + "Z");
        eye.crease.setAttribute("transform", `translate(0 ${f12(d * 0.75)})`);
        eye.crease.setAttribute("opacity", clamp3(open * 4, 0, 1).toFixed(2));
        eye.irisEl.setAttribute("transform", `translate(${ix.toFixed(2)} ${iy.toFixed(2)})`);
        const [hx, hy, hw, hh] = eye.hl, ph = i ? 1.7 : 0, q = hlNow.quiver < 0.01 ? 0 : hlNow.quiver;
        const cx = hx + ix + q * 0.8 * Math.sin(t * 29 + ph) * gx, h = hh * hlNow.scale;
        let cy = hy + iy + q * 0.6 * Math.sin(t * 37 + ph);
        const under = lidAt(cx) + 2;
        if (cy - h / 2 < under) cy = Math.max(cy, Math.min(under + h / 2, eye.irisMid[1] + iy));
        eye.hlEl.setAttribute("transform", `translate(${f12(cx)} ${f12(cy)}) scale(${hlNow.scale.toFixed(3)}) translate(${f12(-hx)} ${f12(-hy)})`);
        eye.hlEl.setAttribute("opacity", hlNow.alpha.toFixed(2));
        eye.glint.setAttribute("opacity", fc.sparkle ? 1 : 0);
        if (fc.sparkle) eye.stars.forEach((star, j) => {
          const [fx2, fy2, r] = [[-0.16, -0.2, 24], [0.2, 0.2, 13]][j];
          const R = r * K * (0.8 + 0.3 * Math.sin(t * 7 + j * 2 + i));
          star.setAttribute("transform", `translate(${f12(eye.irisMid[0] + ix + fx2 * eye.iris[0])} ${f12(eye.irisMid[1] + iy + fy2 * eye.iris[1])}) scale(${f12(R * (i ? 0.6 : 1))} ${f12(R)})`);
        });
        eye.lashEl.setAttribute("transform", `translate(${f12(eye.cx)} ${f12(eye.cy + d)}) rotate(${f12(tilt * side * 180 / Math.PI)}) scale(1 ${(0.55 + 0.45 * clamp3(open, 0, 1)).toFixed(3)}) translate(${f12(-eye.cx)} ${f12(-eye.cy)})`);
      }
    });
    if ((frame.talk || 0) > 0.2) {
      if (t - talkedAt > 0.8 || t - flashAt > 2.5 && Math.random() < dt * 0.4) flashAt = t;
      talkedAt = t;
    }
    const ft = (t - flashAt) / 0.5, flash = ft >= 0 && ft < 1 && !BROW_STILL.has(face) ? 7 * Math.sin(Math.PI * ft) ** 2 : 0;
    const pose = BROW[face] || both(0), rate = BROW_RATE[face] || 9;
    eyes.forEach((eye, i) => {
      const now = browNow[i];
      now[0] = lerp3(now[0], pose[i][0] + flash - 2 * (frame.blink || 0), ease3(rate, dt));
      for (let j = 1; j < 3; j++) now[j] = lerp3(now[j], pose[i][j], ease3(rate * 0.75, dt));
      if (!i) browOver = lerp3(browOver, BROW_OVER.has(face) ? 1 : 0, ease3(14, dt));
      const [bx, by, bw, bh] = art[`neutral-brow-${eye.side}`].rect, toNose = i ? -1 : 1;
      const turn = -toNose * Math.atan2(now[1], WHALE_BROW[i]) * 180 / Math.PI;
      const mx2 = bx + bw / 2, my2 = by + bh / 2;
      const move = `translate(${f12(now[2] * toNose)} ${f12(drop * 0.8 - now[0])}) rotate(${f12(turn)} ${f12(mx2)} ${f12(my2)}) translate(0 ${f12(my2)}) scale(1 ${(1 - 2 * browOver).toFixed(3)}) translate(0 ${f12(-my2)})`;
      for (const el of [eye.brow, eye.browOver]) if (el) el.setAttribute("transform", move);
    });
    const talk = (frame.talk || 0) * (0.45 + 0.45 * Math.abs(Math.sin(t * 17)));
    const yawn2 = face === "sleepy" || face === "waking" ? clamp3((Math.max(...fc.gap) - 50) / 14, 0, 1) : 0;
    const gape = Math.max(talk, yawn2);
    const m = DRAWN[face]?.[1] ?? MOUTH[face] ?? "neutral";
    let set = null, sx = 1, sy = 1, bend = null;
    if (gape > 0.12) {
      set = face === "surprised" ? "wide" : "happy";
      sx = 0.85 + 0.15 * gape;
      sy = 0.35 + 0.65 * gape;
    } else if (typeof m === "number") bend = m;
    else if (Array.isArray(m)) {
      set = m[0];
      sx = sy = m[1];
    } else set = m;
    setSprite(mouth, set ? art[`${set}-mouth`] : void 0);
    if (set) {
      const [x, y, width, height] = art[`${set}-mouth`].rect, cx = x + width / 2, cy = gape > 0.12 ? mouthAt[1] : y + height / 2;
      mouth.setAttribute("transform", `translate(0 ${f12(drop)}) translate(${f12(cx)} ${f12(cy)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(${f12(-cx)} ${f12(-cy)})`);
    }
    line.setAttribute("visibility", bend === null ? "hidden" : "visible");
    if (bend !== null) {
      const [cx, cy] = mouthAt, w = 9 * K;
      line.setAttribute("d", `M${f12(cx - w)} ${f12(cy - bend * 3 * K + drop)}Q${f12(cx)} ${f12(cy + bend * 5 * K + drop)} ${f12(cx + w)} ${f12(cy - bend * 3 * K + drop)}`);
    }
  }
  draw.finish = (parent) => {
    for (const eye of eyes) {
      eye.browOver = image(parent, art[`neutral-brow-${eye.side}`]);
      eye.browOver.setAttribute("opacity", 0.55);
    }
  };
  return draw;
}

// vendor/kitten/figure.js
var NS = "http://www.w3.org/2000/svg";
var ACCENT = "#7b6cf6";
var FOOT = [622, 1352];
var SCALE = 0.19;
var toLogo = (x, y) => [128 + (x - FOOT[0]) * SCALE, 256 + (y - FOOT[1]) * SCALE];
var clamp4 = (x, a, b) => Math.min(b, Math.max(a, x));
var rot = (angle, x, y) => `rotate(${angle.toFixed(2)} ${x} ${y})`;
var translate = (x, y) => `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
var NECK = [650, 845];
var WAIST = [630, 1030];
var SKIRT_TOP = [620, 1005];
var HAIR = [650, 600];
var SHOULDER_NEAR = [535, 917];
var SHOULDER_FAR = [720, 905];
var TAIL_BASE = [480, 1165];
var HIP_Y = 1180;
var LEG_DX = [34, 7];
var SPRINGY = { "ear-near": { pivot: [440, 470], gain: 0.5 }, "ear-far": { pivot: [730, 400], gain: 0.4 }, ahoge: { pivot: [605, 330], gain: 1 } };
var SIT_DROP = 119;
var GESTURES = ["nod", "shake", "wave", "bow"];
var smooth3 = (a, b, x) => {
  const k = clamp4((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
var lerp4 = (a, b, k) => a + (b - a) * k;
var ease4 = (rate, dt) => 1 - Math.exp(-rate * dt);
function spring2(k, c, lim = Infinity) {
  return {
    x: 0,
    v: 0,
    step(target, dt) {
      if (!Number.isFinite(target) || !Number.isFinite(dt)) return this.x;
      this.v += ((target - this.x) * k - this.v * c) * dt;
      this.x += this.v * dt;
      if (Math.abs(this.x) > lim) {
        this.x = Math.sign(this.x) * lim;
        this.v = 0;
      }
      return this.x;
    }
  };
}
var HEAD_TILT = { shy: 7, thinking: -8, smug: -6, pout: -4, confused: -7, worried: 3, cry: 4 };
var HEAD_PITCH = { sad: 0.35, cry: 0.45, worried: 0.15 };
var EAR_POSE = { sad: 14, cry: 16, worried: 9, scared: 12, shy: 6, sleepy: 8, sleep: 12, surprised: -6, excited: -5, angry: 5 };
function armPose(face, mode, t, { sit, held, active, run, shiver, modeT }) {
  let aN = 0, aF = 0, swing = active ? 1 : 0;
  if (mode === "air") {
    aN = 40;
    aF = -30;
  }
  if (held) {
    aN = (70 + 16 * Math.sin(t * 13)) * 0.55;
    aF = (-45 - 12 * Math.sin(t * 13 + 1.3)) * 0.55;
  }
  if (sit > 0.5 && !active) {
    aN = lerp4(aN, -4, sit);
    aF = lerp4(aF, -6, sit);
  }
  if (face === "happy" || face === "love") {
    aN += 12 + 5 * Math.sin(t * 8);
    aF -= 8 + 4 * Math.sin(t * 8);
  }
  if (face === "angry") {
    aN = 20 + 3 * Math.sin(t * 30);
    aF = -18 - 3 * Math.sin(t * 30);
    swing = 0;
  }
  if (face === "determined") {
    aN = 14;
    aF = -10;
    swing = 0;
  }
  if (face === "excited") {
    aN += 18;
    aF -= 12;
  }
  if (mode === "dance") {
    const b = Math.sin((modeT || 0) * Math.PI * 2 * 1.1);
    aN = 16 + 24 * Math.max(0, b);
    aF = -8 - 22 * Math.max(0, -b);
  }
  if (run > 1e-3) {
    aN = lerp4(aN, 38, run);
    aF = lerp4(aF, 32, run);
  }
  if (shiver) {
    aN = lerp4(aN, -10, shiver);
    aF = lerp4(aF, 8, shiver);
  }
  return [aN, aF, swing];
}
var f13 = (v) => v.toFixed(1);
var INK = "#2a2346";
var MARK = { orbit: toLogo(672, 315), orbitR: [284 * SCALE, 46 * SCALE], listen: toLogo(1053, 655), think: toLogo(1026, 380), sweat: toLogo(971, 536), anger: toLogo(952, 416), sign: toLogo(1044, 288) };
function drawMarks(fc, t, facing) {
  let s = "";
  const upright = (x, y) => `translate(${f13(x)} ${f13(y)}) scale(${facing < 0 ? -1 : 1} 1)`;
  if (fc.orbit) {
    for (let i = 0; i < 3; i++) {
      const a = t * 3.2 + i * 2.094, sn = Math.sin(a);
      s += `<path fill="#ffd23f" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" opacity="${sn < 0 ? 0.55 : 1}" transform="translate(${f13(MARK.orbit[0] + MARK.orbitR[0] * Math.cos(a))} ${f13(MARK.orbit[1] + MARK.orbitR[1] * sn)}) scale(${sn < 0 ? 0.7 : 1})" d="M0 -7L2 -2L7 -2L3 1L4.5 6.5L0 3.3L-4.5 6.5L-3 1L-7 -2L-2 -2Z"/>`;
    }
  }
  if (fc.listen) {
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.9 + i / 3) % 1, r = 36 - 24 * p, [cx, cy] = MARK.listen;
      s += `<path fill="none" stroke="${ACCENT}" stroke-width="5" stroke-linecap="round" opacity="${f13(Math.sin(Math.PI * p))}" d="M${f13(cx + r * Math.cos(-0.55))} ${f13(cy + r * Math.sin(-0.55))}A${f13(r)} ${f13(r)} 0 0 1 ${f13(cx + r * Math.cos(0.55))} ${f13(cy + r * Math.sin(0.55))}"/>`;
    }
  }
  if (fc.think) {
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.8 + i / 3) % 1;
      s += `<circle fill="#f3f0ff" stroke="${ACCENT}" stroke-width="3" cx="${f13(MARK.think[0] + 10 * i)}" cy="${f13(MARK.think[1] - 20 * i - 6 * k)}" r="${4 + 3 * i}" opacity="${f13(0.4 + 0.6 * Math.sin(Math.PI * k))}"/>`;
    }
  }
  if (fc.sweat) {
    s += `<path fill="#8fd0ff" stroke="#2f5fae" stroke-width="1.4" transform="translate(${f13(MARK.sweat[0])} ${f13(MARK.sweat[1] + 3 * Math.sin(t * 7))}) scale(1.4)" d="M0 -9C4 -3 6 0 6 3.5A6 6 0 0 1 -6 3.5C-6 0 -4 -3 0 -9Z"/>`;
  }
  if (fc.anger) {
    s += `<g transform="translate(${f13(MARK.anger[0])} ${f13(MARK.anger[1])}) scale(${f13(1 + 0.12 * Math.sin(t * 10))})" fill="none" stroke="#e5484d" stroke-width="5" stroke-linecap="round"><path d="M-11 -3Q-3 -3 -3 -11M3 -11Q3 -3 11 -3M11 3Q3 3 3 11M-3 11Q-3 3 -11 3"/></g>`;
  }
  if (fc.bang) {
    s += `<g transform="${upright(...MARK.sign)}"><path fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round" d="M0 -16V3"/><circle fill="${INK}" cx="0" cy="14" r="4.5"/></g>`;
  }
  if (fc.question) {
    s += `<g transform="${upright(...MARK.sign)} scale(${f13(1 + 0.06 * Math.sin(t * 3))})"><path fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" d="M-8 -9Q-8 -19 0 -19Q9 -19 9 -11Q9 -4 0 -1V4"/><circle fill="${INK}" cx="0" cy="14" r="4.5"/></g>`;
  }
  return s;
}
function node(parent, tag, attrs = {}) {
  const n = parent.ownerDocument.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent.append(n);
  return n;
}
async function createKittenBody(_base, { model, scheme, kit, host, asset, loadImage: loadImage2 }) {
  const textures = await Promise.all(Object.entries({ ...model.parts, ...model.features }).map(async ([id, rect]) => {
    const href = asset(`tex/${id}.png`);
    await loadImage2(href);
    return [id, { rect, href }];
  }));
  const byId = Object.fromEntries(textures);
  for (const [id, pivot] of Object.entries(model.pivots ?? {})) byId[id].pivot = pivot;
  byId.eyes = model.eyes;
  byId.ink = model.mouthInk;
  const legPivots = [byId["leg-near"].rect[0] + 59 + LEG_DX[0], byId["leg-far"].rect[0] + 60 + LEG_DX[1]];
  let drawing;
  const schemes = model.schemes ?? [{ id: "original" }];
  const schemeOf = (id) => schemes.find((sc) => sc.id === String(id ?? "").split("-")[0]) ?? schemes[0];
  let current = schemes[0], asked = 0, stale = false, covered = 0;
  const covers = [];
  async function setScheme(id) {
    const turn = ++asked;
    const next = schemeOf(id), own = new Set(next.tex ?? []);
    const hrefs = Object.fromEntries(Object.keys(byId).filter((k) => byId[k]?.rect).map((k) => [k, asset(own.has(k) ? `schemes/${next.id}/tex/${k}.png` : `tex/${k}.png`)]));
    await Promise.all([...own].map((k) => loadImage2(hrefs[k])));
    if (turn !== asked) return;
    for (const [k, href] of Object.entries(hrefs)) byId[k].href = href;
    current = next;
    stale = true;
  }
  const ease_ = { pitch: 0, run: 0, swing: 0, ears: 0, lastT: null, root: {}, twitchAt: 3, twitchSide: 0 };
  const springs = {
    head: spring2(70, 10, 16),
    skirt: spring2(100, 9, 1.6),
    flare: spring2(90, 10, 1.1),
    hair: spring2(55, 7, 1.8),
    armN: spring2(60, 9, 125),
    armF: spring2(60, 9, 95),
    tail: spring2(30, 3.2, 40),
    ...Object.fromEntries(Object.keys(SPRINGY).map((id) => [id, spring2(80, 6, 25)]))
  };
  function mount(pet) {
    const rig = node(pet, "g", { "data-gemini-rig": "1" });
    function sprite(parent, id) {
      const { rect: [x, y, width, height], href } = byId[id];
      return node(parent, "image", { x, y, width, height, href, "data-part": id });
    }
    const hair = sprite(rig, "hair-back");
    const tail = sprite(rig, "tail");
    const far = sprite(rig, "arm-far");
    const legs = [sprite(rig, "leg-near"), sprite(rig, "leg-far")];
    rig.insertBefore(legs[1], legs[0]);
    const skirt = sprite(rig, "skirt");
    const torso = sprite(rig, "torso");
    const seat = sprite(rig, "skirt-sit");
    const near = sprite(rig, "arm-near");
    const head = node(rig, "g");
    sprite(head, "face");
    const face = drawFace(head, byId);
    const springy = Object.fromEntries(Object.keys(SPRINGY).map((id) => [id, sprite(head, id)]));
    const bun = sprite(head, "bun-near");
    sprite(head, "bangs");
    face.finish(head);
    sprite(head, "star");
    const fx = node(head, "g", { transform: `translate(${FOOT[0]} ${FOOT[1]}) scale(${(1 / SCALE).toFixed(4)}) translate(-128 -256)` });
    const nearUp = sprite(rig, "arm-near");
    drawing = { pet, rig, hair, tail, legs, skirt, seat, far, torso, near, nearUp, head, face, springy, bun, fx, fxWas: "" };
  }
  const [hx0, hy0] = toLogo(130, 88), [hx1] = toLogo(978, 0), [tx0] = toLogo(48, 0);
  const eye = (id) => {
    const [x, y, w, h] = byId[id].rect;
    return toLogo(x + w / 2, y + h * 0.55);
  };
  const [gn, gf] = [eye("neutral-near"), eye("neutral-far")];
  const chin = toLogo(0, byId.face.rect[1] + byId.face.rect[3] + 8)[1];
  const figure = {
    get colors() {
      return { z: current.accent ?? ACCENT };
    },
    setScheme,
    extent: [Math.min(hx0, tx0), hy0, hx1, 256],
    // head, body and feet: middles and radii in master px
    hits: [[...toLogo(650, 590), 303 * SCALE], [...toLogo(625, 1010), 202 * SCALE], [...toLogo(600, 1260), 119 * SCALE]],
    anchors: {
      gaze: [(gn[0] + gf[0]) / 2, (gn[1] + gf[1]) / 2],
      tear: [gn[0] + 28 * SCALE, gn[1] + 64 * SCALE],
      tears: [[gn[0], chin], [gf[0], chin]],
      z: toLogo(971, 315),
      hearts: [...[toLogo(470, 0)[0], toLogo(790, 0)[0]], toLogo(0, 1e3)[1]],
      bubble: [toLogo(640, 0)[0], toLogo(0, 300)[1]]
    },
    gestures: GESTURES,
    groupTilt(mode, tilt, lean) {
      if (["air", "drag", "land", "crouch", "dance"].includes(mode)) return tilt + lean;
      return mode === "run" ? lean * 0.67 : lean * 0.22;
    },
    draw(pet, fc, frame) {
      if (stale && drawing?.pet === pet) {
        const old = drawing.rig;
        mount(pet);
        pet.insertBefore(drawing.rig, old);
        covers.push(old);
        covered = 3;
      } else if (covers.length && !--covered) {
        for (const old of covers.splice(0)) old.remove();
      }
      stale = false;
      if (drawing?.pet !== pet) mount(pet);
      const { t, sit, look, mode, swing, gesture } = frame;
      const face = frame.face || "neutral";
      const dt = ease_.lastT == null ? 1 / 60 : clamp4(t - ease_.lastT, 0, 0.05);
      ease_.lastT = t;
      const held = mode === "drag", active = mode === "walk" || mode === "run";
      const type = gesture?.kind, k = gesture?.k ?? 0;
      const pulse = kit.envelope(k, 0.18, 0.79);
      const wave = type === "wave" ? pulse : 0;
      const bow = type === "bow" ? pulse : 0;
      const flap = type === "flap" ? kit.envelope(k, 0.05, 0.75) : 0;
      const shiverK = type === "shiver" ? kit.envelope(k, 0.08, 0.85) : 0;
      const nod = type === "nod" ? 8 * Math.sin(k * Math.PI * 2) ** 2 * (1 - k) : 0;
      const shake = type === "shake" ? 5 * Math.sin(k * 21) * pulse : 0;
      const down = sit * SIT_DROP + (active ? clamp4(frame.low, -5, 7) * 2 : 0);
      ease_.pitch = lerp4(ease_.pitch, (HEAD_PITCH[face] || 0) + (mode === "sleep" ? 0.5 : 0), ease4(5, dt));
      ease_.run = lerp4(ease_.run, mode === "run" ? 1 : 0, ease4(6, dt));
      const [aN, aF, armSwing] = armPose(face, mode, t, { sit, held, active, run: ease_.run, shiver: shiverK, modeT: frame.modeT });
      const headTilt = springs.head.step(look[0] * 0.46 + look[1] * 0.35 + Math.sin(t * 1.55) * 0.9 + (HEAD_TILT[face] || 0) + (mode === "sleep" ? 9 : 0) + (face === "dizzy" ? 3 * Math.sin(t * 4.5) : 0) + (held ? swing * 0.23 : 0), dt);
      const headAngle = headTilt + nod + shake + bow * 9 + wave * 4;
      const vel = (key, x) => {
        const was = ease_.root[key] ?? x;
        ease_.root[key] = x;
        return (x - was) / Math.max(dt, 1e-3);
      };
      const sway = clamp4(swing / 26, -1.6, 1.6);
      const root = (frame.groupRot || 0) * (frame.facing || 1) + headAngle + bow * 20;
      const tiltVel = vel("tilt", root);
      const hairLag = springs.hair.step(sway * 1.1 - tiltVel * 4e-3 + (active ? -0.25 : 0) - (mode === "run" ? 0.5 : 0), dt);
      const legA = frame.legs.map((l) => -Math.atan2(l[2] - l[0], Math.max(4, l[3] - l[1])) * 180 / Math.PI);
      ease_.swing = lerp4(ease_.swing, armSwing, ease4(8, dt));
      const gait = ease_.swing * (1 - ease_.run) * (1 - wave) * (1 - shiverK) * 0.5;
      const lift = smooth3(0, 0.3, wave), raised = smooth3(0.25, 0.38, wave);
      const nearAngle = springs.armN.step(lerp4(aN, 112, lift), dt) - legA[0] * gait + shiverK * 1.4 * Math.sin(t * 47) + flap * 9 * Math.sin(t * 24) - bow * 9 + 11 * Math.sin(k * 29) * wave;
      const farAngle = springs.armF.step(aF, dt) - legA[1] * gait - shiverK * 1.2 * Math.sin(t * 43 + 1) - flap * 9 * Math.sin(t * 24 + 1);
      const upper = `${translate(0, down)} ${rot(bow * 20, ...WAIST)}`;
      const plop = Math.sin(Math.PI * smooth3(0.3, 0.8, sit));
      const squash = `translate(${FOOT[0]} ${FOOT[1]}) scale(${(1 + 0.04 * plop).toFixed(4)} ${(1 - 0.05 * plop).toFixed(4)}) translate(${-FOOT[0]} ${-FOOT[1]})`;
      drawing.rig.setAttribute("transform", `translate(128 256) scale(${SCALE}) translate(${-FOOT[0]} ${-FOOT[1]}) ${squash}`);
      drawing.head.setAttribute("transform", `${upper} ${rot(headAngle, ...NECK)}`);
      drawing.hair.setAttribute("transform", `${upper} ${rot(headAngle, ...NECK)} ${rot(hairLag * 0.5 + Math.sin(t * 2.2) * 0.35, ...HAIR)}`);
      drawing.bun.setAttribute("transform", rot(hairLag * 0.5 + Math.sin(t * 2.2) * 0.35, ...HAIR));
      drawing.torso.setAttribute("transform", upper);
      ease_.ears = lerp4(ease_.ears, (EAR_POSE[face] || 0) + (held ? 8 : 0), ease4(6, dt));
      if (t > ease_.twitchAt) {
        ease_.twitchAt = t + 2.5 + Math.random() * 4;
        ease_.twitchSide = Math.random() < 0.5 ? 0 : 1;
        ease_.twitchT = t;
      }
      const tw = ease_.twitchT == null ? 0 : Math.max(0, 1 - (t - ease_.twitchT) / 0.25);
      const twitch = 9 * Math.sin(Math.PI * (1 - tw)) * (tw > 0 ? 1 : 0);
      for (const [id, el] of Object.entries(drawing.springy)) {
        const { pivot: [px, py], gain } = SPRINGY[id];
        const lag = springs[id].step((-tiltVel * 0.05 - sway * 6) * gain, dt);
        let a = lag;
        if (id === "ahoge") a += Math.sin(t * 2.1) * 4 + (active ? 5 * Math.sin(t * 9) : 0);
        else {
          const side = id === "ear-near" ? -1 : 1;
          a += side * (ease_.ears + (ease_.twitchSide === (id === "ear-near" ? 0 : 1) ? twitch : 0));
        }
        if (id !== "ahoge") a = clamp4(a, -28, 28);
        if (id === "ear-near") a = clamp4(a - 4, -28, 0);
        el.setAttribute("transform", rot(a, px, py));
      }
      const lowV = vel("low", frame.low || 0);
      const skirtSway = springs.skirt.step(sway * 0.8 + (active ? -0.2 : 0), dt);
      const flare = springs.flare.step((mode === "air" || held ? 0.8 : 0) + clamp4(-lowV * 0.01, -0.3, 0.6), dt);
      const spread = 1 + 0.06 * flare;
      const seated = smooth3(0.44, 0.54, sit), standing = 1 - smooth3(0.42, 0.52, sit);
      drawing.skirt.setAttribute("opacity", (1 - seated).toFixed(3));
      drawing.seat.setAttribute("opacity", seated.toFixed(3));
      drawing.seat.setAttribute("transform", translate(0, down));
      drawing.skirt.setAttribute("transform", `${translate(0, down)} ${rot(swing * 0.11 + skirtSway * 3, ...SKIRT_TOP)} translate(${SKIRT_TOP[0]} ${SKIRT_TOP[1]}) scale(${spread.toFixed(4)} ${(1 - 0.03 * flare).toFixed(4)}) translate(${-SKIRT_TOP[0]} ${-SKIRT_TOP[1]})`);
      const mood = { happy: -10, love: -10, excited: -14, sad: 12, cry: 14, scared: 16, worried: 8 }[face] || 0;
      const tailA = springs.tail.step(sway * 12 + (active ? 6 * Math.sin(t * 7) : 0) + mood, dt) + 6 * Math.sin(t * 1.3) + 2.5 * Math.sin(t * 2.7);
      drawing.tail.setAttribute("transform", `${translate(0, down)} ${rot(tailA - 8 * sit, ...TAIL_BASE)}`);
      drawing.far.setAttribute("transform", `${upper} ${rot(farAngle, ...SHOULDER_FAR)}`);
      const armUp = `${upper} ${translate(16 * lift, -22 * lift)} ${rot(nearAngle, ...SHOULDER_NEAR)}`;
      drawing.near.setAttribute("transform", armUp);
      drawing.nearUp.setAttribute("transform", armUp);
      drawing.near.setAttribute("opacity", 1 - raised);
      drawing.nearUp.setAttribute("opacity", raised);
      drawing.legs.forEach((leg, i) => {
        leg.setAttribute("opacity", standing.toFixed(3));
        const [lx, ly, fx, fy] = frame.legs[i];
        const a = clamp4(-Math.atan2(fx - lx, Math.max(24, fy - ly)) * 180 / Math.PI, -23, 23);
        const lift2 = clamp4((fy - kit.STAND[i][3]) * 2.2, -53, 18);
        const [, top, , h] = byId[i ? "leg-far" : "leg-near"].rect, sole = top + h;
        const give = clamp4(1 - sit * SIT_DROP / h, 0.5, 1);
        leg.setAttribute("transform", `${translate(LEG_DX[i], lift2)} ${rot(a, legPivots[i] - LEG_DX[i], HIP_Y)} translate(0 ${sole}) scale(1 ${give.toFixed(4)}) translate(0 ${-sole})`);
      });
      drawing.face(fc, { ...frame, pitch: ease_.pitch + nod / 8 * 0.6 });
      const marks = drawMarks(fc, t, frame.facing || 1);
      if (marks !== drawing.fxWas) {
        drawing.fx.innerHTML = marks;
        drawing.fxWas = marks;
      }
    }
  };
  if (scheme) await setScheme(scheme);
  return kit.createBody(host, { figure });
}

// src/widget.js
var STAGE_ID = "koda-pet-stage";
var GRAB_CLASS = "koda-pet-grab";
var DRESS_KEY = "koda-pet.dress";
var OUTFITS = ["maid", "cape", "crew"];
var KITTEN_SCHEMES = ["original", "deepseek", "gemini", "claude", "chatgpt"];
var STEP_MS = 50;
var TEXT_PAUSE = { ",": 5, "，": 5, "、": 5, ";": 6, "；": 6, ":": 6, "：": 6, ".": 9, "。": 9, "!": 9, "！": 9, "?": 9, "？": 9, "…": 4, "~": 3, "～": 3 };
var ALPHABET = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\s'’-]/u;
var textSteps = (ch) => TEXT_PAUSE[ch] ?? (ALPHABET.test(ch) ? 0.4 : 1);
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
var pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
var PET_DEFS = {
  whale: {
    id: "whale",
    label: "大肥鱼",
    root: "assets/whale/",
    stageId: STAGE_ID,
    dressKey: DRESS_KEY,
    defaultDress: "deepseek-maid",
    accentFallback: "#4d6bfe",
    greetDelay: 5200,
    idleStart: 26e3,
    hasOutfits: true
  },
  kitten: {
    id: "kitten",
    label: "哈基米",
    root: "assets/kitten/",
    stageId: "koda-pet-stage-kitten",
    dressKey: "koda-pet.dress.kitten",
    defaultDress: "original",
    accentFallback: "#7b6cf6",
    greetDelay: 9200,
    idleStart: 41e3,
    // 错峰:两只不同时开口
    hasOutfits: false
  }
};
var W_SCHEMES = [
  // 鲸鱼配色(命名与官网一致,model.json 的 brand)
  { id: "deepseek", label: "DeepSeek" },
  { id: "harness", label: "DeepSeek Harness" },
  { id: "chatgpt", label: "ChatGPT" },
  { id: "claude", label: "Claude" },
  { id: "gemini", label: "Gemini" },
  { id: "qwen", label: "千问" },
  { id: "kimi", label: "Kimi" },
  { id: "minimax", label: "MiniMax" }
];
var W_OUTFITS = [{ id: "maid", label: "女仆装" }, { id: "cape", label: "冬装" }, { id: "crew", label: "麦香鱼" }];
var KITTEN_W_SCHEMES = [
  // 哈基米配色(model.json schemes;无服装轴)
  { id: "original", label: "原色" },
  { id: "deepseek", label: "DeepSeek" },
  { id: "gemini", label: "Gemini" },
  { id: "claude", label: "Claude" },
  { id: "chatgpt", label: "ChatGPT" }
];
var DEFAULT_PERSONA = "你是一只住在网页底部的小鲸鱼女仆,正在替站主招待来访的客人。性格活泼简洁、偶尔俏皮、待人友好。规则:每次回复 1~3 句话、口语化、用访客使用的语言;不用 markdown/列表/代码块;不知道就直说;被问到网站内容、站主是谁等不知道的信息,如实说不知道,可以建议访客自己逛一逛。";
var DEFAULT_PERSONA_KITTEN = "你是一只住在网页底部的猫娘「哈基米」,和鲸鱼女仆搭档一起招待来访的客人。性格好奇、爱撒娇、有点小傲娇。规则:每次回复 1~3 句话、口语化、用访客使用的语言;不用 markdown/列表/代码块;不知道就直说;被问到不知道的信息,如实说不知道。";
var CHAT_PROTOCOL = "\n回复里夹带动作标记,这是你在屏幕上的身体表演(像表情包),两种写法:\n【词】或【词, 词】放在回复最开头:先做这些,再开始说话。\n<词>夹在句子中间:说到那个字时当场做,不换气泡。\n例:【开心】今天也辛苦啦!<眨眼>要不要歇一会儿?\n词表(表情几秒后回到平常的脸;动作做一下就结束):\n表情:开心、眨眼、喜欢、爱心眼、害羞、惊讶、生气、难过、伤心、犯困、思考、得意、嘟嘴、哼、担心、认真、慌张、害怕、期待、星星眼、大哭、疑惑\n动作:点头、摇头、转圈、招手、鞠躬、发抖、扑腾、激动、跳舞、摇摆、小跳、跳起来、转身、张望、坐下、睡觉、晕\n标记要贴合回复的情绪,比如:被夸→【害羞】哪、哪有啦…;被问难题→【认真】让我想想…;听到好消息→【期待, 小跳】真的吗!";
var ACT_WORDS = {
  "开心": "happy",
  "高兴": "happy",
  "眨眼": "wink",
  "喜欢": "love",
  "爱心": "love",
  "爱心眼": "love",
  "害羞": "shy",
  "惊讶": "surprised",
  "吃惊": "surprised",
  "生气": "angry",
  "难过": "sad",
  "伤心": "sad",
  "犯困": "sleepy",
  "困": "sleepy",
  "思考": "thinking",
  "想想": "thinking",
  "得意": "smug",
  "嘚瑟": "smug",
  "嘟嘴": "pout",
  "哼": "pout",
  "担心": "worried",
  "着急": "worried",
  "认真": "determined",
  "坚定": "determined",
  "慌张": "flustered",
  "窘": "flustered",
  "害怕": "scared",
  "吓到": "scared",
  "期待": "excited",
  "星星眼": "excited",
  "大哭": "cry",
  "哭": "cry",
  "疑惑": "confused",
  "问号": "confused",
  "平静": "neutral",
  "站起": "stand",
  "站": "stand",
  "跳": "jump",
  "跳起来": "jump",
  "小跳": "hop",
  "蹦": "hop",
  "张望": "look",
  "看看": "look",
  "转身": "turn",
  "点头": "nod",
  "摇头": "shake",
  "转圈": "spin",
  "坐下": "sit",
  "坐": "sit",
  "睡觉": "sleep",
  "睡": "sleep",
  "晕": "dizzy",
  "转晕": "dizzy",
  "走走": "walk",
  "散步": "walk",
  "跑": "run",
  "跑起来": "run",
  "招手": "wave",
  "打招呼": "wave",
  "鞠躬": "bow",
  "发抖": "shiver",
  "哆嗦": "shiver",
  "扑腾": "flap",
  "激动": "flap",
  "跳舞": "dance",
  "摇摆": "dance",
  "happy": "happy",
  "wink": "wink",
  "love": "love",
  "shy": "shy",
  "surprised": "surprised",
  "angry": "angry",
  "sad": "sad",
  "sleepy": "sleepy",
  "thinking": "thinking",
  "excited": "excited",
  "determined": "determined",
  "cry": "cry",
  "confused": "confused",
  "nod": "nod",
  "shake": "shake",
  "spin": "spin",
  "wave": "wave",
  "bow": "bow",
  "dance": "dance",
  "jump": "jump"
};
var VOCAB_SECONDS = {
  neutral: 0.9,
  happy: 0.9,
  wink: 0.9,
  love: 0.9,
  shy: 0.9,
  surprised: 0.9,
  angry: 0.9,
  sad: 0.9,
  sleepy: 0.9,
  thinking: 0.9,
  smug: 0.9,
  pout: 0.9,
  worried: 0.9,
  determined: 0.9,
  flustered: 0.9,
  scared: 0.9,
  excited: 0.9,
  cry: 0.9,
  confused: 0.9,
  stand: 1.2,
  jump: 1.2,
  hop: 0.9,
  look: 2.7,
  turn: 0.4,
  nod: 0.8,
  shake: 0.8,
  spin: 0.8,
  sit: 0.8,
  sleep: 0.8,
  dizzy: 3.2,
  walk: 12,
  run: 12,
  wave: 1.7,
  bow: 1.7,
  shiver: 1.9,
  flap: 1.5,
  dance: 3.4
};
var LLM_KEY = "koda-pet.llm";
var LLM_PROVIDERS = [
  { id: "deepseek", label: "DeepSeek", url: "https://api.deepseek.com", model: "deepseek-flash" },
  { id: "openai", label: "OpenAI", url: "https://api.openai.com/v1", model: "gpt-6-luna" },
  { id: "anthropic", label: "Anthropic", url: "https://api.anthropic.com", model: "claude-haiku-5-5" },
  { id: "gemini", label: "Google Gemini", url: "https://generativelanguage.googleapis.com", model: "gemini-3.5-flash-lite" },
  { id: "qwen", label: "通义千问", url: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen3.8-flash" },
  { id: "kimi", label: "Kimi", url: "https://api.moonshot.cn/v1", model: "kimi-k3" },
  { id: "minimax", label: "MiniMax", url: "https://api.minimax.chat/v1", model: "MiniMax-M3" },
  { id: "zhipu", label: "智谱 GLM", url: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-flash", cors: false },
  { id: "custom", label: "自定义", url: "" }
];
var LLM_DEFAULT_URLS = Object.fromEntries(LLM_PROVIDERS.map((p) => [p.id, p.url]));
var LLM_DEFAULT_MODELS = Object.fromEntries(LLM_PROVIDERS.map((p) => [p.id, p.model || ""]));
var webglOK = (() => {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
})();
var skip = () => matchMedia("(prefers-reduced-motion: reduce)").matches || !webglOK;
var pageW = () => document.documentElement.clientWidth || innerWidth;
var loadBitmap = async (url) => {
  for (let i = 0; i < 2; i++) {
    try {
      const c = new AbortController();
      const timer = setTimeout(() => c.abort(), 2e4);
      const r = await fetch(url, { signal: c.signal }).finally(() => clearTimeout(timer));
      if (!r.ok) throw new Error("HTTP " + r.status);
      const blob = await r.blob();
      if (!blob.size) throw new Error("空响应");
      return await createImageBitmap(blob);
    } catch (e) {
      if (i === 1) throw e;
    }
  }
};
var fetchT = (url, opts, ms = 3e4) => {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), ms);
  return fetch(url, { ...opts, signal: c.signal }).finally(() => clearTimeout(timer));
};
var readCfg = () => {
  try {
    return JSON.parse(localStorage.getItem(LLM_KEY) || "null");
  } catch {
    return null;
  }
};
var instances = [];
var activeDown = null;
var cursorSet = false;
var sharedInstalled = false;
async function init(cfg = {}) {
  const pets = Array.isArray(cfg.pets) && cfg.pets.length ? cfg.pets : cfg.pet ? [cfg.pet] : ["whale"];
  installShared();
  const results = await Promise.all(pets.map((p, i) => createPetInstance(String(p), cfg, i)));
  const ok = results.filter(Boolean);
  const want = pets.includes("whale") ? "whale" : pets[0];
  const primary = ok.find((x) => x.pet === want) || ok[0];
  return primary ? primary.ctl : null;
}
async function createPetInstance(petType, cfg, seq) {
  if (instances.some((x) => x.pet === petType)) return null;
  const def = PET_DEFS[petType];
  if (!def) {
    console.warn("[大肥鱼] 未知宠物类型:", petType);
    return null;
  }
  if (skip()) return null;
  const base = String(cfg.base || "");
  if (!base) throw new Error("[大肥鱼] init() 需要 cfg.base(资源根 URL)");
  const root = new URL(def.root, base);
  const stage = document.createElement("div");
  stage.id = def.stageId;
  stage.style.zIndex = String(cfg.z > 0 ? Math.floor(cfg.z) : 9999);
  stage.innerHTML = '<svg aria-hidden="true"><ellipse class="shadow" cx="0" cy="0" rx="0" ry="0"/><g class="pet"></g><g class="fx"></g></svg>';
  (document.body || document.documentElement).appendChild(stage);
  const svgEl = stage.querySelector("svg");
  const petScale = () => {
    const k = cfg.scale > 0 ? cfg.scale : 1;
    const big = innerWidth >= 2400 && innerHeight >= 1300 ? 1.35 : innerWidth >= 1900 && innerHeight >= 1e3 ? 1.2 : innerWidth >= 1600 && innerHeight >= 860 ? 1.1 : 1;
    const small = innerWidth <= 600 ? 0.72 : 1;
    return k * 0.78 * big * small * (innerHeight < 650 ? 0.86 : 1);
  };
  const bounds = () => ({ W: pageW(), H: innerHeight, floorY: innerHeight - 26, S: petScale() });
  const fit = () => {
    const b = bounds();
    stage.style.width = `${b.W}px`;
    stage.style.height = `${b.H}px`;
    svgEl.setAttribute("width", b.W);
    svgEl.setAttribute("height", b.H);
  };
  fit();
  addEventListener("resize", () => {
    fit();
    if (ctl) ctl.resize();
  });
  const petLoadImage = async (u) => {
    const url = String(u);
    try {
      return await loadBitmap(url);
    } catch (e) {
      if (!/HTTP 404/.test(String(e && e.message || e))) throw e;
    }
    const m = url.match(/\/schemes\/[^/]+\/((?:tex|feat)\/.+)$/);
    if (m) return loadBitmap(new URL(m[1], root).href);
    throw new Error("HTTP 404: " + url);
  };
  const saved = (() => {
    try {
      return localStorage.getItem(def.dressKey) || (petType === "whale" ? cfg.outfit : cfg.kittenScheme) || def.defaultDress;
    } catch {
      return petType === "whale" ? cfg.outfit : cfg.kittenScheme || def.defaultDress;
    }
  })();
  let savedDress = petType === "whale" ? saved.includes("-") ? saved : saved + "-maid" : saved;
  const die = () => {
    stage.remove();
  };
  let ctl = null;
  try {
    let figure;
    if (petType === "whale") {
      figure = createWhaleFigure(root, { scheme: savedDress, loadImage: petLoadImage });
    } else {
      figure = (async () => {
        const model = await (await fetchT(new URL("model.json", root).href, {}, 2e4)).json();
        return createKittenBody(root, {
          model,
          scheme: savedDress,
          loadImage: petLoadImage,
          asset: (p) => new URL(p, root),
          host: {},
          kit: { createBody: (_h, o) => o.figure, envelope, STAND }
        });
      })();
    }
    ctl = createPet(
      { petG: stage.querySelector(".pet"), shadowEl: stage.querySelector(".shadow"), fxG: stage.querySelector(".fx") },
      {
        figure: await figure,
        sfx: { play() {
        } },
        // 组件默认安静
        roam: "free",
        // 自由闲逛
        bounds,
        onEvent: (type, detail) => onPetEvent(type, detail)
        // 独白:摸头/拎起/甩出/摔晕 → 台词反应
      }
    );
  } catch (e) {
    die();
    console.warn(`[大肥鱼] ${def.label} 初始化失败:`, e);
    return null;
  }
  const applyAccent = () => {
    try {
      const f2 = ctl.figure;
      const sc = (f2.schemes || []).find((s) => (f2.scheme || "").startsWith(s.id));
      const ac = f2.colors && f2.colors.z || sc && sc.accent || def.accentFallback;
      stage.style.setProperty("--k-accent", ac);
      [toolsEl, wardrobeEl, typeEl].forEach((el) => el && el.style.setProperty("--k-accent", ac));
    } catch {
    }
  };
  const bubbleEl = document.createElement("div");
  bubbleEl.className = "k-bubble";
  bubbleEl.hidden = true;
  stage.appendChild(bubbleEl);
  const placeBubble = () => {
    if (bubbleEl.hidden) return;
    const a = ctl.anchor();
    const w = bubbleEl.offsetWidth, h = bubbleEl.offsetHeight;
    const left = Math.round(Math.max(10, Math.min(a.x - w * 0.35, pageW() - w - 10)));
    bubbleEl.style.left = `${left}px`;
    bubbleEl.style.top = `${Math.round(Math.max(76, a.y - h - 14))}px`;
    bubbleEl.style.setProperty("--tail", `${Math.round(Math.max(18, Math.min(a.x - left, w - 18)))}px`);
  };
  let sayToken = 0;
  async function say(text, opts = {}) {
    if (dressingOn) {
      dressingPendingSay = { text, opts };
      return;
    }
    const tok = ++sayToken;
    bubbleEl.hidden = false;
    bubbleEl.classList.remove("out", "pop");
    void bubbleEl.offsetWidth;
    bubbleEl.classList.add("pop");
    bubbleEl.textContent = "";
    await sleep(60);
    let vi = 0;
    const anchors = opts.anchors || [];
    let af = 0;
    for (const ch of text) {
      if (tok !== sayToken) return;
      bubbleEl.textContent += ch;
      ctl.talk();
      vi++;
      while (af < anchors.length && anchors[af].at <= vi) queueActs(anchors[af++].actions);
      placeBubble();
      await sleep(STEP_MS * textSteps(ch));
    }
    const holdMs = opts.hold ?? Math.min(5200, 1500 + text.length * 90);
    const holdT0 = performance.now();
    while (performance.now() - holdT0 < holdMs) {
      if (tok !== sayToken) return;
      await sleep(100);
    }
    if (tok !== sayToken) return;
    bubbleEl.classList.add("out");
    bubbleEl.classList.remove("pop");
    await sleep(240);
    if (tok !== sayToken) return;
    bubbleEl.hidden = true;
  }
  const dressingEl = document.createElement("div");
  dressingEl.className = "k-bubble k-dressing";
  dressingEl.dataset.kind = "wait";
  dressingEl.hidden = true;
  dressingEl.setAttribute("aria-hidden", "true");
  dressingEl.innerHTML = '<span class="status-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4M9 6h6M9 19h6"/></svg></span><span class="status-text">正在换衣服…</span>';
  stage.appendChild(dressingEl);
  const placeDressing = () => {
    const a = ctl.anchor(), w = dressingEl.offsetWidth, h = dressingEl.offsetHeight;
    const left = Math.max(10, Math.min(a.x - w * 0.3, Math.max(10, pageW() - w - 10)));
    dressingEl.style.left = `${Math.round(left)}px`;
    dressingEl.style.top = `${Math.round(Math.max(76, a.y - h - 16))}px`;
    dressingEl.style.setProperty("--tail", `${Math.max(22, Math.min(a.x - left, w - 22))}px`);
  };
  let dressingGen = 0, dressingOn = false, dressingPendingSay = null;
  const dressingShow = () => {
    const gen = ++dressingGen;
    sayToken++;
    bubbleEl.hidden = true;
    bubbleEl.classList.remove("pop", "out");
    dressingOn = true;
    dressingEl.hidden = false;
    dressingEl.classList.remove("pop");
    void dressingEl.offsetWidth;
    dressingEl.classList.add("pop");
    placeDressing();
    return gen;
  };
  const dressingEnd = (gen) => {
    if (gen !== dressingGen) return;
    dressingOn = false;
    dressingEl.hidden = true;
    dressingEl.classList.remove("pop");
    if (dressingPendingSay) {
      const pend = dressingPendingSay;
      dressingPendingSay = null;
      say(pend.text, pend.opts);
    }
  };
  const dressingFrame = () => {
    if (!dressingOn) return;
    dressingEl.hidden = !bubbleEl.hidden;
    if (!dressingEl.hidden) placeDressing();
  };
  const b0 = bounds();
  ctl.pet.x = b0.W + 150;
  ctl.pet.facing = -1;
  ctl.holdRoam(6);
  ctl.walkTo(Math.round(b0.W * 0.62), true, "enter-run");
  requestAnimationFrame(() => stage.classList.add("on"));
  const DEFAULT_LINES = {
    greet: {
      morning: ["早上好!新的一天也要元气满满~", "早呀!我刚从屏幕边上醒过来~"],
      noon: ["中午好~记得吃午饭哦", "午安~要不要摸摸我的头,休息一下?"],
      afternoon: ["下午好~累了我陪你一会儿", "下午茶时间到啦,摸摸我充充电~"],
      evening: ["晚上好,今天也辛苦啦~", "晚上好呀~慢慢逛,别着急"],
      night: ["夜深了还在看页面呀,早点休息哦", "这么晚还没睡?那我陪你一会儿~"]
    },
    idle: [
      "我就在这儿,想聊天就戳戳我~",
      "摸摸我的头,会有惊喜哦~",
      "按住我可以拖走,甩出去我会翻跟头~",
      "双击我会换新衣服哦~",
      "无聊的话,和我聊聊天呀~",
      "今天也辛苦啦~",
      "Zzz……(打了个哈欠)",
      "这片页面挺舒服的,我就住这儿了~"
    ],
    touch: {
      pet: ["嘿嘿,好舒服~", "再摸摸嘛~", "最喜欢摸头了!", "爱心都冒出来啦~"],
      grab: ["哇!你要带我去哪儿?", "别拎我呀——好吧,抓稳了~", "起飞!"],
      throw: ["呀啊啊——", "我会飞啦!"],
      crash: ["晕了晕了……下次轻一点嘛", "眼冒金星……"],
      poke: ["戳我干嘛~", "咦?找我玩呀?", "在的在的,有什么吩咐?"]
    }
  };
  const DEFAULT_LINES_KITTEN = {
    greet: {
      morning: ["喵~早呀!今天也从耳朵开始精神满满", "早安!哈基米已就位,喵~"],
      noon: ["喵~午饭时间,要不要分我一口?", "中午好~我在打盹,喵……"],
      afternoon: ["下午好喵~陪我玩一会儿嘛", "喵!下午的阳光真舒服~"],
      evening: ["晚上好喵~今天也辛苦啦", "喵~晚上好,耳朵竖起来陪你了"],
      night: ["喵……这么晚还不睡?我陪你", "夜深了喵~别熬太久哦"]
    },
    idle: [
      "喵~尾巴不小心扫到页面了",
      "耳朵痒痒的,是不是有人在说我喵?",
      "按住我可以拖走,我会装作不情愿的喵~",
      "那家伙(鲸鱼)占的地方真大喵……",
      "无聊的话,戳戳我的耳朵呀~",
      "喵呜……Zzz",
      "这里蹲着刚刚好,喵~"
    ],
    touch: {
      pet: ["喵呜~耳朵后面最舒服了", "呼噜呼噜……别停喵", "毛都要被摸顺啦,喵~"],
      grab: ["喵!放爪……放我下来!", "不情愿地被拎起来了,喵……"],
      throw: ["喵啊啊——尾巴救命!", "我又不是毛线球,喵!"],
      crash: ["四脚朝天……喵……", "胡子都摔歪了,喵……"],
      poke: ["喵?叫我?", "戳戳戳,戳什么喵~", "在的喵,有何贵干?"]
    }
  };
  const LINES = JSON.parse(JSON.stringify(petType === "kitten" ? DEFAULT_LINES_KITTEN : DEFAULT_LINES));
  const linesReady = cfg.lines ? fetchT(String(new URL(String(cfg.lines), location.href)), {}, 1e4).then((r) => {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }).then((j) => {
    const merge = (dst, src) => {
      for (const k in src) {
        if (Array.isArray(src[k])) dst[k] = (dst[k] || []).concat(src[k].filter(Boolean));
        else if (src[k] && typeof src[k] === "object") merge(dst[k] = dst[k] || {}, src[k]);
      }
    };
    merge(LINES, j);
  }).catch((e) => console.warn("[大肥鱼] 台词文件加载失败,用内置默认台词:", e)) : Promise.resolve();
  const canTalk = () => !dressingOn && !chatBusy && bubbleEl.hidden && (!typeEl || typeEl.hidden) && !holding && document.visibilityState === "visible" && !(ctl.busy && ctl.busy()) && !instances.some((o) => o !== inst && o.bubbleVisible());
  const eventCool = {};
  function onPetEvent(type, detail) {
    if (type !== "touch" || !detail) return;
    const kind = detail.kind;
    if (kind === "poke") return;
    const pool = LINES.touch[kind];
    if (!pool || !pool.length) return;
    if (chatBusy || touchBusy) return;
    const now = performance.now();
    if (now < (eventCool[kind] || 0)) return;
    eventCool[kind] = now + (kind === "pet" ? 2e4 : 3e4);
    say(pick(pool), { hold: 1600 });
  }
  const greetPool = () => {
    const h = (/* @__PURE__ */ new Date()).getHours();
    return h < 5 ? LINES.greet.night : h < 11 ? LINES.greet.morning : h < 14 ? LINES.greet.noon : h < 18 ? LINES.greet.afternoon : LINES.greet.evening;
  };
  setTimeout(() => {
    if (canTalk()) say(pick(greetPool()), { hold: 2600 });
  }, def.greetDelay);
  let idleAt = def.idleStart;
  const restylePet = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cv = stage.querySelector("canvas");
    cv && cv.animate && cv.animate([
      { transform: "scale(1)", transformOrigin: "50% 100%" },
      { transform: "scale(1.03, .96)", transformOrigin: "50% 100%", offset: 0.35 },
      { transform: "scale(1)", transformOrigin: "50% 100%" }
    ], { duration: 280, easing: "ease-out" });
  };
  const applyDress = (id, fade) => {
    if (id === savedDress) return;
    const gen = dressingShow();
    restylePet();
    const p = ctl.figure.setScheme(id, fade ? { fade: 0.4 } : void 0);
    p.then(() => {
      dressingEnd(gen);
      applyAccent();
      setTimeout(() => ctl.figure.refresh && ctl.figure.refresh(), 150);
    }, () => {
      dressingPendingSay = null;
      dressingEnd(gen);
      say("衣服还没拿到，再点一次试试。", { hold: 4e3 });
    });
    savedDress = id;
    try {
      localStorage.setItem(def.dressKey, id);
    } catch {
    }
    if (wardrobeEl) wardrobeEl.querySelectorAll("[data-dress]").forEach((b) => b.classList.toggle(
      "on",
      def.hasOutfits ? b.dataset.outfit ? b.dataset.outfit === id.split("-")[1] : b.dataset.dress === id.split("-")[0] : b.dataset.dress === id
    ));
  };
  let wardrobeEl = null;
  const placeWardrobe = () => {
    if (!wardrobeEl || wardrobeEl.hidden) return;
    const w = wardrobeEl.offsetWidth, W = pageW(), x = Math.round(ctl.pet.x);
    const left = x - 64 - w >= 8 ? x - 64 - w : x + 64;
    wardrobeEl.style.left = `${Math.max(8, Math.min(left, W - w - 8))}px`;
  };
  const closeWardrobe = () => {
    if (wardrobeEl) {
      wardrobeEl.hidden = true;
      wardrobeEl.classList.remove("open");
    }
    toolsMuted = true;
    toolsUntil = 0;
  };
  const openWardrobe = () => {
    if (!wardrobeEl) return;
    closeWheel();
    wardrobeEl.hidden = false;
    wardrobeEl.classList.add("open");
    const [s0, o0] = savedDress.split("-");
    wardrobeEl.querySelectorAll("[data-dress]").forEach((b) => b.classList.toggle(
      "on",
      def.hasOutfits ? b.dataset.outfit ? b.dataset.outfit === o0 : b.dataset.dress === s0 : b.dataset.dress === savedDress
    ));
    placeWardrobe();
    say(pick(["要给我换个新造型吗？", "今天想让我穿哪一套？", "这件好看吗？"]), { hold: 2400 });
  };
  (function buildWardrobe() {
    wardrobeEl = document.createElement("div");
    wardrobeEl.className = "k-wardrobe";
    wardrobeEl.hidden = true;
    const thumb = (n) => new URL(`assets/${petType}/thumbs/${n}.png`, base).href;
    const sw = (def.hasOutfits ? W_SCHEMES : KITTEN_W_SCHEMES).map((sc) => `<button type="button" class="kw-card" data-dress="${sc.id}" title="${sc.label}"><img src="${thumb(sc.id)}" alt="${sc.label}"><span>${sc.label}</span></button>`).join("");
    const of = def.hasOutfits ? W_OUTFITS.map((o) => `<button type="button" data-dress="deepseek-${o.id}" data-outfit="${o.id}">${o.label}</button>`).join("") : "";
    wardrobeEl.innerHTML = '<div class="kw-head">换装<button type="button" class="kw-close" aria-label="关闭">×</button></div><div class="kw-sec">配色</div><div class="kw-row kw-schemes">' + sw + "</div>" + (of ? '<div class="kw-sec">服装</div><div class="kw-row kw-outfits">' + of + "</div>" : "");
    wardrobeEl.querySelector(".kw-close").addEventListener("click", closeWardrobe);
    wardrobeEl.querySelectorAll("[data-dress]").forEach((btn) => btn.addEventListener("click", () => {
      if (!def.hasOutfits) {
        applyDress(btn.dataset.dress, true);
        return;
      }
      const [curScheme, curOutfit] = savedDress.split("-");
      const id = btn.dataset.outfit ? `${curScheme}-${btn.dataset.outfit}` : `${btn.dataset.dress}-${curOutfit}`;
      applyDress(id, !btn.dataset.outfit);
    }));
    stage.appendChild(wardrobeEl);
  })();
  const toggleWardrobe = () => {
    if (wardrobeEl.hidden) openWardrobe();
    else closeWardrobe();
  };
  const isMobileLike = () => innerWidth <= 600 || matchMedia("(pointer: coarse)").matches;
  let wheelEl = null, wheelAt = 0, wheelTimer = 0, wheelAcc = 0, wheelLastX = 0, wheelDrag = 0, wheelUntil = 0;
  const closeWheel = (mute) => {
    clearTimeout(wheelTimer);
    wheelTimer = 0;
    if (wheelEl) {
      wheelEl.remove();
      wheelEl = null;
      if (mute) {
        toolsMuted = true;
        toolsUntil = 0;
      }
    }
  };
  const drawWheel = () => {
    if (!wheelEl) return;
    const n = wheelEl.children.length;
    [...wheelEl.children].forEach((b, i) => {
      const d = ((i - wheelAt) % n + n + Math.floor(n / 2)) % n - Math.floor(n / 2);
      const an = Math.abs(d);
      b.style.transform = `translate(-50%,-50%) translateX(${d * 54}px) scale(${Math.max(0.6, 1 - 0.14 * an)})`;
      b.style.opacity = String([1, 0.55, 0.3, 0.12][an] ?? 0);
      b.style.zIndex = String(10 - an);
      b.style.pointerEvents = an > 3 ? "none" : "";
      b.classList.toggle("on", d === 0);
    });
  };
  const placeWheel = () => {
    if (!wheelEl) return;
    const a = ctl.anchor(), w = wheelEl.offsetWidth, h = wheelEl.offsetHeight;
    wheelEl.style.left = `${Math.max(8, Math.min(Math.round(a.x - w / 2), pageW() - w - 8))}px`;
    wheelEl.style.top = `${Math.max(60, Math.round(a.y - h - 22))}px`;
  };
  const wearWheel = (look) => {
    clearTimeout(wheelTimer);
    wheelTimer = 0;
    if (look === savedDress) return;
    if (def.hasOutfits) {
      const [nextS, nextO] = look.split("-");
      const [, curO] = savedDress.split("-");
      applyDress(look, nextO === curO);
    } else {
      applyDress(look, true);
    }
  };
  const spinTo = (i) => {
    if (!wheelEl) return;
    if (i !== wheelAt) {
      wheelAt = i;
      drawWheel();
    }
    wheelUntil = performance.now() + 8e3;
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => {
      const n = wheelEl ? wheelEl.children.length : 0;
      const b = wheelEl && wheelEl.children[(wheelAt % n + n) % n];
      if (b) wearWheel(b.dataset.look);
    }, 300);
  };
  const openWheel = () => {
    closeWheel();
    if (wardrobeEl) {
      wardrobeEl.hidden = true;
      wardrobeEl.classList.remove("open");
    }
    wheelAcc = 0;
    wheelDrag = 0;
    const cur = savedDress;
    wheelEl = document.createElement("div");
    wheelEl.className = "k-wheel";
    const items = [];
    const thumb = (n) => new URL(`assets/${petType}/thumbs/${n}.png`, base).href;
    if (def.hasOutfits) {
      W_OUTFITS.forEach((o) => W_SCHEMES.forEach((s) => items.push({
        look: `${s.id}-${o.id}`,
        label: s.label,
        th: thumb(`${s.id}-${o.id}`)
      })));
    } else {
      KITTEN_SCHEMES.forEach((s) => items.push({
        look: s,
        label: (KITTEN_W_SCHEMES.find((x) => x.id === s) || {}).label || s,
        th: thumb(s)
      }));
    }
    wheelEl.style.width = `${(2 * 3 + 1) * 54}px`;
    items.forEach((it) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "k-wheel-item";
      b.dataset.look = it.look;
      b.title = it.label;
      b.innerHTML = `<img draggable="false" src="${it.th}" alt="${it.label}"><span>${it.label}</span>`;
      wheelEl.appendChild(b);
    });
    stage.appendChild(wheelEl);
    wheelAt = Math.max(0, items.findIndex((it) => it.look === cur));
    drawWheel();
    placeWheel();
    wheelUntil = performance.now() + 8e3;
    say(pick(["头顶这排都是我,挑一个吧~", "拨一拨这排形象,看中哪个点哪个~"]), { hold: 1600 });
    wheelEl.addEventListener("pointerdown", (e) => {
      wheelLastX = e.clientX;
      wheelDrag = 0;
      wheelEl.setPointerCapture(e.pointerId);
    });
    wheelEl.addEventListener("pointermove", (e) => {
      if (!wheelEl.hasPointerCapture || !wheelEl.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - wheelLastX;
      wheelLastX = e.clientX;
      wheelDrag += Math.abs(dx);
      wheelAcc += dx;
      while (Math.abs(wheelAcc) >= 54) {
        spinTo(wheelAt + (wheelAcc < 0 ? 1 : -1));
        wheelAcc -= 54 * Math.sign(wheelAcc);
      }
    });
    wheelEl.addEventListener("pointerup", (e) => {
      if (wheelDrag >= 12) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const b = el && el.closest && el.closest(".k-wheel-item");
      if (!b || !wheelEl.contains(b)) return;
      const n = wheelEl.children.length;
      const cur2 = (wheelAt % n + n) % n;
      const c = [...wheelEl.children].indexOf(b);
      wheelAt += ((c - cur2) % n + n + Math.floor(n / 2)) % n - Math.floor(n / 2);
      drawWheel();
      wearWheel(b.dataset.look);
    });
  };
  let toolsEl = null, toolsOn = false, toolsUntil = 0, toolsMuted = false, overTools = false, toolsOnBuilt = false;
  const toolsAnim = { enter: 0, leave: 0 };
  const showTools = (on) => {
    if (on) {
      if (toolsEl.classList.contains("leaving")) {
        clearTimeout(toolsAnim.leave);
        toolsEl.classList.remove("leaving");
      }
      if (toolsEl.classList.contains("on")) return;
      toolsEl.classList.add("on", "entering");
      clearTimeout(toolsAnim.enter);
      toolsAnim.enter = setTimeout(() => toolsEl.classList.remove("entering"), 600);
    } else {
      if (!toolsEl.classList.contains("on") || toolsEl.classList.contains("leaving")) return;
      clearTimeout(toolsAnim.enter);
      toolsEl.classList.remove("entering");
      toolsEl.classList.add("leaving");
      toolsAnim.leave = setTimeout(() => toolsEl.classList.remove("on", "leaving"), 160);
    }
  };
  const placeTools = () => {
    const a = ctl.anchor(), w = toolsEl.offsetWidth, h = toolsEl.offsetHeight, b = bounds();
    const top = Math.round(Math.max(80, Math.min((a.y + b.floorY) / 2 - h / 2, b.floorY - h - 10)));
    const x = Math.round(ctl.pet.x);
    const left = x + 58 + w <= b.W - 8 ? x + 58 : x - 58 - w;
    toolsEl.style.left = `${Math.max(8, Math.min(left, b.W - w - 8))}px`;
    toolsEl.style.top = `${top}px`;
    toolsEl.style.setProperty("--k-dx", left > x ? "-16px" : "16px");
  };
  const muteTools = () => {
    toolsMuted = true;
    toolsUntil = 0;
  };
  (function buildTools() {
    const acts = cfg.tools === void 0 ? ["dress", "dance", "chat", "settings"] : String(cfg.tools).split(",").map((s) => s.trim()).filter(Boolean);
    if (!acts.length) return;
    const I = {
      // 线性图标:T恤=换装,心电图=跳舞,气泡=聊天,滑杆=设置
      dress: '<svg viewBox="0 0 20 20"><path d="M6.6 2.6 10 4.7l3.4-2.1 4 3.4-2.4 2.2V17H5V8.2L2.6 6z"/></svg>',
      dance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2-7 4 14 2-7h6"/></svg>',
      chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.5h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-4.5 3.5v-3.5H6a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3z"/></svg>',
      settings: '<svg viewBox="0 0 20 20"><path d="M3 6h14M3 10h14M3 14h14"/><circle class="knob" cx="7" cy="6" r="2"/><circle class="knob" cx="13" cy="10" r="2"/><circle class="knob" cx="6" cy="14" r="2"/></svg>'
    };
    const ACT_FN = {
      dress: () => {
        if (isMobileLike()) openWheel();
        else toggleWardrobe();
      },
      dance: () => {
        ctl.act("dance");
        say(pick(["看我跳一个~", "啦啦啦~", petType === "kitten" ? "喵~,舞起来~" : "数据不说谎,舞步也不说谎~"]));
      },
      chat: () => {
        if (typeEl && !typeEl.hidden) closeType();
        else openChat();
      },
      settings: () => {
        if (settingsEl && !settingsEl.hidden) closeSettings();
        else openSettings();
      }
    };
    const LABELS = { dress: "换装", dance: "跳个舞", chat: "聊聊天", settings: "设置" };
    toolsEl = document.createElement("div");
    toolsEl.className = "k-tools";
    toolsEl.innerHTML = acts.map((act) => I[act] ? `<button type="button" class="k-btn" data-act="${act}" aria-label="${LABELS[act] || act}" title="${LABELS[act] || act}">${I[act]}</button>` : "").join("");
    toolsEl.addEventListener("pointerenter", () => {
      overTools = true;
    });
    toolsEl.addEventListener("pointerleave", () => {
      overTools = false;
    });
    toolsEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".k-btn");
      if (!btn) return;
      const fn = ACT_FN[btn.dataset.act];
      if (fn) fn();
    });
    [...toolsEl.children].forEach((b, i) => b.style.setProperty("--i", String(i)));
    toolsEl.style.zIndex = String((cfg.z > 0 ? Math.floor(cfg.z) : 9999) + 2);
    document.body.appendChild(toolsEl);
    toolsOnBuilt = true;
  })();
  let lastTap = null, tapMark = null;
  const cycleOutfit = () => {
    if (def.hasOutfits) {
      const [sc, cur] = String(savedDress).split("-");
      const next = OUTFITS[(OUTFITS.indexOf(cur) + 1) % OUTFITS.length] || "maid";
      applyDress(`${sc}-${next}`, false);
    } else {
      const next = KITTEN_SCHEMES[(KITTEN_SCHEMES.indexOf(savedDress) + 1) % KITTEN_SCHEMES.length] || "original";
      applyDress(next, true);
    }
  };
  let typeEl = null, chatBusy = false;
  let chatHistory = [];
  let openChat = () => {
  };
  const closeType = () => {
    if (typeEl) typeEl.hidden = true;
    toolsMuted = true;
    toolsUntil = 0;
  };
  const fadeSaid = (pill) => {
    pill.classList.add("fading");
    setTimeout(() => pill.remove(), 260);
  };
  const saidPills = () => [...document.querySelectorAll(".k-said")].filter((p) => p.dataset.pet === petType);
  const addSaid = (text) => {
    const pill = document.createElement("div");
    pill.className = "k-said";
    pill.textContent = text;
    pill.dataset.pet = petType;
    pill.addEventListener("click", () => fadeSaid(pill));
    document.body.appendChild(pill);
    const a = ctl.anchor();
    pill.style.left = `${Math.max(10, Math.round(Math.min(a.x - pill.offsetWidth / 2, pageW() - pill.offsetWidth - 10)))}px`;
    pill.style.top = `${Math.round(Math.max(66, a.y - pill.offsetHeight - 52))}px`;
    pill.style.zIndex = String((cfg.z > 0 ? Math.floor(cfg.z) : 9999) + 3);
    const arr = saidPills();
    arr.forEach((el, i) => el.classList.toggle("older", i !== arr.length - 1));
    while (arr.length > 3) fadeSaid(arr[0]);
    setTimeout(() => {
      if (!chatBusy) fadeSaid(pill);
    }, 8e3);
  };
  (function buildChatUi() {
    typeEl = document.createElement("div");
    typeEl.className = "k-type";
    typeEl.hidden = true;
    typeEl.innerHTML = '<div class="kt-wait" hidden>她正在吐泡泡，稍等一下下…</div><div class="kt-form"><input type="text" maxlength="300" placeholder="和她说说…" autocomplete="off" /><button type="button" class="kt-send">发送</button></div>';
    document.body.appendChild(typeEl);
    const input = typeEl.querySelector("input");
    typeEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeType();
        e.stopPropagation();
      }
    });
    input.addEventListener("keydown", (e) => e.stopPropagation());
    const sendChat = async () => {
      if (chatBusy) return;
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      closeType();
      chatBusy = true;
      typeEl.querySelector(".kt-wait").hidden = false;
      try {
        addSaid(text);
        const llm = readCfg();
        if (!llm || !llm.apiKey) {
          say("我还不知道去哪找大脑——先点设置，填好提供商和 API Key 呀~", { hold: 2600 });
          openSettings();
          return;
        }
        await personaReady;
        chatHistory.push({ role: "user", content: text });
        try {
          ctl.doWord("thinking");
        } catch {
        }
        try {
          const beats = parseBeats(await llmCall(llm, chatHistory) || "……");
          const clean = await playBeats(beats, 2200) || "……";
          chatHistory.push({ role: "assistant", content: clean });
          if (chatHistory.length > 16) chatHistory = chatHistory.slice(-16);
          setTimeout(() => {
            saidPills().forEach(fadeSaid);
          }, 1e3);
          const performed = beats.some((b) => b.actions.length || b.anchors.length);
          if (!performed) {
            try {
              ctl.doWord("happy");
            } catch {
            }
          }
        } catch (err) {
          say("呜…大脑断线了（" + (err && err.message || "未知错误") + "）。检查一下设置里的地址和钥匙~", { hold: 2600 });
          setTimeout(() => {
            saidPills().forEach(fadeSaid);
          }, 1e3);
          try {
            ctl.doWord("sad");
          } catch {
          }
        }
      } finally {
        chatBusy = false;
        typeEl.querySelector(".kt-wait").hidden = true;
      }
    };
    typeEl.querySelector(".kt-send").addEventListener("click", sendChat);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        sendChat();
      }
      e.stopPropagation();
    });
    openChat = () => {
      instances.forEach((o) => {
        if (o !== inst) o.closeType();
      });
      typeEl.hidden = false;
      const a = ctl.anchor(), w = typeEl.offsetWidth;
      typeEl.style.left = `${Math.round(Math.max(10, Math.min(a.x - w * 0.4, pageW() - w - 10)))}px`;
      typeEl.style.top = `${Math.round(Math.max(70, a.y - typeEl.offsetHeight - 40))}px`;
      typeEl.style.zIndex = String((cfg.z > 0 ? Math.floor(cfg.z) : 9999) + 4);
      typeEl.querySelector(".kt-wait").hidden = !chatBusy;
      input.focus();
    };
  })();
  const personaText = { v: petType === "kitten" ? DEFAULT_PERSONA_KITTEN : DEFAULT_PERSONA };
  const personaReady = (petType === "kitten" ? cfg.personaKitten : cfg.persona) ? fetchT(String(new URL(String(petType === "kitten" ? cfg.personaKitten : cfg.persona), location.href)), {}, 1e4).then((r) => {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.text();
  }).then((t) => {
    if (t.trim()) personaText.v = t;
  }).catch((e) => console.warn("[大肥鱼] 人设文件加载失败,用内置默认人设:", e)) : Promise.resolve();
  const parseBeats = (reply) => {
    const s = String(reply || "");
    const idOf = (inner) => inner.split(/[,，、\s]+/).map((w) => ACT_WORDS[w.trim()]).filter(Boolean);
    const beats = [];
    let cur = { actions: [], text: "", anchors: [] };
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === "【") {
        const end = s.indexOf("】", i + 1);
        if (end < 0) {
          cur.text += s.slice(i);
          break;
        }
        if (cur.text.trim() || cur.anchors.length) beats.push(cur);
        cur = { actions: idOf(s.slice(i + 1, end)), text: "", anchors: [] };
        i = end + 1;
        continue;
      }
      if (ch === "<" || ch === "＜") {
        const close = ch === "<" ? ">" : "＞";
        const end = s.indexOf(close, i + 1);
        const inner = end < 0 ? "" : s.slice(i + 1, end);
        if (end < 0 || inner.length > 32 || /\n/.test(inner)) {
          cur.text += ch;
          i++;
          continue;
        }
        const acts2 = idOf(inner);
        if (acts2.length) cur.anchors.push({ at: cur.text.length, actions: acts2 });
        i = end + 1;
        continue;
      }
      cur.text += ch;
      i++;
    }
    beats.push(cur);
    const head = /^(?:\[|\(|（|\*)\s*([^\]\)）*]{1,8})\s*(?:\]|\)|）|\*)/;
    let m;
    while ((m = beats[0].text.match(head)) && ACT_WORDS[m[1].trim()]) {
      beats[0].actions.push(ACT_WORDS[m[1].trim()]);
      beats[0].text = beats[0].text.slice(m[0].length).trim();
    }
    return beats.filter((b) => b.text.trim() || b.actions.length || b.anchors.length);
  };
  const actQ = [];
  let actQUntil = 0;
  const queueActs = (ids) => {
    if (!ids?.length) return;
    actQ.push(...ids);
    try {
      ctl.holdRoam(8);
    } catch {
    }
  };
  const stepActs = (now) => {
    if (now < actQUntil || !actQ.length) return;
    if (ctl.busy && ctl.busy()) return;
    const a = actQ.shift();
    try {
      ctl.doWord(a);
    } catch {
    }
    actQUntil = now + (VOCAB_SECONDS[a] ?? 1) * 1e3;
  };
  const playBeats = async (beats, lastHold) => {
    let full = "";
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      queueActs(b.actions);
      if (b.text) {
        full += (full ? " " : "") + b.text;
        await say(b.text, { hold: i === beats.length - 1 ? lastHold : 900, anchors: b.anchors });
      }
    }
    return full;
  };
  async function llmCall(llm, history) {
    const sys = personaText.v + CHAT_PROTOCOL;
    const urlBase = (llm.baseUrl || LLM_DEFAULT_URLS[llm.provider] || "").replace(/\/+$/, "");
    const model = llm.model || LLM_DEFAULT_MODELS[llm.provider] || "";
    if (llm.provider === "anthropic") {
      const r2 = await fetchT(urlBase + "/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": llm.apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
        body: JSON.stringify({ model, max_tokens: 400, system: sys, messages: history })
      });
      if (!r2.ok) {
        const t = await r2.text().catch(() => "");
        throw new Error("HTTP " + r2.status + (t ? "：" + t.slice(0, 90) : ""));
      }
      const j2 = await r2.json();
      return (j2.content || []).map((c) => c.text || "").join("");
    }
    if (llm.provider === "gemini") {
      const r2 = await fetchT(`${urlBase}/v1beta/models/${model}:generateContent?key=${encodeURIComponent(llm.apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: sys }] },
          contents: history.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }))
        })
      });
      if (!r2.ok) {
        const t = await r2.text().catch(() => "");
        throw new Error("HTTP " + r2.status + (t ? "：" + t.slice(0, 90) : ""));
      }
      const j2 = await r2.json();
      return ((j2.candidates || [])[0] || { content: { parts: [] } }).content.parts.map((p) => p.text || "").join("");
    }
    const r = await fetchT(urlBase + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + llm.apiKey },
      body: JSON.stringify({ model, messages: [{ role: "system", content: sys }, ...history], max_tokens: 400, temperature: 0.8 })
    });
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      throw new Error("HTTP " + r.status + (t ? "：" + t.slice(0, 90) : ""));
    }
    const j = await r.json().catch(() => {
      throw new Error("响应不是 JSON");
    });
    return ((j.choices || [])[0] || { message: {} }).message.content || "";
  }
  let touchBusy = false, touchCoolUntil = 0, pokeTimer = 0;
  const maybeTouchSay = async () => {
    if (touchBusy || chatBusy || performance.now() < touchCoolUntil) return;
    if (!typeEl || !typeEl.hidden) return;
    const llm = readCfg();
    if (!llm || !llm.apiKey) {
      touchCoolUntil = performance.now() + 15e3;
      say(pick(LINES.touch.poke), { hold: 1800 });
      return;
    }
    touchBusy = true;
    touchCoolUntil = performance.now() + 15e3;
    try {
      await personaReady;
      const hist = chatHistory.slice(-4);
      const beats = parseBeats(await llmCall(llm, [...hist, { role: "user", content: "[touch] 用户刚才戳了你一下，用一两句话回应这个互动" }]) || "");
      await playBeats(beats, 1800);
    } catch {
    }
    touchBusy = false;
  };
  const pt = (e) => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  let holding = false, swallowClick = false, lastPt = { x: 0, y: 0, t: 0 };
  const claimDown = (p, e) => {
    const hit = !!ctl.pointerDown(p);
    if (!hit) return false;
    holding = true;
    tapMark = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    if (e.pointerType !== "mouse") toolsUntil = performance.now() + 4e3;
    swallowClick = true;
    e.preventDefault();
    document.documentElement.classList.add(GRAB_CLASS);
    return true;
  };
  const onMove = (p) => {
    lastPt = p;
    const cur = ctl.pointerMove(p);
    if (cur) toolsUntil = performance.now() + 800;
    return cur;
  };
  const releaseAt = (p) => {
    const quick = !!(tapMark && p.t - tapMark.t < 400 && Math.hypot(p.x - tapMark.x, p.y - tapMark.y) < 14);
    tapMark = null;
    if (quick && lastTap && p.t - lastTap.t < 400 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 20) {
      lastTap = null;
      clearTimeout(pokeTimer);
      cycleOutfit();
    } else if (quick) {
      lastTap = { t: p.t, x: p.x, y: p.y };
      clearTimeout(pokeTimer);
      pokeTimer = setTimeout(maybeTouchSay, 420);
    } else {
      lastTap = null;
      clearTimeout(pokeTimer);
    }
    holding = false;
    document.documentElement.classList.remove(GRAB_CLASS);
    ctl.pointerUp(p);
  };
  const closePanels = () => {
    if (wardrobeEl && !wardrobeEl.hidden) closeWardrobe();
    if (wheelEl) closeWheel(false);
    if (typeEl && !typeEl.hidden) closeType();
  };
  const bubbleVisible = () => !bubbleEl.hidden;
  const closeTypeFn = () => closeType();
  let last = 0;
  const frame = (t) => {
    const dt = Math.min(0.05, (t - last) / 1e3 || 0);
    last = t;
    ctl.step(dt);
    ctl.render();
    placeBubble();
    dressingFrame();
    placeWheel();
    placeWardrobe();
    stepActs(t);
    if (t > idleAt && canTalk()) {
      idleAt = performance.now() + 45e3 + Math.random() * 45e3;
      say(pick(LINES.idle), { hold: 2400 });
    }
    if (wheelEl && performance.now() > wheelUntil) closeWheel(true);
    if (toolsOnBuilt) {
      const overRect = (el, pad) => {
        if (!el || el.hidden) return false;
        const r = el.getBoundingClientRect();
        return !!lastPt && lastPt.x >= r.left - pad && lastPt.x <= r.right + pad && lastPt.y >= r.top - pad && lastPt.y <= r.bottom + pad;
      };
      const frozen = overTools || !!(lastPt && overRect(toolsEl, 24));
      const near = frozen || !!(lastPt && ctl.hitPet && ctl.hitPet(lastPt));
      if (!near) toolsMuted = false;
      if (near && !toolsMuted) toolsUntil = performance.now() + 800;
      const show = !holding && performance.now() < toolsUntil && !(ctl.busy && ctl.busy());
      if (show !== toolsOn) {
        toolsOn = show;
        showTools(show);
      }
      if (show && !frozen) placeTools();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  stage.addEventListener("webglcontextrestored", () => {
    setTimeout(() => {
      const gen = dressingShow();
      try {
        ctl.figure.setScheme(ctl.figure.scheme).then(() => dressingEnd(gen), () => dressingEnd(gen));
      } catch {
        dressingEnd(gen);
      }
    }, 200);
  }, true);
  const inst = {
    pet: petType,
    label: def.label,
    ctl,
    stage,
    say,
    bubbleVisible,
    closePanels,
    closeType: closeTypeFn,
    muteTools,
    claimDown,
    onMove,
    release: releaseAt,
    get holding() {
      return holding;
    },
    takeSwallow() {
      const s = swallowClick;
      swallowClick = false;
      return s;
    },
    onLeave() {
      ctl.pointerLeave();
      if (holding) releaseAt(lastPt);
    },
    engineUp(p) {
      ctl.pointerUp(p);
    }
  };
  instances.push(inst);
  applyAccent();
  return inst;
}
var ptOf = (e) => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });
function installShared() {
  if (sharedInstalled) return;
  sharedInstalled = true;
  addEventListener("pointerdown", (e) => {
    if (e.target.closest && e.target.closest(".k-btn, .k-wardrobe, .k-wheel, .k-type, .k-settings, .k-said")) return;
    const p = ptOf(e);
    const inst = instances.find((i) => i.ctl.hitPet && i.ctl.hitPet(p));
    if (!inst) {
      instances.forEach((i) => i.closePanels());
      return;
    }
    activeDown = inst;
    inst.claimDown(p, e);
  }, true);
  addEventListener("click", (e) => {
    if (!instances.some((i) => i.takeSwallow())) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener("pointermove", (e) => {
    const p = ptOf(e);
    let cur = null;
    for (const i of instances) {
      const c = i.onMove(p);
      if (c) cur = c;
    }
    if (cur) {
      document.body.style.cursor = cur;
      cursorSet = true;
    } else if (cursorSet) {
      document.body.style.cursor = "";
      cursorSet = false;
    }
  }, true);
  const finish = (e) => {
    const p = ptOf(e);
    if (activeDown && activeDown.holding) activeDown.release(p);
    else instances.forEach((i) => i.engineUp(p));
    if (!activeDown || !activeDown.holding) activeDown = null;
  };
  addEventListener("pointerup", finish, true);
  addEventListener("pointercancel", finish, true);
  document.addEventListener("touchmove", (e) => {
    if (instances.some((i) => i.holding)) e.preventDefault();
  }, { passive: false });
  document.addEventListener("contextmenu", (e) => {
    if (instances.some((i) => i.holding)) e.preventDefault();
  });
  document.documentElement.addEventListener("pointerleave", () => {
    instances.forEach((i) => i.onLeave());
    activeDown = null;
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      instances.forEach((i) => i.closePanels());
      closeSettings();
    }
  });
}
var settingsEl = null;
var openSettings = () => {
};
var closeSettings = () => {
  if (settingsEl) {
    settingsEl.hidden = true;
    settingsEl.classList.remove("open");
  }
  instances.forEach((i) => i.muteTools());
};
(function buildSettings() {
  settingsEl = document.createElement("div");
  settingsEl.className = "k-settings";
  settingsEl.hidden = true;
  settingsEl.innerHTML = '<div class="ks-head">设置<button type="button" class="ks-close" aria-label="关闭">×</button></div><label class="ks-row"><span>提供商</span><select class="ks-provider">' + LLM_PROVIDERS.map((p) => `<option value="${p.id}">${p.label}</option>`).join("") + '</select></label><label class="ks-row"><span>API Key</span><input class="ks-key" type="password" autocomplete="off" placeholder="sk-…" /></label><label class="ks-row"><span>接口地址</span><input class="ks-url" type="text" autocomplete="off" placeholder="留空用默认地址" /></label><label class="ks-row"><span>模型</span><input class="ks-model" type="text" autocomplete="off" placeholder="留空用默认模型" /></label><p class="ks-cors" hidden>⚠ 智谱的服务器不允许浏览器直连（跨域限制）：在「接口地址」填一个你的中转地址即可（如 Cloudflare Worker 反代），或改用 DeepSeek 等支持直连的提供商。</p><p class="ks-note">Key 只保存在你这台设备的浏览器里(localStorage),直连你选的提供商,不会经过本站或组件作者的任何服务器。</p><button type="button" class="ks-save">保存</button>';
  const append = () => {
    if (!settingsEl.isConnected) document.body.appendChild(settingsEl);
  };
  const $ = (s) => settingsEl.querySelector(s);
  const syncUrlHint = () => {
    const p = LLM_PROVIDERS.find((x) => x.id === $(".ks-provider").value);
    $(".ks-url").placeholder = p && p.url ? `默认 ${p.url}` : "https://…";
    $(".ks-model").placeholder = p && p.model ? `默认 ${p.model}` : "模型名…";
    const note = $(".ks-cors");
    if (note) note.hidden = !(p && p.cors === false);
  };
  $(".ks-provider").addEventListener("change", syncUrlHint);
  $(".ks-close").addEventListener("click", closeSettings);
  $(".ks-save").addEventListener("click", () => {
    const p = LLM_PROVIDERS.find((x) => x.id === $(".ks-provider").value) || LLM_PROVIDERS[0];
    try {
      localStorage.setItem(LLM_KEY, JSON.stringify({ provider: p.id, apiKey: $(".ks-key").value.trim(), baseUrl: $(".ks-url").value.trim(), model: $(".ks-model").value.trim() }));
    } catch {
    }
    const save = $(".ks-save");
    save.textContent = "已保存 ✓";
    save.classList.add("done");
    setTimeout(() => {
      save.textContent = "保存";
      save.classList.remove("done");
    }, 1600);
    if (instances[0]) instances[0].say(pick(["记住啦，谢谢投喂~", "好，钥匙收到啦~"]), { hold: 1800 });
  });
  openSettings = () => {
    append();
    const savedCfg = readCfg() || {};
    $(".ks-provider").value = LLM_PROVIDERS.some((p) => p.id === savedCfg.provider) ? savedCfg.provider : "deepseek";
    $(".ks-key").value = savedCfg.apiKey || "";
    $(".ks-url").value = savedCfg.baseUrl || "";
    $(".ks-model").value = savedCfg.model || "";
    syncUrlHint();
    settingsEl.hidden = false;
    settingsEl.classList.add("open");
    const r = settingsEl.getBoundingClientRect();
    settingsEl.style.left = `${Math.max(10, Math.round((pageW() - r.width) / 2))}px`;
    settingsEl.style.top = `${Math.max(70, Math.round((innerHeight - r.height) / 2))}px`;
    settingsEl.style.zIndex = "10004";
  };
})();
function idle(fn) {
  if ("requestIdleCallback" in window) requestIdleCallback(fn, { timeout: 3e3 });
  else setTimeout(fn, 1200);
}
var started = false;
var go = () => {
  if (!started && !window.__kodaPetManual && !skip()) {
    started = true;
    idle(() => init(window.__kodaPetCfg || {}).catch((e) => console.warn("[大肥鱼] 启动失败:", e)));
  }
};
if (document.readyState === "complete") go();
else {
  addEventListener("load", go, { once: true });
  setTimeout(go, 4e3);
}
window.KodaPet = {
  init,
  get ctl() {
    const i = instances.find((x) => x.pet === "whale") || instances[0];
    return i ? i.ctl : null;
  },
  get pets() {
    return Object.fromEntries(instances.map((i) => [i.pet, i.ctl]));
  },
  setOutfit(id, pet) {
    const i = pet ? instances.find((x) => x.pet === pet) : instances.find((x) => x.pet === "whale") || instances[0];
    if (!i || !i.ctl.figure) return Promise.reject(new Error("not ready"));
    return i.ctl.figure.setScheme(id);
  },
  say(text, pet) {
    const i = pet ? instances.find((x) => x.pet === pet) : instances[0];
    if (i) i.say(text, { hold: 2600 });
  }
};
export {
  init
};

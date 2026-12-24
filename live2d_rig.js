/* ==========================================================================
   《阿斯瓦隆的碎冠之歌》Live2D WebGL 引擎 v5.0（真实多层拆件 ArtMesh + v4.1 兼容）
   --------------------------------------------------------------------------
   [v5.0 真实 Live2D 多层拆件模式 — 已为塞拉妮雅 (serania) 启用原型]:
   严格参照 Live2D Cubism 规范渲染 12 张独立 Z 轴图层 + 独立网格变形器 + 物理摆链：
     z=0  01_back_hair    后发（独立摆链 + 反向 2.5D 视差，含肩后补绘零缝隙）
     z=1  02_body         躯干/礼服/银铃/延长颈部（胸腔呼吸 + 身体轻摆，绝不拉扯下巴！）
     z=2  04_sclera_L/R   左右眼白（随头部转动）
     z=3  05_iris_L/R     原画真实金紫虹膜（真 ParamEyeBallX/Y 视线追踪！位于头脸眼洞后自动裁切！）
     z=4  03_head_base    头脸/双耳/眉/鼻/口/洁净额头 + 精准镂空眼洞（绕颈轴独立旋转 + 纯UV口型）
     z=5  06_eyelid_L/R   原画真实上睫毛 + 眼皮网格（眨眼时弯曲下压遮住虹膜，绝不碰眉毛！）
     z=6  07_side_hair_L/R 左右颊侧编发（独立二阶物理摆链 + 前景视差）
     z=7  08_front_bangs  额前碎刘海与冠冕（最前景视差 + 轻盈微摆，始终位于眼皮前方绝不被眨眼擦伤！）
   --------------------------------------------------------------------------
   [v4.1 单层兼容模式 — 其余 16 张立绘待塞拉妮雅原型验货通过后统一升级]
   ========================================================================== */

(function () {
  "use strict";

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function lerp(a, b, t) { return a + (b - a) * t; }

  const IMG_CACHE = new Map();
  function loadSpriteImage(url, cb) {
    if (!url) return;
    const cached = IMG_CACHE.get(url);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      cb(cached);
      return;
    }
    const im = cached || new Image();
    if (!cached) {
      IMG_CACHE.set(url, im);
      im.src = url;
    }
    im.addEventListener("load", () => {
      if (im.naturalWidth > 0) cb(im);
    }, { once: true });
  }

  class Spring1D {
    constructor(k, d) {
      this.k = k;
      this.d = d;
      this.x = 0;
      this.v = 0;
    }
    impulse(dv) { this.v += dv; }
    step(target, dt) {
      const f = -this.k * (this.x - target) - this.d * this.v;
      this.v += f * dt;
      this.x += this.v * dt;
      return this.x;
    }
  }

  /* ==========================================================================
     PART 1: AUTHENTIC MULTI-LAYER LIVE2D CUBISM-STYLE ARTMESH ENGINE (v5.0)
     ========================================================================== */
  const ML_VS_SRC = `
    attribute vec2 a_pos;
    attribute vec2 a_uv;
    varying vec2 v_uv;
    void main() {
      v_uv = a_uv;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const ML_FS_SRC = `
    precision highp float;
    uniform sampler2D u_tex;
    uniform vec4 u_box;          // layer normalized box in full sprite (x0, y0, x1, y1)
    uniform float u_isHead;      // 1.0 only on headBase (dynamic eye-holes + moving curved lashes + mouth + blush)
    uniform vec4 u_mouth;        // x0, x1, y_mid, openAmt
    uniform vec4 u_eyeL;         // cx, cy, rx, ry
    uniform vec4 u_eyeR;         // cx, cy, rx, ry
    uniform vec2 u_eyeOpen;      // (eyeLOpen, eyeROpen)
    uniform vec2 u_eyeTilt;      // (tiltL, tiltR)
    uniform vec3 u_lashCol;      // exact per-character dark lash RGB
    uniform vec2 u_modelSize;    // (W, H) for 1px crisp anti-aliased eyelashes
    uniform float u_blush;
    uniform float u_moodSat;
    uniform float u_moodBright;
    uniform vec3 u_tint;
    uniform float u_tintMix;
    uniform float u_opacity;
    varying vec2 v_uv;

    float sstep(float e0, float e1, float x) {
      float t = clamp((x - e0) / max(1e-5, e1 - e0), 0.0, 1.0);
      return t * t * (3.0 - 2.0 * t);
    }

    vec4 applyDynamicEye(vec4 col, vec2 fullUv, vec4 eye, float tilt, float eyeOpen) {
      float dx = (fullUv.x - eye.x) / max(1e-5, eye.z);
      float ax = abs(dx);
      if (ax >= 1.18) return col;

      float aspect = u_modelSize.x / max(1.0, u_modelSize.y);
      float pxY = 1.0 / max(1.0, u_modelSize.y);
      float yTilt = tilt * (fullUv.x - eye.x) * aspect;
      float archUp = max(0.0, 1.0 - 0.88 * dx * dx);
      float archDn = max(0.0, 1.0 - 0.82 * dx * dx);
      float yUpOpen = eye.y + yTilt - eye.w * (0.82 * archUp + 0.04);
      float yDnOpen = eye.y + yTilt + eye.w * (0.68 * archDn + 0.02);
      float yClosed = eye.y + yTilt + eye.w * (0.24 - 0.22 * archUp);

      float yLid = mix(yClosed, yUpOpen, eyeOpen);
      float yBot = mix(yClosed, yDnOpen, clamp(eyeOpen * 1.45, 0.0, 1.0));

      // 1. Dynamic transparent eye opening strictly between yLid and yBot (0.00px aligned to sclera & moving iris!)
      float openGap = max(0.0, yBot - yLid);
      if (ax < 1.02 && openGap > pxY * 0.6) {
        float aTop = sstep(yLid - pxY * 0.4, yLid + pxY * 1.6, fullUv.y);
        float aBot = 1.0 - sstep(yBot - pxY * 1.6, yBot + pxY * 0.4, fullUv.y);
        float aSide = 1.0 - sstep(0.84, 1.02, ax);
        float hole = aTop * aBot * aSide;
        col.a *= (1.0 - hole);
      }

      // 2. Delicate lower-lash shadow along yBot when eye is open
      if (eyeOpen > 0.15) {
        float dBot = abs(fullUv.y - yBot) / (pxY * 1.6);
        float botM = (1.0 - sstep(0.25, 1.0, dBot)) * (1.0 - sstep(0.60, 0.96, ax)) * 0.36 * eyeOpen;
        col.rgb = mix(col.rgb, u_lashCol, botM);
      }

      // 3. Crisp tapered anime upper eyelash riding EXACTLY on live yLid(t) curve!
      float taper = pow(clamp(1.0 - (dx * 0.94) * (dx * 0.94), 0.0, 1.0), 0.65);
      float lashHalfTh = pxY * (1.05 + 1.85 * taper * (0.85 + 0.15 * eyeOpen));
      float dLid = abs(fullUv.y - (yLid - pxY * 0.4)) / max(1e-6, lashHalfTh);
      float lashM = (1.0 - sstep(0.42, 1.18, dLid)) * (1.0 - sstep(0.86, 1.08, ax));
      if (lashM > 0.001) {
        col.rgb = mix(col.rgb, u_lashCol, lashM);
        col.a = max(col.a, lashM);
      }

      // 4. Subtle anime double-eyelid crease line 4.8px above live yLid
      if (ax < 0.85) {
        float creaseY = yLid - pxY * (4.8 + 1.6 * eyeOpen);
        float dCr = abs(fullUv.y - creaseY) / (pxY * 1.15);
        float crM = (1.0 - sstep(0.2, 1.0, dCr)) * (1.0 - sstep(0.55, 0.85, ax)) * 0.24;
        col.rgb = mix(col.rgb, vec3(0.588, 0.463, 0.447), crM);
      }

      return col;
    }

    void main() {
      vec2 uv = v_uv;
      float mouthGapMask = 0.0;
      float mouthTn = 0.0;
      float mOpen = u_mouth.w;

      vec2 fullUv = mix(u_box.xy, u_box.zw, uv);

      // Authentic head-attached mouth deformer (splits artist's own painted lip curve + jaw drop!)
      if (u_isHead > 0.5 && mOpen > 0.01) {
        float mcx = (u_mouth.x + u_mouth.y) * 0.5;
        float mrx = max(1e-4, (u_mouth.y - u_mouth.x) * 0.5);
        float my = u_mouth.z;
        float ax = abs(fullUv.x - mcx) / mrx;
        if (ax < 1.38) {
          float arch = max(0.0, 1.0 - (ax * 0.98) * (ax * 0.98));
          float openH = clamp(mrx * 0.44, 0.0052, 0.0095) * mOpen * pow(arch, 0.72);
          float upOpen = openH * 0.24;
          float dnOpen = openH * 1.32;
          float envX = 1.0 - sstep(0.75, 1.34, ax);
          float yNose = my - 0.022;
          float yChin = my + 0.045;
          float boxH = max(1e-4, u_box.w - u_box.y);

          if (ax < 0.99 && fullUv.y > my - upOpen && fullUv.y < my + dnOpen && (upOpen + dnOpen) > 0.0001) {
            float tn = (fullUv.y - (my - upOpen)) / max(1e-5, upOpen + dnOpen);
            mouthTn = clamp(tn, 0.0, 1.0);
            float edgeY = clamp(min(tn / 0.16, (1.0 - tn) / 0.16), 0.0, 1.0);
            float edgeX = 1.0 - sstep(0.84, 0.99, ax);
            mouthGapMask = edgeY * edgeX * sstep(0.05, 0.24, mOpen);
          } else if (fullUv.y <= my - upOpen && fullUv.y > yNose) {
            float tUp = clamp((fullUv.y - yNose) / max(1e-5, (my - upOpen) - yNose), 0.0, 1.0);
            uv.y += (upOpen * pow(tUp, 1.3) * envX) / boxH;
          } else if (fullUv.y >= my + dnOpen && fullUv.y < yChin) {
            float tDn = clamp((yChin - fullUv.y) / max(1e-5, yChin - (my + dnOpen)), 0.0, 1.0);
            uv.y -= (dnOpen * pow(tDn, 1.25) * envX) / boxH;
          }
        }
      }

      vec4 col = texture2D(u_tex, clamp(uv, 0.0, 1.0));
      if (col.a < 0.008) discard;

      // Apply 0.00px-aligned dynamic eyelid holes + curved eyelashes directly in headBase UV space!
      if (u_isHead > 0.5) {
        col = applyDynamicEye(col, fullUv, u_eyeL, u_eyeTilt.x, u_eyeOpen.x);
        col = applyDynamicEye(col, fullUv, u_eyeR, u_eyeTilt.y, u_eyeOpen.y);
        if (col.a < 0.008) discard;
      }

      if (u_isHead > 0.5 && mouthGapMask > 0.001) {
        vec3 deepCol = vec3(0.49, 0.20, 0.24);
        vec3 tongueCol = vec3(0.82, 0.45, 0.48);
        vec3 teethCol = vec3(0.98, 0.95, 0.94);
        vec3 inner = mix(deepCol, tongueCol, sstep(0.45, 0.88, mouthTn));
        if (mOpen > 0.42) {
          float tw = (1.0 - sstep(0.16, 0.28, mouthTn)) * sstep(0.42, 0.72, mOpen);
          inner = mix(inner, teethCol, tw);
        }
        float rw = (1.0 - sstep(0.0, 0.14, mouthTn)) * 0.45;
        inner = mix(inner, vec3(0.24, 0.13, 0.16), rw);
        col.rgb = mix(col.rgb, inner, mouthGapMask);
      }

      if (u_isHead > 0.5 && u_blush > 0.02) {
        vec2 lc = vec2((fullUv.x - u_eyeL.x) / (u_eyeL.z * 1.45), (fullUv.y - (u_eyeL.y + u_eyeL.w * 1.65)) / (u_eyeL.w * 1.15));
        vec2 rc = vec2((fullUv.x - u_eyeR.x) / (u_eyeR.z * 1.45), (fullUv.y - (u_eyeR.y + u_eyeR.w * 1.65)) / (u_eyeR.w * 1.15));
        float bl = (exp(-dot(lc, lc) * 1.55) + exp(-dot(rc, rc) * 1.55)) * 0.26 * u_blush;
        col.rgb = mix(col.rgb, vec3(0.96, 0.45, 0.56), clamp(bl, 0.0, 0.34));
      }

      float lum = dot(col.rgb, vec3(0.299, 0.587, 0.114));
      vec3 rgb = mix(vec3(lum), col.rgb, u_moodSat) * u_moodBright;
      rgb = mix(rgb, rgb * u_tint, u_tintMix);
      gl_FragColor = vec4(rgb, col.a * u_opacity);
    }
  `;

  function buildGridIndices(cols, rows) {
    const idx = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i0 = r * (cols + 1) + c;
        const i1 = i0 + 1;
        const i2 = i0 + (cols + 1);
        const i3 = i2 + 1;
        idx.push(i0, i2, i1, i1, i2, i3);
      }
    }
    return new Uint16Array(idx);
  }

  const LAYER_ORDER = [
    "backHair",
    "body",
    "scleraL",
    "scleraR",
    "irisL",
    "irisR",
    "headBase",
    "sideHairL",
    "sideHairR",
    "frontBangs",
  ];

  const LAYER_GRID_RES = {
    backHair: [10, 14],
    body: [10, 14],
    scleraL: [4, 4],
    scleraR: [4, 4],
    irisL: [4, 4],
    irisR: [4, 4],
    headBase: [10, 10],
    sideHairL: [6, 12],
    sideHairR: [6, 12],
    frontBangs: [10, 8],
  };

  class Live2DMultiLayerActor {
    constructor(slotEl) {
      this.slotEl = slotEl;
      this.isMultiLayer = true;
      this.charId = null;
      this.spriteKey = null;
      this.model = null;
      this.expr = "neutral";
      this.isSpeaking = false;

      this.padX = 0.08;
      this.padTop = 0.05;

      // Standard Live2D Cubism Parameters (can be driven live by mouse/physics OR manually overridden in Inspector!)
      this.manualOverride = null; // optional object { angleX, angleY, angleZ, eyeBallX, eyeBallY, eyeLOpen, eyeROpen, mouthOpen, breath, blush, explode, hiddenLayers }
      this.time = Math.random() * 12;

      this.angleX = new Spring1D(38, 7.2);
      this.angleY = new Spring1D(38, 7.2);
      this.angleZ = new Spring1D(34, 6.4);
      this.bodyX = new Spring1D(24, 5.8);
      this.bounceY = new Spring1D(72, 8.0);

      // Independent Cubism-style 2-node Pendulum Physics per Hair Group!
      this.hairFront = new Spring1D(28, 4.2);
      this.hairSideL = new Spring1D(22, 3.4);
      this.hairSideR = new Spring1D(22, 3.4);
      this.hairBack = new Spring1D(16, 2.8);
      this.clothSwing = new Spring1D(18, 3.2);

      this.eyeBallX = 0;
      this.eyeBallY = 0;
      this.eyeLOpen = 1.0;
      this.eyeROpen = 1.0;
      this.blinkCooldown = 1.8 + Math.random() * 2.6;
      this.blinkPhase = -1;
      this.blinkDouble = false;
      this.mouthTarget = 0;
      this.mouthOpen = 0;
      this.blushAlpha = 0;
      this.idleGlanceX = 0;
      this.idleGlanceY = 0;
      this.glanceTimer = 2.2 + Math.random() * 3.0;

      this.wrapper = null;
      this.canvas = null;
      this.gl = null;
      this.glProg = null;
      this.glU = {};
      this.layerRes = {}; // key -> { img, tex, ready, dirty, cols, rows, vbuf, ibuf, icount, verts }
    }

    buildDOM(charId, expr, auraColor) {
      this.slotEl.innerHTML = `
        <div class="actor-rig live2d-rig live2d-v5" data-char="${charId}" data-expr="${expr || "neutral"}" style="--expr-aura:${auraColor}">
          <div class="actor-aura"></div>
          <div class="live2d-stage-box">
            <canvas class="live2d-mesh-canvas" aria-hidden="true"></canvas>
          </div>
        </div>
      `;
      this.wrapper = this.slotEl.querySelector(".live2d-stage-box");
      this.canvas = this.slotEl.querySelector(".live2d-mesh-canvas");
      this.initWebGL();
    }

    initWebGL() {
      if (!this.canvas) return;
      const gl = this.canvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: false,
        antialias: true,
      });
      if (!gl) return;

      const compile = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          console.warn("Live2D v5 shader compile error:", gl.getShaderInfoLog(sh));
          return null;
        }
        return sh;
      };
      const vs = compile(gl.VERTEX_SHADER, ML_VS_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, ML_FS_SRC);
      if (!vs || !fs) return;

      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

      gl.useProgram(prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const uNames = [
        "u_tex", "u_box", "u_isHead", "u_mouth", "u_eyeL", "u_eyeR",
        "u_eyeOpen", "u_eyeTilt", "u_lashCol", "u_modelSize",
        "u_blush", "u_moodSat", "u_moodBright", "u_tint", "u_tintMix", "u_opacity",
      ];
      this.glU = {};
      for (const n of uNames) this.glU[n] = gl.getUniformLocation(prog, n);
      gl.uniform1i(this.glU.u_tex, 0);

      this.aPos = gl.getAttribLocation(prog, "a_pos");
      this.aUv = gl.getAttribLocation(prog, "a_uv");
      this.gl = gl;
      this.glProg = prog;
    }

    setActor(charId, spriteKey, _src, expr, auraColor, model) {
      const changed = this.charId !== charId || this.spriteKey !== spriteKey;
      this.charId = charId;
      this.spriteKey = spriteKey;
      this.expr = expr || "neutral";
      this.model = model;

      if (!this.canvas || changed) {
        this.buildDOM(charId, expr, auraColor);
        this.bounceY.impulse(-0.16);
        this.hairSideL.impulse(0.32);
        this.hairSideR.impulse(0.28);
        this.hairBack.impulse(0.35);
        this.loadModelLayers();
      } else {
        const rigEl = this.slotEl.querySelector(".actor-rig");
        if (rigEl) {
          rigEl.dataset.expr = this.expr;
          rigEl.style.setProperty("--expr-aura", auraColor);
        }
      }
    }

    loadModelLayers() {
      if (!this.model || !this.gl) return;
      const gl = this.gl;
      this.layerRes = {};
      for (const key of LAYER_ORDER) {
        const meta = this.model.layers[key];
        if (!meta) continue;
        const [cols, rows] = LAYER_GRID_RES[key] || [6, 6];
        const indices = buildGridIndices(cols, rows);
        const vbuf = gl.createBuffer();
        const ibuf = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        const rec = {
          meta,
          cols,
          rows,
          vbuf,
          ibuf,
          icount: indices.length,
          verts: new Float32Array((cols + 1) * (rows + 1) * 4),
          tex,
          img: null,
          ready: false,
          dirty: false,
        };
        this.layerRes[key] = rec;
        loadSpriteImage(meta.file, (loadedImg) => {
          rec.img = loadedImg;
          rec.dirty = true;
          this.syncCanvasSize();
        });
      }
    }

    syncCanvasSize() {
      if (!this.model || !this.canvas) return;
      const [mw, mh] = this.model.size;
      const aspect = (mw * (1 + this.padX * 2)) / (mh * (1 + this.padTop));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssH = Math.max(420, this.slotEl.clientHeight || 720);
      const cssW = Math.round(cssH * aspect);
      const pxW = Math.min(1400, Math.round(cssW * dpr));
      const pxH = Math.min(1840, Math.round(cssH * dpr));
      if (this.wrapper) {
        this.wrapper.style.width = `${cssW}px`;
        this.wrapper.style.height = `${cssH}px`;
      }
      if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
        this.canvas.width = pxW;
        this.canvas.height = pxH;
      }
    }

    triggerEmotionImpulse(expr) {
      if (expr === "smile") {
        this.bounceY.impulse(-0.18);
        this.angleZ.impulse(0.28);
        this.hairSideL.impulse(0.35);
        this.hairSideR.impulse(0.35);
      } else if (expr === "blush") {
        this.angleZ.impulse(-0.30);
        this.angleY.impulse(0.20);
        this.hairFront.impulse(-0.22);
      } else if (expr === "combat") {
        this.bounceY.impulse(-0.22);
        this.bodyX.impulse(0.28);
        this.hairBack.impulse(-0.55);
        this.hairSideL.impulse(-0.45);
        this.hairSideR.impulse(-0.45);
      } else if (expr === "sorrow") {
        this.angleY.impulse(0.30);
        this.bounceY.impulse(0.10);
      }
    }

    triggerTap(normX) {
      const dir = normX >= 0 ? 1 : -1;
      this.bounceY.impulse(-0.16);
      this.angleZ.impulse(dir * 0.36);
      this.angleX.impulse(-dir * 0.28);
      this.hairFront.impulse(dir * 0.42);
      this.hairSideL.impulse(dir * 0.58);
      this.hairSideR.impulse(dir * 0.52);
      this.hairBack.impulse(dir * 0.65);
      if (this.blinkPhase < 0) this.blinkPhase = 0;
    }

    setSpeaking(speaking) {
      this.isSpeaking = Boolean(speaking);
      if (!speaking) this.mouthTarget = 0;
    }

    pulseSpeech(charCode) {
      if (!this.isSpeaking) return;
      if ("，。、；：！？…—·（）“”\"' ".includes(charCode)) {
        this.mouthTarget = 0.0;
        return;
      }
      const h = (charCode.charCodeAt(0) * 37) % 100;
      this.mouthTarget = 0.44 + (h / 100) * 0.54;
      this.angleY.impulse(-0.03);
    }

    update(dt, mouseX, mouseY, isActiveSpeaking) {
      this.time += dt;

      this.glanceTimer -= dt;
      if (this.glanceTimer <= 0) {
        this.glanceTimer = 2.4 + Math.random() * 3.4;
        this.idleGlanceX = (Math.random() - 0.5) * 0.55;
        this.idleGlanceY = (Math.random() - 0.5) * 0.30;
      }

      let exprAY = 0, exprAZ = 0, targetBlush = 0;
      if (this.expr === "sorrow") { exprAY = 0.28; exprAZ = -0.15; }
      else if (this.expr === "blush") { exprAY = 0.14; exprAZ = -0.18; targetBlush = 0.85; }
      else if (this.expr === "smile") { exprAY = -0.08; exprAZ = 0.10; targetBlush = 0.22; }
      else if (this.expr === "combat") { exprAY = -0.08; exprAZ = -0.08; }

      const trackW = isActiveSpeaking ? 0.78 : 0.48;
      const targetAX = clamp(mouseX * trackW + this.idleGlanceX * 0.32 + Math.sin(this.time * 0.62) * 0.14, -1, 1);
      const targetAY = clamp(mouseY * trackW * 0.72 + exprAY + this.idleGlanceY * 0.26 + Math.cos(this.time * 0.50) * 0.09, -1, 1);
      const targetAZ = clamp(mouseX * 0.28 + exprAZ + Math.sin(this.time * 0.75) * 0.14, -1, 1);
      const targetBX = clamp(mouseX * 0.22 + Math.sin(this.time * 0.54) * 0.15, -1, 1);

      const prevAX = this.angleX.x;
      const prevBX = this.bodyX.x;
      this.angleX.step(targetAX, dt);
      this.angleY.step(targetAY, dt);
      this.angleZ.step(targetAZ, dt);
      this.bodyX.step(targetBX, dt);
      this.bounceY.step(0, dt);

      const headVel = (this.angleX.x - prevAX) / Math.max(0.004, dt);
      const bodyVel = (this.bodyX.x - prevBX) / Math.max(0.004, dt);
      const wind = Math.sin(this.time * 1.45) * 0.12 + Math.sin(this.time * 2.35 + 1.1) * 0.06;

      // Multi-group Live2D Hair Pendulum Physics!
      this.hairFront.step(-headVel * 0.14 - this.angleZ.x * 0.32 + wind * 0.5, dt);
      this.hairSideL.step(-headVel * 0.20 - this.angleZ.x * 0.52 + wind * 0.9, dt);
      this.hairSideR.step(-headVel * 0.19 - this.angleZ.x * 0.48 + wind * 0.85, dt);
      this.hairBack.step(-headVel * 0.24 - bodyVel * 0.18 - this.angleZ.x * 0.45 + wind * 1.15, dt);
      this.clothSwing.step(-bodyVel * 0.16 - this.bodyX.x * 0.30 + wind * 0.65, dt);

      // Authentic Real Eyeball Gaze Tracking (faster than head turn — realistic human saccades!)
      const targetEyeX = clamp(mouseX * 0.95 + this.idleGlanceX * 0.45, -1, 1);
      const targetEyeY = clamp(mouseY * 0.85 + this.idleGlanceY * 0.35, -1, 1);
      this.eyeBallX = lerp(this.eyeBallX, targetEyeX, Math.min(1, dt * 11));
      this.eyeBallY = lerp(this.eyeBallY, targetEyeY, Math.min(1, dt * 11));

      // Natural Blink State Machine
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt;
        const closeDur = 0.068, holdDur = 0.036, openDur = 0.130;
        const total = closeDur + holdDur + openDur;
        let eo = 1;
        if (this.blinkPhase < closeDur) eo = 1 - smoothstep(0, closeDur, this.blinkPhase);
        else if (this.blinkPhase < closeDur + holdDur) eo = 0;
        else if (this.blinkPhase < total) eo = smoothstep(closeDur + holdDur, total, this.blinkPhase);
        else {
          eo = 1;
          if (this.blinkDouble) { this.blinkDouble = false; this.blinkPhase = 0; }
          else { this.blinkPhase = -1; this.blinkCooldown = 2.4 + Math.random() * 3.2; }
        }
        this.eyeLOpen = eo;
        this.eyeROpen = eo;
      } else {
        this.blinkCooldown -= dt;
        if (this.blinkCooldown <= 0) {
          this.blinkPhase = 0;
          this.blinkDouble = Math.random() < 0.18;
        }
        this.eyeLOpen = lerp(this.eyeLOpen, 1.0, Math.min(1, dt * 10));
        this.eyeROpen = lerp(this.eyeROpen, 1.0, Math.min(1, dt * 10));
      }

      if (!this.isSpeaking) this.mouthTarget = 0;
      else this.mouthTarget = Math.max(0, this.mouthTarget - dt * 2.2);
      this.mouthOpen = lerp(this.mouthOpen, this.mouthTarget, Math.min(1, dt * 22));
      this.blushAlpha = lerp(this.blushAlpha, targetBlush, Math.min(1, dt * 4.5));
    }

    render() {
      if (!this.gl || !this.model) return;
      this.syncCanvasSize();
      const gl = this.gl;
      const [mw, mh] = this.model.size;
      const aspect = mw / Math.max(1, mh);
      const pv = this.model.pivots;
      const ov = this.manualOverride;

      // Active Cubism parameters (live physics OR manual slider override in prototype inspector!)
      const angleX = ov && ov.angleX !== undefined ? ov.angleX : this.angleX.x;
      const angleY = ov && ov.angleY !== undefined ? ov.angleY : this.angleY.x;
      const angleZ = ov && ov.angleZ !== undefined ? ov.angleZ : this.angleZ.x;
      const bodyX = ov && ov.bodyX !== undefined ? ov.bodyX : this.bodyX.x;
      const breath = ov && ov.breath !== undefined ? ov.breath : (Math.sin(this.time * 1.65) * 0.5 + 0.5);
      const eyeBallX = ov && ov.eyeBallX !== undefined ? ov.eyeBallX : this.eyeBallX;
      const eyeBallY = ov && ov.eyeBallY !== undefined ? ov.eyeBallY : this.eyeBallY;
      const eyeLOpen = ov && ov.eyeLOpen !== undefined ? ov.eyeLOpen : this.eyeLOpen;
      const eyeROpen = ov && ov.eyeROpen !== undefined ? ov.eyeROpen : this.eyeROpen;
      const mouthOpen = ov && ov.mouthOpen !== undefined ? ov.mouthOpen : this.mouthOpen;
      const blush = ov && ov.blush !== undefined ? ov.blush : this.blushAlpha;
      const physGain = ov && ov.physGain !== undefined ? ov.physGain : 1.0;
      const explode = ov && ov.explode ? ov.explode : 0.0;
      const hidden = (ov && ov.hiddenLayers) || {};

      const hFront = this.hairFront.x * physGain;
      const hSideL = this.hairSideL.x * physGain;
      const hSideR = this.hairSideR.x * physGain;
      const hBack = this.hairBack.x * physGain;
      const cSwing = this.clothSwing.x * physGain;
      const bounce = this.bounceY.x;

      // Shared torso root offset (moves neck, head, hair coherently with breathing & body sway!)
      const torsoDx = bodyX * 0.016;
      const torsoDy = -breath * 0.007 + bounce * 0.018;

      // Head pivot transform around neck!
      const nx = pv.neck[0] + torsoDx;
      const ny = pv.neck[1] + torsoDy;
      const headRad = angleZ * 0.115; // crisp natural head tilt
      const cosH = Math.cos(headRad);
      const sinH = Math.sin(headRad);

      // Transform a point (x, y) rigidly attached to the Head + per-layer 2.5D depth parallax!
      const applyHeadTransform = (x, y, depthParallaxX, depthParallaxY) => {
        let px = x + torsoDx;
        let py = y + torsoDy;
        // Rotate around neck pivot in true aspect-corrected space
        const rx = px - nx;
        const ry = (py - ny) / aspect;
        px = nx + (rx * cosH - ry * sinH);
        py = ny + (rx * sinH + ry * cosH) * aspect;
        // Cylindrical 2.5D Head Turn Parallax (depth > 0 moves MORE in turn direction = true 3D depth!)
        px += angleX * 0.018 * depthParallaxX;
        py += angleY * 0.013 * depthParallaxY;
        return [px, py];
      };

      // Convert normalized sprite (x, y) into WebGL clip space [-1..1] accounting for padX & padTop
      const toClipX = (x) => ((x + this.padX) / (1.0 + this.padX * 2.0)) * 2.0 - 1.0;
      const toClipY = (y) => 1.0 - ((y + this.padTop) / (1.0 + this.padTop)) * 2.0;

      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.glProg);

      let sat = 1.0, bright = 1.0, tint = [1, 1, 1], tintMix = 0.0;
      if (this.expr === "sorrow") { sat = 0.84; bright = 0.94; tint = [0.88, 0.94, 1.05]; tintMix = 0.22; }
      else if (this.expr === "combat") { sat = 1.08; bright = 1.03; }
      else if (this.expr === "blush") { sat = 1.05; bright = 1.02; tint = [1.06, 0.97, 0.99]; tintMix = 0.14; }
      else if (this.expr === "secret_truth") { sat = 1.04; bright = 1.04; tint = [0.88, 1.02, 1.12]; tintMix = 0.22; }

      const U = this.glU;
      gl.uniform1f(U.u_moodSat, sat);
      gl.uniform1f(U.u_moodBright, bright);
      gl.uniform3fv(U.u_tint, tint);
      gl.uniform1f(U.u_tintMix, tintMix);
      gl.uniform4f(U.u_mouth, pv.mouth[0], pv.mouth[1], pv.mouth[2], mouthOpen);
      gl.uniform4f(U.u_eyeL, pv.eyeL[0], pv.eyeL[1], pv.eyeL[2], pv.eyeL[3]);
      gl.uniform4f(U.u_eyeR, pv.eyeR[0], pv.eyeR[1], pv.eyeR[2], pv.eyeR[3]);
      gl.uniform2f(U.u_eyeOpen, eyeLOpen, eyeROpen);
      const tilt = pv.eyeTilt || [0.04, 0.03];
      gl.uniform2f(U.u_eyeTilt, tilt[0], tilt[1]);
      const lashC = pv.lashColor || [0.275, 0.196, 0.220];
      gl.uniform3f(U.u_lashCol, lashC[0], lashC[1], lashC[2]);
      gl.uniform2f(U.u_modelSize, mw, mh);
      gl.uniform1f(U.u_blush, blush);

      // Render all 12 Z-ordered layers using Painter's Algorithm!
      for (let li = 0; li < LAYER_ORDER.length; li++) {
        const key = LAYER_ORDER[li];
        if (hidden[key]) continue;
        const rec = this.layerRes[key];
        if (!rec || !rec.img) continue;

        if (rec.dirty) {
          try {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, rec.tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rec.img);
            rec.dirty = false;
            rec.ready = true;
          } catch (_) {
            rec.dirty = false;
            continue;
          }
        }
        if (!rec.ready) continue;

        const [bx0, by0, bx1, by1] = rec.meta.box;
        const cols = rec.cols;
        const rows = rec.rows;
        const verts = rec.verts;
        let vi = 0;

        // Optional Layer Explosion offset for Inspector visualization (shows user the real 12 separated layers!)
        const expX = explode * ((li - 5.5) * 0.022);
        const expY = explode * (((li % 3) - 1) * 0.010);

        for (let r = 0; r <= rows; r++) {
          const v = r / rows;
          const baseY = lerp(by0, by1, v);
          for (let c = 0; c <= cols; c++) {
            const u = c / cols;
            const baseX = lerp(bx0, bx1, u);
            let x = baseX;
            let y = baseY;

            if (key === "backHair") {
              // Top pinned cleanly behind crown/ears (v=0 follows head gently so top edge NEVER pokes out!),
              // while lower flowing hair (v=0.3..1.0) has reverse 2.5D parallax + lush pendulum sway!
              const [hx, hy] = applyHeadTransform(baseX, baseY, 0.35, 0.25);
              const pinW = 1.0 - smoothstep(0.0, 0.38, v);
              const swingW = v * v;
              const wave = Math.sin(this.time * 1.9 + v * 3.8 + u * 2.2) * 0.005 * swingW;
              x = lerp(baseX + torsoDx * 0.85 - angleX * 0.012 * v, hx, pinW * 0.78) + (hBack * 0.032 + wave) * swingW;
              y = lerp(baseY + torsoDy * 0.85 - angleY * 0.005 * v, hy, pinW * 0.78) - Math.abs(hBack) * 0.006 * swingW;
            } else if (key === "body") {
              // Independent torso/dress/extended neck: subtle chest breathing + lower skirt sway (zero chin stretching!)
              const upperBody = 1.0 - smoothstep(0.62, 0.96, baseY);
              const chestZone = smoothstep(0.32, 0.44, baseY) * (1.0 - smoothstep(0.56, 0.78, baseY));
              const lowerSkirt = smoothstep(0.55, 0.95, baseY);
              x = baseX + torsoDx * upperBody + (baseX - pv.neck[0]) * breath * 0.014 * chestZone + cSwing * 0.012 * lowerSkirt;
              y = baseY + torsoDy * upperBody;
            } else if (key === "scleraL" || key === "scleraR") {
              // Sclera locked to EXACT same headBase parallax plane so it NEVER peeks past cheek!
              const dxF = (baseX - pv.headCenter[0]) / 0.10;
              const dyF = (baseY - pv.headCenter[1]) / 0.09;
              const fc = Math.exp(-(dxF * dxF + dyF * dyF) * 1.15);
              [x, y] = applyHeadTransform(baseX, baseY, 0.72 + 0.36 * fc, 0.72 + 0.30 * fc);
            } else if (key === "irisL" || key === "irisR") {
              // REAL MOVING EYEBALLS (ParamEyeBallX / ParamEyeBallY) clipped behind headBase eye-holes!
              const isL = (key === "irisL");
              const eyeOpen = isL ? eyeLOpen : eyeROpen;
              const gazeDx = eyeBallX * 0.0068;
              const gazeDy = eyeBallY * 0.0044 + (1.0 - eyeOpen) * 0.0045;
              const eyeInfo = isL ? pv.eyeL : pv.eyeR;
              const localX = baseX - eyeInfo[0];
              const localY = baseY - eyeInfo[1];
              const squashX = 1.0 - Math.abs(eyeBallX) * 0.07;
              const squashY = 1.0 - (1.0 - eyeOpen) * 0.14;
              const ix = eyeInfo[0] + localX * squashX + gazeDx;
              const iy = eyeInfo[1] + localY * squashY + gazeDy;
              const dxF = (eyeInfo[0] - pv.headCenter[0]) / 0.10;
              const dyF = (eyeInfo[1] - pv.headCenter[1]) / 0.09;
              const fc = Math.exp(-(dxF * dxF + dyF * dyF) * 1.15);
              [x, y] = applyHeadTransform(ix, iy, 0.72 + 0.36 * fc, 0.72 + 0.30 * fc);
            } else if (key === "headBase") {
              // Clean head rotation around neck + 2.5D cylindrical nose/cheek parallax (zero rubber neck!)
              const dxFace = (baseX - pv.headCenter[0]) / 0.10;
              const dyFace = (baseY - pv.headCenter[1]) / 0.09;
              const faceCore = Math.exp(-(dxFace * dxFace + dyFace * dyFace) * 1.15);
              [x, y] = applyHeadTransform(baseX, baseY, 0.72 + 0.36 * faceCore, 0.72 + 0.30 * faceCore);
            } else if (key === "sideHairL" || key === "sideHairR") {
              // Independent Foreground Side Braids & Cheek Locks (pinned at temples v=0, pendulum sway at tips v=1!)
              const isL = (key === "sideHairL");
              const sw = isL ? hSideL : hSideR;
              const swingW = Math.pow(v, 1.45);
              const wave = Math.sin(this.time * 2.2 + v * 3.5 + (isL ? 0 : 1.4)) * 0.0038 * swingW;
              // Depth parallax stronger at face top (+1.12), gently transitioning to chest plane (+0.6) at tips
              const pX = lerp(1.12, 0.55, v);
              const [hx, hy] = applyHeadTransform(baseX, baseY, pX, lerp(1.0, 0.45, v));
              x = hx + (sw * 0.028 + wave) * swingW;
              y = hy - Math.abs(sw) * 0.005 * swingW;
            } else if (key === "frontBangs") {
              // Frontmost Layer (z=7): Crown + Silver Tiara + Front Bangs IN FRONT OF eyes & forehead!
              // Refined foreground 2.5D parallax (+1.08 X vs headBase ~0.95) + wispy pendulum sway at bang tips!
              const tipW = smoothstep(0.40, 1.0, v);
              const tipSwing = (hFront * 0.014 + Math.sin(this.time * 2.4 + u * 4.5) * 0.0020) * tipW;
              [x, y] = applyHeadTransform(baseX, baseY, 1.08, 1.05);
              x += tipSwing;
            }

            verts[vi++] = toClipX(x + expX);
            verts[vi++] = toClipY(y + expY);
            verts[vi++] = u;
            verts[vi++] = v;
          }
        }

        gl.uniform4f(U.u_box, bx0, by0, bx1, by1);
        gl.uniform1f(U.u_isHead, key === "headBase" ? 1.0 : 0.0);
        gl.uniform1f(U.u_opacity, 1.0);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, rec.tex);
        gl.bindBuffer(gl.ARRAY_BUFFER, rec.vbuf);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(this.aPos);
        gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(this.aUv);
        gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, 16, 8);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rec.ibuf);
        gl.drawElements(gl.TRIANGLES, rec.icount, gl.UNSIGNED_SHORT, 0);
      }
    }
  }

  /* ==========================================================================
     PART 2: SINGLE-LAYER v4.1 ENGINE (COMPATIBILITY FOR REMAINING 16 SPRITES)
     ========================================================================== */
  const FULL_QUAD = new Float32Array([
    -1, -1,  0, 1,
     1, -1,  1, 1,
    -1,  1,  0, 0,
     1,  1,  1, 0,
  ]);

  const VS_SRC = `
    attribute vec2 a_pos;
    attribute vec2 a_uv;
    varying vec2 v_screenUv;
    void main() {
      v_screenUv = a_uv;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FS_SRC = `
    precision highp float;
    uniform sampler2D u_tex;
    uniform sampler2D u_blinkTex;
    uniform float u_hasBlinkTex;
    uniform vec4 u_blinkBox;

    uniform vec2 u_pad;
    uniform float u_aspect;
    uniform float u_time;

    uniform float u_angleX;
    uniform float u_angleY;
    uniform float u_angleZ;
    uniform float u_bodyX;
    uniform float u_breath;
    uniform float u_hairSwing;
    uniform float u_clothSwing;
    uniform float u_bounceY;
    uniform float u_eyeOpen;
    uniform float u_mouthOpen;
    uniform float u_blush;
    uniform vec2 u_gaze;

    uniform vec2 u_neck;
    uniform float u_headTop;
    uniform vec4 u_leftEye;
    uniform vec4 u_rightEye;
    uniform vec4 u_mouth;
    uniform float u_pinchAmt;

    uniform float u_moodSat;
    uniform float u_moodBright;
    uniform vec3 u_tint;
    uniform float u_tintMix;

    varying vec2 v_screenUv;

    float sstep(float e0, float e1, float x) {
      float t = clamp((x - e0) / max(1e-5, e1 - e0), 0.0, 1.0);
      return t * t * (3.0 - 2.0 * t);
    }

    float evalEyeBlinkMask(vec2 uv, vec4 eye, float closeAmt) {
      float ecx = (eye.x + eye.z) * 0.5;
      float ecy = (eye.y + eye.w) * 0.5;
      float erx = (eye.z - eye.x) * 0.5 * 1.18;
      float ery = (eye.w - eye.y) * 0.5 * 1.24;
      float dx = (uv.x - ecx) / max(1e-5, erx);
      float dy = (uv.y - ecy) / max(1e-5, ery);
      float ed = length(vec2(dx, dy));
      if (ed >= 1.16) return 0.0;
      float lidEdge = -1.15 + closeAmt * 2.45;
      float sweep = 1.0 - sstep(lidEdge - 0.30, lidEdge + 0.15, dy);
      float feather = 1.0 - sstep(0.76, 1.15, ed);
      return sweep * feather;
    }

    vec4 applyGazeGlint(vec4 col, vec2 uv, vec4 eye) {
      float ecx = (eye.x + eye.z) * 0.5;
      float ecy = (eye.y + eye.w) * 0.5;
      float rx = (eye.z - eye.x) * 0.45;
      float ry = (eye.w - eye.y) * 0.48;
      vec2 p = vec2(uv.x - ecx, uv.y - ecy);
      vec2 glintPos = vec2(-rx * 0.24 + u_gaze.x * rx * 0.20, -ry * 0.22 + u_gaze.y * ry * 0.16);
      float d = length((p - glintPos) / max(vec2(1e-4), vec2(rx * 0.16, ry * 0.18)));
      float gl = (1.0 - sstep(0.35, 1.0, d)) * 0.32;
      return vec4(mix(col.rgb, vec3(1.0), gl), col.a);
    }

    void main() {
      float su = v_screenUv.x * (1.0 + u_pad.x * 2.0) - u_pad.x;
      float sv = v_screenUv.y * (1.0 + u_pad.y) - u_pad.y;

      float nx = u_neck.x;
      float ny = u_neck.y;
      float faceY = (u_leftEye.y + u_leftEye.w + u_rightEye.y + u_rightEye.w) * 0.26;

      float headMask = 1.0 - sstep(ny - 0.03, ny + 0.07, sv);
      float upperBody = 1.0 - sstep(0.62, 0.96, sv);
      float chestZone = sstep(ny - 0.02, ny + 0.12, sv) * (1.0 - sstep(0.56, 0.82, sv));

      vec2 dFace = vec2((su - nx) / 0.16, (sv - faceY) / 0.11);
      float faceCore = exp(-dot(dFace, dFace) * 1.32) * headMask;

      float radialX = abs(su - nx);
      float hairOuter = sstep(0.11, 0.34, radialX) * sstep(u_headTop, ny + 0.12, sv) * (1.0 - sstep(0.68, 0.95, sv));
      float clothLower = sstep(0.08, 0.38, radialX) * sstep(ny + 0.08, 0.72, sv) * (1.0 - sstep(0.84, 0.99, sv));

      float u = su;
      float v = sv;

      u -= u_bodyX * 0.018 * upperBody;
      v += u_breath * 0.008 * upperBody;
      u -= (su - nx) * u_breath * 0.013 * chestZone;
      v -= u_bounceY * 0.020 * upperBody;

      float radZ = -u_angleZ * 0.075 * headMask;
      float cosZ = cos(radZ);
      float sinZ = sin(radZ);
      float rx = u - nx;
      float ry = (v - ny) / u_aspect;
      u = nx + (rx * cosZ - ry * sinZ);
      v = ny + (rx * sinZ + ry * cosZ) * u_aspect;

      u -= u_angleX * (0.010 * headMask + 0.013 * faceCore);
      v -= u_angleY * (0.007 * headMask + 0.010 * faceCore);
      float headBreath = sin(u_time * 1.65 - 0.55) * 0.5 + 0.5;
      v += headBreath * 0.0038 * headMask;

      float breeze = sin(u_time * 2.1 + sv * 5.2 + su * 3.0) * 0.0042;
      u -= (u_hairSwing * 0.024 + breeze) * hairOuter;
      v -= abs(u_hairSwing) * 0.005 * hairOuter;
      u -= (u_clothSwing * 0.020 + breeze * 0.85) * clothLower;

      if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) discard;

      float sampleV = v;
      float mouthGapMask = 0.0;
      float mouthTn = 0.0;
      float baseH = u_mouth.w;

      if (u_mouthOpen > 0.01) {
        float mcx = (u_mouth.x + u_mouth.y) * 0.5;
        float mrx = max(1e-4, (u_mouth.y - u_mouth.x) * 0.5);
        float my = u_mouth.z;
        float ax = abs(u - mcx) / mrx;

        if (baseH > 0.001) {
          if (ax < 1.2) {
            float wx = 1.0 - sstep(0.62, 1.15, ax);
            float c = u_mouthOpen * u_pinchAmt * wx;
            float yTopEnv = my - baseH * 1.55;
            float yBotEnv = my + baseH * 1.85;
            if (v < my && v > yTopEnv) {
              float tUp = clamp((v - yTopEnv) / max(1e-5, my - yTopEnv), 0.0, 1.0);
              sampleV -= (baseH * 0.55) * c * pow(tUp, 1.4);
            } else if (v >= my && v < yBotEnv) {
              float tDn = clamp((yBotEnv - v) / max(1e-5, yBotEnv - my), 0.0, 1.0);
              sampleV += (baseH * 0.60) * c * pow(tDn, 1.4);
            }
          }
        } else if (ax < 1.35) {
          float arch = max(0.0, 1.0 - (ax * 0.98) * (ax * 0.98));
          float maxHalf = clamp(mrx * 0.42, 0.0052, 0.0098) * u_mouthOpen;
          float openH = maxHalf * pow(arch, 0.72);
          float upOpen = openH * 0.24;
          float dnOpen = openH * 1.32;
          float envX = 1.0 - sstep(0.75, 1.32, ax);
          float yNoseGuard = my - 0.022;
          float yChinGuard = my + 0.048;

          if (ax < 0.99 && v > my - upOpen && v < my + dnOpen && (upOpen + dnOpen) > 0.0001) {
            float gapH = max(1e-5, upOpen + dnOpen);
            float tn = (v - (my - upOpen)) / gapH;
            mouthTn = clamp(tn, 0.0, 1.0);
            float edgeY = clamp(min(tn / 0.16, (1.0 - tn) / 0.16), 0.0, 1.0);
            float edgeX = 1.0 - sstep(0.84, 0.99, ax);
            mouthGapMask = edgeY * edgeX * sstep(0.05, 0.25, u_mouthOpen);
          } else if (v <= my - upOpen && v > yNoseGuard) {
            float tUp = clamp((v - yNoseGuard) / max(1e-5, (my - upOpen) - yNoseGuard), 0.0, 1.0);
            sampleV += upOpen * pow(tUp, 1.3) * envX;
          } else if (v >= my + dnOpen && v < yChinGuard) {
            float tDn = clamp((yChinGuard - v) / max(1e-5, yChinGuard - (my + dnOpen)), 0.0, 1.0);
            sampleV -= dnOpen * pow(tDn, 1.25) * envX;
          }
        }
      }

      vec4 col = texture2D(u_tex, vec2(u, clamp(sampleV, 0.0, 1.0)));
      if (col.a < 0.01) discard;

      float closeAmt = clamp(1.0 - u_eyeOpen, 0.0, 1.0);
      if (closeAmt > 0.015 && u_hasBlinkTex > 0.5) {
        if (u >= u_blinkBox.x && u <= u_blinkBox.z && v >= u_blinkBox.y && v <= u_blinkBox.w) {
          float em = max(evalEyeBlinkMask(vec2(u, v), u_leftEye, closeAmt), evalEyeBlinkMask(vec2(u, v), u_rightEye, closeAmt));
          float m = em * sstep(0.015, 0.13, closeAmt);
          if (m > 0.001) {
            vec2 bUv = (vec2(u, v) - u_blinkBox.xy) / max(vec2(1e-4), u_blinkBox.zw - u_blinkBox.xy);
            vec4 bCol = texture2D(u_blinkTex, clamp(bUv, 0.002, 0.998));
            col.rgb = mix(col.rgb, bCol.rgb, m * bCol.a);
          }
        }
      } else if (closeAmt <= 0.015) {
        col = applyGazeGlint(col, vec2(u, v), u_leftEye);
        col = applyGazeGlint(col, vec2(u, v), u_rightEye);
      }

      if (baseH <= 0.001 && mouthGapMask > 0.001) {
        vec3 deepCol = vec3(0.486, 0.204, 0.243);
        vec3 tongueCol = vec3(0.800, 0.447, 0.471);
        vec3 teethCol = vec3(0.980, 0.949, 0.941);
        vec3 inner = mix(deepCol, tongueCol, sstep(0.45, 0.88, mouthTn));
        if (u_mouthOpen > 0.42) {
          float teethW = (1.0 - sstep(0.16, 0.28, mouthTn)) * sstep(0.42, 0.72, u_mouthOpen);
          inner = mix(inner, teethCol, teethW);
        }
        float rimW = (1.0 - sstep(0.0, 0.14, mouthTn)) * 0.45;
        inner = mix(inner, vec3(0.243, 0.133, 0.157), rimW);
        col.rgb = mix(col.rgb, inner, mouthGapMask);
      }

      if (u_blush > 0.02) {
        float lcx = (u_leftEye.x + u_leftEye.z) * 0.5;
        float lcy = u_leftEye.w + (u_leftEye.w - u_leftEye.y) * 0.55;
        float rcx = (u_rightEye.x + u_rightEye.z) * 0.5;
        float rcy = u_rightEye.w + (u_rightEye.w - u_rightEye.y) * 0.55;
        float ew = max(0.03, (u_leftEye.z - u_leftEye.x) * 0.88);
        float eh = max(0.015, (u_leftEye.w - u_leftEye.y) * 0.72);
        vec2 lc = vec2((u - lcx) / ew, (v - lcy) / eh);
        vec2 rc = vec2((u - rcx) / ew, (v - rcy) / eh);
        float bl = (exp(-dot(lc, lc) * 1.6) + exp(-dot(rc, rc) * 1.6)) * 0.25 * u_blush;
        col.rgb = mix(col.rgb, vec3(0.96, 0.45, 0.56), clamp(bl, 0.0, 0.34));
      }

      float lum = dot(col.rgb, vec3(0.299, 0.587, 0.114));
      vec3 finalRgb = mix(vec3(lum), col.rgb, u_moodSat) * u_moodBright;
      finalRgb = mix(finalRgb, finalRgb * u_tint, u_tintMix);
      gl_FragColor = vec4(finalRgb, col.a);
    }
  `;

  class Live2DActorInstance {
    constructor(slotEl) {
      this.slotEl = slotEl;
      this.isMultiLayer = false;
      this.charId = null;
      this.spriteKey = null;
      this.src = null;
      this.blinkSrc = null;
      this.expr = "neutral";
      this.isSpeaking = false;
      this.img = null;
      this.blinkImg = null;
      this.rig = null;
      this.padX = 0.07;
      this.padTop = 0.04;
      this.time = Math.random() * 12;
      this.angleX = new Spring1D(42, 7.5);
      this.angleY = new Spring1D(42, 7.5);
      this.angleZ = new Spring1D(38, 6.8);
      this.bodyX = new Spring1D(26, 6.0);
      this.hairSpring = new Spring1D(22, 3.6);
      this.clothSpring = new Spring1D(18, 3.2);
      this.bounceY = new Spring1D(75, 8.2);
      this.eyeOpen = 1.0;
      this.blinkCooldown = 1.4 + Math.random() * 2.8;
      this.blinkPhase = -1;
      this.blinkDouble = false;
      this.mouthTarget = 0;
      this.mouthOpen = 0;
      this.syllableTick = 0;
      this.blushAlpha = 0;
      this.gazeX = 0;
      this.gazeY = 0;
      this.idleGlanceX = 0;
      this.idleGlanceY = 0;
      this.glanceTimer = 2.5 + Math.random() * 3.0;
      this.wrapper = null;
      this.canvas = null;
      this.useWebGL = true;
      this.gl = null;
      this.glProg = null;
      this.glTex = null;
      this.glBlinkTex = null;
      this.glU = {};
      this.glDirtyTex = false;
      this.glDirtyBlinkTex = false;
      this.glBlinkReady = false;
      this.ctx2d = null;
    }

    buildDOM(charId, expr, auraColor) {
      this.slotEl.innerHTML = `
        <div class="actor-rig live2d-rig" data-char="${charId}" data-expr="${expr || "neutral"}" style="--expr-aura:${auraColor}">
          <div class="actor-aura"></div>
          <div class="live2d-stage-box">
            <canvas class="live2d-mesh-canvas" aria-hidden="true"></canvas>
          </div>
        </div>
      `;
      this.wrapper = this.slotEl.querySelector(".live2d-stage-box");
      this.canvas = this.slotEl.querySelector(".live2d-mesh-canvas");
      this.initWebGL();
    }

    initWebGL() {
      if (!this.canvas) { this.useWebGL = false; return; }
      try {
        const gl = this.canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: true });
        if (!gl) { this.fallbackToCanvas2D(); return; }
        const compile = (type, src) => {
          const sh = gl.createShader(type);
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
          return sh;
        };
        const vs = compile(gl.VERTEX_SHADER, VS_SRC);
        const fs = compile(gl.FRAGMENT_SHADER, FS_SRC);
        if (!vs || !fs) { this.fallbackToCanvas2D(); return; }
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { this.fallbackToCanvas2D(); return; }
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, FULL_QUAD, gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(prog, "a_pos");
        const aUv = gl.getAttribLocation(prog, "a_uv");
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(aUv);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);
        const makeTex = () => {
          const t = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          return t;
        };
        const tex = makeTex();
        const blinkTex = makeTex();
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        const uNames = [
          "u_tex", "u_blinkTex", "u_hasBlinkTex", "u_blinkBox",
          "u_pad", "u_aspect", "u_time", "u_angleX", "u_angleY", "u_angleZ",
          "u_bodyX", "u_breath", "u_hairSwing", "u_clothSwing", "u_bounceY",
          "u_eyeOpen", "u_mouthOpen", "u_blush", "u_gaze",
          "u_neck", "u_headTop", "u_leftEye", "u_rightEye", "u_mouth", "u_pinchAmt",
          "u_moodSat", "u_moodBright", "u_tint", "u_tintMix",
        ];
        this.glU = {};
        for (const n of uNames) this.glU[n] = gl.getUniformLocation(prog, n);
        gl.uniform1i(this.glU.u_tex, 0);
        gl.uniform1i(this.glU.u_blinkTex, 1);
        this.gl = gl; this.glProg = prog; this.glTex = tex; this.glBlinkTex = blinkTex;
        this.glBlinkReady = false; this.useWebGL = true;
      } catch (_) { this.fallbackToCanvas2D(); }
    }

    fallbackToCanvas2D() {
      this.useWebGL = false; this.gl = null;
      if (this.canvas && this.canvas.parentNode) {
        const fresh = document.createElement("canvas");
        fresh.className = "live2d-mesh-canvas";
        fresh.setAttribute("aria-hidden", "true");
        this.canvas.parentNode.replaceChild(fresh, this.canvas);
        this.canvas = fresh;
        this.ctx2d = fresh.getContext("2d");
      }
    }

    syncCanvasSize() {
      if (!this.img || !this.canvas) return;
      const aspect = (this.img.naturalWidth * (1 + this.padX * 2)) / (this.img.naturalHeight * (1 + this.padTop));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssH = Math.max(420, this.slotEl.clientHeight || 720);
      const cssW = Math.round(cssH * aspect);
      const pxW = Math.min(1400, Math.round(cssW * dpr));
      const pxH = Math.min(1840, Math.round(cssH * dpr));
      if (this.wrapper) { this.wrapper.style.width = `${cssW}px`; this.wrapper.style.height = `${cssH}px`; }
      if (this.canvas.width !== pxW || this.canvas.height !== pxH) { this.canvas.width = pxW; this.canvas.height = pxH; }
    }

    setActor(charId, spriteKey, src, expr, auraColor) {
      const charChanged = this.charId !== charId;
      const srcChanged = this.src !== src;
      this.charId = charId; this.spriteKey = spriteKey; this.expr = expr || "neutral";
      if (!this.canvas || charChanged) {
        this.buildDOM(charId, expr, auraColor);
        this.bounceY.impulse(-0.18); this.hairSpring.impulse(0.28); this.angleZ.impulse(0.14);
      } else {
        const rigEl = this.slotEl.querySelector(".actor-rig");
        if (rigEl) { rigEl.dataset.expr = this.expr; rigEl.style.setProperty("--expr-aura", auraColor); }
      }
      const rigs = window.ASVALON_LIVE2D_RIGS || {};
      const r = rigs[spriteKey] || rigs[charId] || {
        neck: [0.5, 0.27], headTop: 0.05, leftEye: [0.42, 0.16, 0.48, 0.19],
        rightEye: [0.52, 0.16, 0.58, 0.19], mouth: [0.47, 0.53, 0.23, 0.0],
        pinchAmt: 0.42, blinkBox: [0.35, 0.12, 0.65, 0.23], blinkAtlas: null,
      };
      this.rig = r;
      if (srcChanged) {
        this.src = src;
        loadSpriteImage(src, (loadedImg) => {
          if (this.src !== src) return;
          this.img = loadedImg; this.glDirtyTex = true; this.syncCanvasSize();
        });
      }
      const nextBlinkSrc = r.blinkAtlas || null;
      if (this.blinkSrc !== nextBlinkSrc) {
        this.blinkSrc = nextBlinkSrc; this.blinkImg = null; this.glBlinkReady = false; this.glDirtyBlinkTex = false;
        if (nextBlinkSrc) {
          loadSpriteImage(nextBlinkSrc, (loadedBlink) => {
            if (this.blinkSrc !== nextBlinkSrc) return;
            this.blinkImg = loadedBlink; this.glDirtyBlinkTex = true;
          });
        }
      }
    }

    triggerEmotionImpulse(expr) {
      if (expr === "smile") { this.bounceY.impulse(-0.20); this.angleZ.impulse(0.30); this.hairSpring.impulse(0.32); }
      else if (expr === "blush") { this.angleZ.impulse(-0.34); this.angleY.impulse(0.22); this.hairSpring.impulse(-0.25); }
      else if (expr === "combat") { this.bounceY.impulse(-0.26); this.bodyX.impulse(0.32); this.hairSpring.impulse(-0.48); this.clothSpring.impulse(-0.44); }
      else if (expr === "sorrow") { this.angleY.impulse(0.34); this.bounceY.impulse(0.12); }
    }

    triggerTap(normX) {
      const dir = normX >= 0 ? 1 : -1;
      this.bounceY.impulse(-0.18); this.angleZ.impulse(dir * 0.38); this.angleX.impulse(-dir * 0.30);
      this.hairSpring.impulse(dir * 0.50); this.clothSpring.impulse(dir * 0.35);
      if (this.blinkPhase < 0) this.blinkPhase = 0;
    }

    setSpeaking(speaking) { this.isSpeaking = Boolean(speaking); if (!speaking) this.mouthTarget = 0; }

    pulseSpeech(charCode) {
      if (!this.isSpeaking) return;
      if ("，。、；：！？…—·（）“”\"' ".includes(charCode)) { this.mouthTarget = 0.0; return; }
      this.syllableTick++;
      const h = (charCode.charCodeAt(0) * 37) % 100;
      const isOpenSmile = this.rig && this.rig.mouth && this.rig.mouth[3] > 0.001;
      this.mouthTarget = isOpenSmile ? ((this.syllableTick % 2 === 0) ? 0.92 : 0.12) : (0.42 + (h / 100) * 0.56);
      this.angleY.impulse(-0.035);
    }

    update(dt, mouseX, mouseY, isActiveSpeaking) {
      this.time += dt;
      this.glanceTimer -= dt;
      if (this.glanceTimer <= 0) {
        this.glanceTimer = 2.6 + Math.random() * 3.8;
        this.idleGlanceX = (Math.random() - 0.5) * 0.42;
        this.idleGlanceY = (Math.random() - 0.5) * 0.22;
      }
      let exprAngleY = 0, exprAngleZ = 0, targetBlush = 0;
      if (this.expr === "sorrow") { exprAngleY = 0.32; exprAngleZ = -0.16; }
      else if (this.expr === "blush") { exprAngleY = 0.14; exprAngleZ = -0.20; targetBlush = 0.85; }
      else if (this.expr === "smile") { exprAngleY = -0.09; exprAngleZ = 0.12; targetBlush = 0.22; }
      else if (this.expr === "combat") { exprAngleY = -0.10; exprAngleZ = -0.10; }
      const trackWeight = isActiveSpeaking ? 0.68 : 0.36;
      const targetAX = clamp(mouseX * trackWeight + this.idleGlanceX * 0.38 + Math.sin(this.time * 0.65) * 0.12, -1, 1);
      const targetAY = clamp(mouseY * trackWeight * 0.7 + exprAngleY + this.idleGlanceY * 0.32 + Math.cos(this.time * 0.52) * 0.08, -1, 1);
      const targetAZ = clamp(mouseX * 0.24 + exprAngleZ + Math.sin(this.time * 0.78) * 0.13, -1, 1);
      const targetBX = clamp(mouseX * 0.24 + Math.sin(this.time * 0.58) * 0.16, -1, 1);
      const prevAX = this.angleX.x, prevBX = this.bodyX.x;
      this.angleX.step(targetAX, dt); this.angleY.step(targetAY, dt); this.angleZ.step(targetAZ, dt);
      this.bodyX.step(targetBX, dt); this.bounceY.step(0, dt);
      const headVel = (this.angleX.x - prevAX) / Math.max(0.004, dt);
      const bodyVel = (this.bodyX.x - prevBX) / Math.max(0.004, dt);
      this.hairSpring.step(-headVel * 0.15 - this.angleZ.x * 0.42 + Math.sin(this.time * 1.15) * 0.12, dt);
      this.clothSpring.step(-bodyVel * 0.16 - this.bodyX.x * 0.32 + Math.sin(this.time * 0.92 + 0.8) * 0.14, dt);
      this.gazeX = lerp(this.gazeX, targetAX, Math.min(1, dt * 8));
      this.gazeY = lerp(this.gazeY, targetAY, Math.min(1, dt * 8));
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt;
        const closeDur = 0.068, holdDur = 0.036, openDur = 0.128, total = closeDur + holdDur + openDur;
        if (this.blinkPhase < closeDur) this.eyeOpen = 1 - smoothstep(0, closeDur, this.blinkPhase);
        else if (this.blinkPhase < closeDur + holdDur) this.eyeOpen = 0;
        else if (this.blinkPhase < total) this.eyeOpen = smoothstep(closeDur + holdDur, total, this.blinkPhase);
        else { this.eyeOpen = 1; if (this.blinkDouble) { this.blinkDouble = false; this.blinkPhase = 0; } else { this.blinkPhase = -1; this.blinkCooldown = 2.4 + Math.random() * 3.4; } }
      } else {
        this.blinkCooldown -= dt;
        if (this.blinkCooldown <= 0) { this.blinkPhase = 0; this.blinkDouble = Math.random() < 0.18; }
        this.eyeOpen = lerp(this.eyeOpen, 1.0, Math.min(1, dt * 10));
      }
      if (!this.isSpeaking) this.mouthTarget = 0;
      else this.mouthTarget = Math.max(0, this.mouthTarget - dt * 2.2);
      this.mouthOpen = lerp(this.mouthOpen, this.mouthTarget, Math.min(1, dt * 22));
      this.blushAlpha = lerp(this.blushAlpha, targetBlush, Math.min(1, dt * 4.5));
    }

    render() {
      if (!this.img || !this.img.complete || this.img.naturalWidth === 0 || !this.rig) return;
      this.syncCanvasSize();
      if (this.useWebGL && this.gl) this.renderWebGL();
      else this.renderCleanCanvas2D();
    }

    renderWebGL() {
      const gl = this.gl;
      if (this.glDirtyTex) {
        try { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.glTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img); this.glDirtyTex = false; }
        catch (_) { this.fallbackToCanvas2D(); this.renderCleanCanvas2D(); return; }
      }
      if (this.glDirtyBlinkTex && this.blinkImg && this.blinkImg.complete && this.blinkImg.naturalWidth > 0) {
        try { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.glBlinkTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.blinkImg); this.glDirtyBlinkTex = false; this.glBlinkReady = true; }
        catch (_) { this.glBlinkReady = false; this.glDirtyBlinkTex = false; }
      }
      const U = this.glU, rig = this.rig, breath = Math.sin(this.time * 1.65) * 0.5 + 0.5;
      const bb = rig.blinkBox || [0.35, 0.12, 0.65, 0.23];
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(this.glProg);
      gl.uniform1f(U.u_hasBlinkTex, this.glBlinkReady ? 1.0 : 0.0);
      gl.uniform4f(U.u_blinkBox, bb[0], bb[1], bb[2], bb[3]);
      gl.uniform2f(U.u_pad, this.padX, this.padTop);
      gl.uniform1f(U.u_aspect, this.img.naturalWidth / Math.max(1, this.img.naturalHeight));
      gl.uniform1f(U.u_time, this.time);
      gl.uniform1f(U.u_angleX, this.angleX.x); gl.uniform1f(U.u_angleY, this.angleY.x); gl.uniform1f(U.u_angleZ, this.angleZ.x);
      gl.uniform1f(U.u_bodyX, this.bodyX.x); gl.uniform1f(U.u_breath, breath);
      gl.uniform1f(U.u_hairSwing, this.hairSpring.x); gl.uniform1f(U.u_clothSwing, this.clothSpring.x);
      gl.uniform1f(U.u_bounceY, this.bounceY.x); gl.uniform1f(U.u_eyeOpen, this.eyeOpen);
      gl.uniform1f(U.u_mouthOpen, this.mouthOpen); gl.uniform1f(U.u_blush, this.blushAlpha);
      gl.uniform2f(U.u_gaze, this.gazeX, this.gazeY);
      gl.uniform2f(U.u_neck, rig.neck[0], rig.neck[1]); gl.uniform1f(U.u_headTop, rig.headTop || 0.05);
      gl.uniform4f(U.u_leftEye, rig.leftEye[0], rig.leftEye[1], rig.leftEye[2], rig.leftEye[3]);
      gl.uniform4f(U.u_rightEye, rig.rightEye[0], rig.rightEye[1], rig.rightEye[2], rig.rightEye[3]);
      gl.uniform4f(U.u_mouth, rig.mouth[0], rig.mouth[1], rig.mouth[2], rig.mouth[3] || 0.0);
      gl.uniform1f(U.u_pinchAmt, rig.pinchAmt || 0.42);
      let sat = 1.0, bright = 1.0, tint = [1, 1, 1], tintMix = 0.0;
      if (this.expr === "sorrow") { sat = 0.84; bright = 0.94; tint = [0.88, 0.94, 1.05]; tintMix = 0.22; }
      else if (this.expr === "combat") { sat = 1.08; bright = 1.03; }
      else if (this.expr === "blush") { sat = 1.05; bright = 1.02; tint = [1.06, 0.97, 0.99]; tintMix = 0.14; }
      else if (this.expr === "secret_truth") { sat = 1.04; bright = 1.04; tint = [0.88, 1.02, 1.12]; tintMix = 0.22; }
      gl.uniform1f(U.u_moodSat, sat); gl.uniform1f(U.u_moodBright, bright);
      gl.uniform3fv(U.u_tint, tint); gl.uniform1f(U.u_tintMix, tintMix);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.glTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.glBlinkTex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    renderCleanCanvas2D() {
      const ctx = this.ctx2d; if (!ctx) return;
      const cw = this.canvas.width, ch = this.canvas.height, iw = this.img.naturalWidth, ih = this.img.naturalHeight;
      ctx.clearRect(0, 0, cw, ch);
      const breath = Math.sin(this.time * 1.65) * 0.5 + 0.5, ny = this.rig.neck[1];
      const baseW = cw / (1 + this.padX * 2), baseH = ch / (1 + this.padTop), ox = this.padX * baseW, oy = this.padTop * baseH;
      const bands = 36;
      for (let i = 0; i < bands; i++) {
        const v0 = i / bands, v1 = (i + 1) / bands, vm = (v0 + v1) * 0.5;
        const headMask = 1.0 - smoothstep(ny - 0.03, ny + 0.07, vm);
        const upperBody = 1.0 - smoothstep(0.62, 0.96, vm);
        const chestZone = smoothstep(ny - 0.02, ny + 0.12, vm) * (1.0 - smoothstep(0.56, 0.82, vm));
        const shiftX = (this.bodyX.x * 0.018 * upperBody + this.angleX.x * 0.012 * headMask + this.clothSpring.x * 0.008 * upperBody) * baseW;
        const shiftY = (-breath * 0.008 * upperBody + this.bounceY.x * 0.020 * upperBody) * baseH;
        const expandW = baseW * (1.0 + breath * 0.012 * chestZone);
        ctx.drawImage(this.img, 0, Math.floor(v0 * ih), iw, Math.min(Math.max(1, Math.ceil((v1 - v0) * ih) + 1), ih - Math.floor(v0 * ih)), ox + shiftX - (expandW - baseW) * 0.5, oy + v0 * baseH + shiftY, expandW, (v1 - v0) * baseH + 1.5);
      }
    }
  }

  class Live2DManager {
    constructor() {
      this.actors = new Map();
      this.enabled = true;
      this.mouseX = 0;
      this.mouseY = 0;
      this.raf = null;
      this.lastTs = 0;
      this.reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.addEventListener("mousemove", (e) => {
        this.mouseX = clamp((e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2, -1, 1);
        this.mouseY = clamp((e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2, -1, 1);
      });
    }

    setEnabled(on) {
      this.enabled = Boolean(on);
      if (!this.enabled) this.stop();
      else if (this.actors.size > 0) this.start();
    }

    start() {
      if (this.raf || this.reduced || !this.enabled) return;
      if (typeof requestAnimationFrame !== "function") return;
      this.lastTs = performance.now();
      const loop = (ts) => {
        this.raf = requestAnimationFrame(loop);
        if (document.hidden) { this.lastTs = ts; return; }
        const dt = Math.min(0.05, Math.max(0.004, (ts - this.lastTs) / 1000));
        this.lastTs = ts;
        for (const [slotEl, actor] of this.actors.entries()) {
          if (!slotEl.classList.contains("visible")) continue;
          actor.update(dt, this.mouseX, this.mouseY, slotEl.classList.contains("speaking"));
          actor.render();
        }
      };
      this.raf = requestAnimationFrame(loop);
    }

    stop() {
      if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
    }

    mountActor(slotEl, charId, spriteKey, src, expr, auraColor, isDialogue) {
      const models = window.ASVALON_LIVE2D_MODELS || {};
      const mlModel = models[spriteKey] || null;
      let actor = this.actors.get(slotEl);

      // Automatically switch between authentic v5.0 Multi-Layer ArtMesh and v4.1 single-layer!
      if (!actor || Boolean(actor.isMultiLayer) !== Boolean(mlModel)) {
        actor = mlModel ? new Live2DMultiLayerActor(slotEl) : new Live2DActorInstance(slotEl);
        this.actors.set(slotEl, actor);
      }

      const prevExpr = actor.expr;
      if (mlModel) {
        actor.setActor(charId, spriteKey, src, expr, auraColor, mlModel);
      } else {
        actor.setActor(charId, spriteKey, src, expr, auraColor);
      }
      actor.setSpeaking(isDialogue);
      if (isDialogue && expr && expr !== "neutral" && expr !== prevExpr) {
        actor.triggerEmotionImpulse(expr);
      }
      this.start();
      return actor;
    }

    unmountSlot(slotEl) { this.actors.delete(slotEl); }

    setSpeakingSlot(activeSlotEl, isTyping) {
      for (const [slotEl, actor] of this.actors.entries()) {
        actor.setSpeaking(slotEl === activeSlotEl && isTyping);
      }
    }

    pulseTypingChar(activeSlotEl, ch) {
      const actor = this.actors.get(activeSlotEl);
      if (actor) actor.pulseSpeech(ch);
    }

    tapAtClientPoint(clientX, clientY) {
      for (const [slotEl, actor] of this.actors.entries()) {
        if (!slotEl.classList.contains("visible")) continue;
        const rect = slotEl.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
          const nx = ((clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
          actor.triggerTap(nx);
          return true;
        }
      }
      return false;
    }
  }

  window.ASVALON_LIVE2D = new Live2DManager();
})();

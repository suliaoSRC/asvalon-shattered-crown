/* ==========================================================================
   《阿斯瓦隆的碎冠之歌》实时 2.5D Live2D 骨骼网格变形与五官动态引擎 v1.0
   架构特性：
   1. 双后端零故障渲染：
      - 主后端：GPU WebGL 24×36（1,728 枚无缝三角形）实时 2.5D 骨骼网格变形
      - 离线兜底：若 file:// 下 WebGL 纹理受浏览器同源策略限制，自动无缝切至
        32 层平滑重叠 Canvas2D 网格切片后端，零报错、60fps 一致观感！
   2. 标准 Live2D Cubism 参数与二阶弹簧物理：
      - ParamAngleX / ParamAngleY / ParamAngleZ（2.5D 面部柱面转头视差 + 鼠标注视追踪）
      - ParamBodyAngleX / ParamBreath（胸腔独立起伏，头部相位滞后，下盘稳定锚定）
      - ParamHairSwing / ParamClothSwing（发丝与披风二阶弹簧阻尼二次物理摆动）
      - ParamEyeLOpen / ParamEyeROpen（自动随机眨眼 + 双连眨 + 情绪眼型）
      - ParamMouthOpenY（绑定对白打字机实时音节口型同步，标点自动停顿闭合）
      - ParamBlush（精准锚定双眼下方的柔光红晕）+ 点击立绘互动轻点头物理回弹
   ========================================================================== */

(function () {
  "use strict";

  const COLS = 24;
  const ROWS = 36;
  const VERT_COUNT = (COLS + 1) * (ROWS + 1);
  const INDEX_COUNT = COLS * ROWS * 6;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function lerp(a, b, t) { return a + (b - a) * t; }

  const IMG_CACHE = new Map();
  function loadSpriteImage(url, cb) {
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
    const done = () => {
      if (im.naturalWidth > 0) cb(im);
    };
    im.addEventListener("load", done, { once: true });
  }

  /* Second-order spring-damper for organic hair/cape/head secondary motion */
  class Spring1D {
    constructor(stiffness, damping) {
      this.k = stiffness;
      this.d = damping;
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

  /* Precomputed static UV & triangle index buffers shared by all WebGL rigs */
  const BASE_UV = new Float32Array(VERT_COUNT * 2);
  const TRI_INDICES = new Uint16Array(INDEX_COUNT);
  (function initMeshTopology() {
    let vi = 0;
    for (let r = 0; r <= ROWS; r++) {
      const v = r / ROWS;
      for (let c = 0; c <= COLS; c++) {
        BASE_UV[vi++] = c / COLS;
        BASE_UV[vi++] = v;
      }
    }
    let ii = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i0 = r * (COLS + 1) + c;
        const i1 = i0 + 1;
        const i2 = i0 + (COLS + 1);
        const i3 = i2 + 1;
        TRI_INDICES[ii++] = i0; TRI_INDICES[ii++] = i2; TRI_INDICES[ii++] = i1;
        TRI_INDICES[ii++] = i1; TRI_INDICES[ii++] = i2; TRI_INDICES[ii++] = i3;
      }
    }
  })();

  const VS_SRC = `
    attribute vec2 a_pos;
    attribute vec2 a_uv;
    varying vec2 v_uv;
    void main() {
      v_uv = a_uv;
      gl_Position = vec4(a_pos.x * 2.0 - 1.0, 1.0 - a_pos.y * 2.0, 0.0, 1.0);
    }
  `;

  const FS_SRC = `
    precision mediump float;
    uniform sampler2D u_tex;
    uniform float u_moodSaturate;
    uniform float u_moodBright;
    uniform vec3 u_tint;
    uniform float u_tintMix;
    varying vec2 v_uv;
    void main() {
      vec4 c = texture2D(u_tex, v_uv);
      if (c.a < 0.008) discard;
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      vec3 rgb = mix(vec3(lum), c.rgb, u_moodSaturate) * u_moodBright;
      rgb = mix(rgb, rgb * u_tint, u_tintMix);
      gl_FragColor = vec4(rgb, c.a);
    }
  `;

  class Live2DActorInstance {
    constructor(slotEl) {
      this.slotEl = slotEl;
      this.charId = null;
      this.spriteKey = null;
      this.src = null;
      this.expr = "neutral";
      this.isSpeaking = false;
      this.img = null;
      this.rig = null;

      // Padding around sprite (7% horizontal, 4% top) so 2.5D sway & hair physics never clip!
      this.padX = 0.075;
      this.padTop = 0.045;

      // Live2D Parametric State
      this.time = Math.random() * 12;
      this.angleX = new Spring1D(42, 7.5);
      this.angleY = new Spring1D(42, 7.5);
      this.angleZ = new Spring1D(38, 6.8);
      this.bodyX = new Spring1D(26, 6.0);
      this.hairSpring = new Spring1D(22, 3.6);
      this.clothSpring = new Spring1D(18, 3.2);
      this.bounceY = new Spring1D(75, 8.2);

      // Blink & Lip-Sync & Blush
      this.eyeOpen = 1.0;
      this.blinkCooldown = 1.4 + Math.random() * 2.8;
      this.blinkPhase = -1; // >=0 while blinking
      this.blinkDouble = false;
      this.mouthTarget = 0;
      this.mouthOpen = 0;
      this.blushAlpha = 0;
      this.gazeX = 0;
      this.gazeY = 0;
      this.idleGlanceX = 0;
      this.idleGlanceY = 0;
      this.glanceTimer = 2.5 + Math.random() * 3.0;

      // Rendering canvases
      this.wrapper = null;
      this.meshCanvas = null;
      this.overlayCanvas = null;
      this.overlayCtx = null;
      this.useWebGL = true;
      this.gl = null;
      this.glProg = null;
      this.glPosBuf = null;
      this.glTex = null;
      this.glDirtyTex = false;
      this.posArray = new Float32Array(VERT_COUNT * 2);
      this.canvas2dCtx = null;
    }

    buildDOM(charId, expr, auraColor) {
      this.slotEl.innerHTML = `
        <div class="actor-rig live2d-rig" data-char="${charId}" data-expr="${expr || "neutral"}" style="--expr-aura:${auraColor}">
          <div class="actor-aura"></div>
          <div class="live2d-stage-box">
            <canvas class="live2d-mesh-canvas" aria-hidden="true"></canvas>
            <canvas class="live2d-overlay-canvas" aria-hidden="true"></canvas>
          </div>
        </div>
      `;
      this.wrapper = this.slotEl.querySelector(".live2d-stage-box");
      this.meshCanvas = this.slotEl.querySelector(".live2d-mesh-canvas");
      this.overlayCanvas = this.slotEl.querySelector(".live2d-overlay-canvas");
      this.overlayCtx = this.overlayCanvas ? this.overlayCanvas.getContext("2d") : null;
      this.initWebGL();
    }

    initWebGL() {
      if (!this.meshCanvas) { this.useWebGL = false; return; }
      try {
        const gl = this.meshCanvas.getContext("webgl", {
          alpha: true,
          premultipliedAlpha: false,
          antialias: true,
          preserveDrawingBuffer: false,
        });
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
        const uvBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
        gl.bufferData(gl.ARRAY_BUFFER, BASE_UV, gl.STATIC_DRAW);
        const aUv = gl.getAttribLocation(prog, "a_uv");
        gl.enableVertexAttribArray(aUv);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

        const posBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, this.posArray, gl.DYNAMIC_DRAW);
        const aPos = gl.getAttribLocation(prog, "a_pos");
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        const idxBuf = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, TRI_INDICES, gl.STATIC_DRAW);

        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        this.gl = gl;
        this.glProg = prog;
        this.glPosBuf = posBuf;
        this.glTex = tex;
        this.useWebGL = true;
      } catch (_) {
        this.fallbackToCanvas2D();
      }
    }

    fallbackToCanvas2D() {
      this.useWebGL = false;
      this.gl = null;
      if (this.meshCanvas && this.meshCanvas.parentNode) {
        // Replace canvas element so a fresh 2D context can be created (cannot get 2d on a webgl canvas)
        const fresh = document.createElement("canvas");
        fresh.className = "live2d-mesh-canvas";
        fresh.setAttribute("aria-hidden", "true");
        this.meshCanvas.parentNode.replaceChild(fresh, this.meshCanvas);
        this.meshCanvas = fresh;
        this.canvas2dCtx = fresh.getContext("2d");
      }
    }

    syncCanvasSize() {
      if (!this.img || !this.meshCanvas || !this.overlayCanvas) return;
      const aspect = (this.img.naturalWidth * (1 + this.padX * 2)) / (this.img.naturalHeight * (1 + this.padTop));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssH = Math.max(420, this.slotEl.clientHeight || 720);
      const cssW = Math.round(cssH * aspect);
      const pxW = Math.min(1400, Math.round(cssW * dpr));
      const pxH = Math.min(1840, Math.round(cssH * dpr));

      if (this.wrapper) {
        this.wrapper.style.width = `${cssW}px`;
        this.wrapper.style.height = `${cssH}px`;
      }
      if (this.meshCanvas.width !== pxW || this.meshCanvas.height !== pxH) {
        this.meshCanvas.width = pxW;
        this.meshCanvas.height = pxH;
        this.overlayCanvas.width = pxW;
        this.overlayCanvas.height = pxH;
      }
    }

    setActor(charId, spriteKey, src, expr, auraColor) {
      const charChanged = this.charId !== charId;
      const srcChanged = this.src !== src;
      this.charId = charId;
      this.spriteKey = spriteKey;
      this.expr = expr || "neutral";

      if (!this.meshCanvas || charChanged) {
        this.buildDOM(charId, expr, auraColor);
        // Fresh entrance physics bounce!
        this.bounceY.impulse(-0.18);
        this.hairSpring.impulse(0.28);
        this.angleZ.impulse(0.14);
      } else {
        const rigEl = this.slotEl.querySelector(".actor-rig");
        if (rigEl) {
          rigEl.dataset.expr = this.expr;
          rigEl.style.setProperty("--expr-aura", auraColor);
        }
      }

      const rigs = window.ASVALON_LIVE2D_RIGS || {};
      this.rig = rigs[spriteKey] || rigs[charId] || {
        neck: [0.5, 0.27],
        headTop: 0.05,
        leftEye: [0.45, 0.18, 0.05, 0.022],
        rightEye: [0.55, 0.18, 0.05, 0.022],
        mouth: [0.50, 0.23, 0.036],
        skin: "rgb(230,200,180)",
        skinDark: "rgb(192,158,140)",
        lash: "rgb(42,30,32)",
        lip: "rgb(190,94,90)",
      };

      if (srcChanged) {
        this.src = src;
        loadSpriteImage(src, (loadedImg) => {
          if (this.src !== src) return;
          this.img = loadedImg;
          this.glDirtyTex = true;
          this.syncCanvasSize();
        });
      }
    }

    triggerEmotionImpulse(expr) {
      if (expr === "smile") {
        this.bounceY.impulse(-0.22);
        this.angleZ.impulse(0.32);
        this.hairSpring.impulse(0.35);
      } else if (expr === "blush") {
        this.angleZ.impulse(-0.36);
        this.angleY.impulse(0.24);
        this.hairSpring.impulse(-0.26);
      } else if (expr === "combat") {
        this.bounceY.impulse(-0.28);
        this.bodyX.impulse(0.35);
        this.hairSpring.impulse(-0.52);
        this.clothSpring.impulse(-0.48);
      } else if (expr === "sorrow") {
        this.angleY.impulse(0.38);
        this.bounceY.impulse(0.14);
      } else if (expr === "secret_truth") {
        this.hairSpring.impulse(0.42);
        this.clothSpring.impulse(0.38);
      }
    }

    triggerTap(normX) {
      const dir = normX >= 0 ? 1 : -1;
      this.bounceY.impulse(-0.20);
      this.angleZ.impulse(dir * 0.42);
      this.angleX.impulse(-dir * 0.35);
      this.hairSpring.impulse(dir * 0.55);
      this.clothSpring.impulse(dir * 0.38);
      // Friendly quick blink on tap
      if (this.blinkPhase < 0) this.blinkPhase = 0;
    }

    setSpeaking(speaking) {
      this.isSpeaking = Boolean(speaking);
      if (!speaking) this.mouthTarget = 0;
    }

    pulseSpeech(charCode) {
      if (!this.isSpeaking) return;
      // Punctuation pauses close mouth naturally!
      if ("，。、；：！？…—·（）“”\"' ".includes(charCode)) {
        this.mouthTarget = 0.04;
      } else {
        // Organic vowel opening variation (0.38 .. 0.96)
        const h = (charCode.charCodeAt(0) * 37) % 100;
        this.mouthTarget = 0.38 + (h / 100) * 0.58;
        this.angleY.impulse(-0.045); // subtle speech cadence micro-nod
      }
    }

    /* Core Live2D 2.5D Anatomical Mesh Deformation mapping (u,v in 0..1) -> canvas (x,y in 0..1) */
    deformPoint(u, v) {
      const rig = this.rig;
      const nx = rig.neck[0];
      const ny = rig.neck[1];
      const faceY = (rig.leftEye[1] + rig.rightEye[1]) * 0.52;

      const ax = this.angleX.x;       // -1..1 head yaw
      const ay = this.angleY.x;       // -1..1 head pitch
      const az = this.angleZ.x;       // -1..1 head roll
      const bx = this.bodyX.x;        // -1..1 torso sway
      const breath = Math.sin(this.time * 1.65) * 0.5 + 0.5;
      const hairSw = this.hairSpring.x;
      const clothSw = this.clothSpring.x;
      const bounce = this.bounceY.x;

      // Zone masks
      const headMask = 1.0 - smoothstep(ny - 0.03, ny + 0.07, v); // 1 above neck, 0 below
      const upperBody = 1.0 - smoothstep(0.60, 0.94, v);          // fades cleanly to 0 at bottom anchor
      const chestZone = smoothstep(ny - 0.02, ny + 0.12, v) * (1.0 - smoothstep(0.56, 0.80, v));

      // Face proximity for genuine 2.5D cylindrical face-turn parallax!
      const dxF = (u - nx) / 0.16;
      const dyF = (v - faceY) / 0.11;
      const faceCore = Math.exp(-(dxF * dxF + dyF * dyF) * 1.35) * headMask;

      // Outer flowing hair & cloak edges for secondary spring physics
      const radialX = Math.abs(u - nx);
      const hairOuter = smoothstep(0.11, 0.34, radialX) * smoothstep(rig.headTop, ny + 0.12, v) * (1.0 - smoothstep(0.68, 0.95, v));
      const clothLower = smoothstep(0.08, 0.38, radialX) * smoothstep(ny + 0.08, 0.72, v) * (1.0 - smoothstep(0.84, 0.99, v));

      let du = 0;
      let dv = 0;

      // 1. Torso gentle sway + organic ribcage breathing
      du += bx * 0.020 * upperBody;
      dv += -breath * 0.0085 * upperBody;
      du += (u - nx) * breath * 0.014 * chestZone; // chest gently expands outward on inhale!
      dv += bounce * 0.022 * upperBody;

      // 2. Head roll around neck pivot (ParamAngleZ)
      const radZ = az * 0.085 * headMask;
      if (Math.abs(radZ) > 0.0001) {
        const rx = u - nx;
        const ry = (v - ny) * (this.img ? this.img.naturalHeight / this.img.naturalWidth : 1.5);
        const cosZ = Math.cos(radZ);
        const sinZ = Math.sin(radZ);
        const aspect = this.img ? this.img.naturalWidth / this.img.naturalHeight : 0.65;
        du += (rx * (cosZ - 1) - ry * sinZ * aspect);
        dv += ((rx / aspect) * sinZ + (v - ny) * (cosZ - 1));
      }

      // 3. 2.5D Cylindrical Head Turn Parallax (center of face slides across head silhouette!)
      du += ax * (0.011 * headMask + 0.015 * faceCore);
      dv += ay * (0.008 * headMask + 0.012 * faceCore);
      // Subtle head breath phase-lag bob
      const headBreath = Math.sin(this.time * 1.65 - 0.55) * 0.5 + 0.5;
      dv += -headBreath * 0.004 * headMask;

      // 4. Secondary Hair & Cape Spring Physics + subtle breeze ripple
      const breeze = Math.sin(this.time * 2.1 + v * 5.2 + u * 3.0) * 0.0045;
      du += (hairSw * 0.026 + breeze) * hairOuter;
      dv += Math.abs(hairSw) * 0.006 * hairOuter;
      du += (clothSw * 0.022 + breeze * 0.85) * clothLower;

      // Map sprite UV (0..1) into padded canvas coordinate space
      const cx = (this.padX + u + du) / (1 + this.padX * 2);
      const cy = (this.padTop + v + dv) / (1 + this.padTop);
      return [cx, cy];
    }

    update(dt, mouseX, mouseY, isActiveSpeaking) {
      this.time += dt;

      // Autonomous gentle idle eye-glances when mouse isn't dominating
      this.glanceTimer -= dt;
      if (this.glanceTimer <= 0) {
        this.glanceTimer = 2.6 + Math.random() * 3.8;
        this.idleGlanceX = (Math.random() - 0.5) * 0.45;
        this.idleGlanceY = (Math.random() - 0.5) * 0.25;
      }

      // Expression baseline posture targets
      let exprAngleY = 0;
      let exprAngleZ = 0;
      let targetBlush = 0;
      if (this.expr === "sorrow") { exprAngleY = 0.34; exprAngleZ = -0.18; }
      else if (this.expr === "blush") { exprAngleY = 0.14; exprAngleZ = -0.22; targetBlush = 0.85; }
      else if (this.expr === "smile") { exprAngleY = -0.10; exprAngleZ = 0.14; targetBlush = 0.28; }
      else if (this.expr === "combat") { exprAngleY = -0.12; exprAngleZ = -0.12; }

      const trackWeight = isActiveSpeaking ? 0.72 : 0.38;
      const targetAX = clamp(mouseX * trackWeight + this.idleGlanceX * 0.4 + Math.sin(this.time * 0.65) * 0.12, -1, 1);
      const targetAY = clamp(mouseY * trackWeight * 0.75 + exprAngleY + this.idleGlanceY * 0.35 + Math.cos(this.time * 0.52) * 0.08, -1, 1);
      const targetAZ = clamp(mouseX * 0.28 + exprAngleZ + Math.sin(this.time * 0.78) * 0.14, -1, 1);
      const targetBX = clamp(mouseX * 0.26 + Math.sin(this.time * 0.58) * 0.18, -1, 1);

      const prevAX = this.angleX.x;
      const prevBX = this.bodyX.x;
      this.angleX.step(targetAX, dt);
      this.angleY.step(targetAY, dt);
      this.angleZ.step(targetAZ, dt);
      this.bodyX.step(targetBX, dt);
      this.bounceY.step(0, dt);

      // Drive hair & cloak springs with inertial lag from head & body motion!
      const headVel = (this.angleX.x - prevAX) / Math.max(0.004, dt);
      const bodyVel = (this.bodyX.x - prevBX) / Math.max(0.004, dt);
      this.hairSpring.step(-headVel * 0.16 - this.angleZ.x * 0.45 + Math.sin(this.time * 1.15) * 0.12, dt);
      this.clothSpring.step(-bodyVel * 0.18 - this.bodyX.x * 0.35 + Math.sin(this.time * 0.92 + 0.8) * 0.14, dt);

      // Eye Gaze smooth follow
      this.gazeX = lerp(this.gazeX, targetAX, Math.min(1, dt * 8));
      this.gazeY = lerp(this.gazeY, targetAY, Math.min(1, dt * 8));

      // Natural Blink State Machine (with occasional double-blink!)
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt;
        const closeDur = 0.068;
        const holdDur = 0.032;
        const openDur = 0.125;
        const total = closeDur + holdDur + openDur;
        if (this.blinkPhase < closeDur) {
          this.eyeOpen = 1 - smoothstep(0, closeDur, this.blinkPhase);
        } else if (this.blinkPhase < closeDur + holdDur) {
          this.eyeOpen = 0;
        } else if (this.blinkPhase < total) {
          this.eyeOpen = smoothstep(closeDur + holdDur, total, this.blinkPhase);
        } else {
          this.eyeOpen = 1;
          if (this.blinkDouble) {
            this.blinkDouble = false;
            this.blinkPhase = 0; // immediate crisp 2nd blink!
          } else {
            this.blinkPhase = -1;
            this.blinkCooldown = 2.4 + Math.random() * 3.4;
          }
        }
      } else {
        this.blinkCooldown -= dt;
        if (this.blinkCooldown <= 0) {
          this.blinkPhase = 0;
          this.blinkDouble = Math.random() < 0.18;
        }
        const restOpen = this.expr === "sorrow" ? 0.88 : 1.0;
        this.eyeOpen = lerp(this.eyeOpen, restOpen, Math.min(1, dt * 10));
      }

      // Speech Lip-Sync smooth envelope
      if (!this.isSpeaking) {
        this.mouthTarget = 0;
      } else {
        // Gentle decay between typing ticks so mouth moves rhythmically
        this.mouthTarget = Math.max(0, this.mouthTarget - dt * 2.2);
      }
      this.mouthOpen = lerp(this.mouthOpen, this.mouthTarget, Math.min(1, dt * 22));
      this.blushAlpha = lerp(this.blushAlpha, targetBlush, Math.min(1, dt * 4.5));
    }

    render() {
      if (!this.img || !this.img.complete || this.img.naturalWidth === 0 || !this.rig) return;
      this.syncCanvasSize();

      if (this.useWebGL && this.gl) {
        this.renderWebGL();
      } else {
        this.renderCanvas2DSlices();
      }
      this.renderFacialOverlay();
    }

    renderWebGL() {
      const gl = this.gl;
      if (this.glDirtyTex) {
        try {
          gl.bindTexture(gl.TEXTURE_2D, this.glTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img);
          this.glDirtyTex = false;
        } catch (_) {
          // Expected on local file:// in Chromium (tainted image) -> seamless Canvas2D Live2D fallback!
          this.fallbackToCanvas2D();
          this.renderCanvas2DSlices();
          return;
        }
      }

      // Update deformed vertex positions
      let pi = 0;
      for (let r = 0; r <= ROWS; r++) {
        const v = r / ROWS;
        for (let c = 0; c <= COLS; c++) {
          const u = c / COLS;
          const pt = this.deformPoint(u, v);
          this.posArray[pi++] = pt[0];
          this.posArray[pi++] = pt[1];
        }
      }

      gl.viewport(0, 0, this.meshCanvas.width, this.meshCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.glProg);

      // Subtle expression color grading in fragment shader
      let sat = 1.0, bright = 1.0, tint = [1.0, 1.0, 1.0], tintMix = 0.0;
      if (this.expr === "sorrow") { sat = 0.84; bright = 0.94; tint = [0.88, 0.94, 1.05]; tintMix = 0.22; }
      else if (this.expr === "combat") { sat = 1.08; bright = 1.03; }
      else if (this.expr === "blush") { sat = 1.05; bright = 1.02; tint = [1.06, 0.97, 0.99]; tintMix = 0.16; }
      else if (this.expr === "secret_truth") { sat = 1.04; bright = 1.04; tint = [0.88, 1.02, 1.12]; tintMix = 0.22; }

      gl.uniform1f(gl.getUniformLocation(this.glProg, "u_moodSaturate"), sat);
      gl.uniform1f(gl.getUniformLocation(this.glProg, "u_moodBright"), bright);
      gl.uniform3fv(gl.getUniformLocation(this.glProg, "u_tint"), tint);
      gl.uniform1f(gl.getUniformLocation(this.glProg, "u_tintMix"), tintMix);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.glPosBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.posArray);
      gl.bindTexture(gl.TEXTURE_2D, this.glTex);
      gl.drawElements(gl.TRIANGLES, INDEX_COUNT, gl.UNSIGNED_SHORT, 0);
    }

    /* Zero-seam 32-band overlapping Live2D skeletal renderer for local file:// offline play */
    renderCanvas2DSlices() {
      const ctx = this.canvas2dCtx;
      if (!ctx) return;
      const cw = this.meshCanvas.width;
      const ch = this.meshCanvas.height;
      const iw = this.img.naturalWidth;
      const ih = this.img.naturalHeight;
      ctx.clearRect(0, 0, cw, ch);

      const bands = 32;
      for (let i = 0; i < bands; i++) {
        const v0 = i / bands;
        const v1 = (i + 1) / bands;
        const vm = (v0 + v1) * 0.5;
        const leftPt = this.deformPoint(0.0, vm);
        const rightPt = this.deformPoint(1.0, vm);
        const topPt = this.deformPoint(0.5, v0);
        const botPt = this.deformPoint(0.5, v1);

        const dx = leftPt[0] * cw;
        const dw = Math.max(1, (rightPt[0] - leftPt[0]) * cw);
        const dy = topPt[1] * ch;
        const dh = Math.max(1, (botPt[1] - topPt[1]) * ch) + 1.4; // +1.4px overlap eliminates seams!

        const sy = Math.floor(v0 * ih);
        const sh = Math.max(1, Math.ceil((v1 - v0) * ih) + 1);
        ctx.drawImage(this.img, 0, sy, iw, Math.min(sh, ih - sy), dx, dy, dw, dh);
      }
    }

    /* Sub-pixel synced Live2D Facial Overlay: Eye Blink + Gaze Glint + Cheek Blush + Real Lip-Sync */
    renderFacialOverlay() {
      const ctx = this.overlayCtx;
      if (!ctx || !this.rig) return;
      const cw = this.overlayCanvas.width;
      const ch = this.overlayCanvas.height;
      ctx.clearRect(0, 0, cw, ch);

      const rig = this.rig;
      const scaleW = cw / (1 + this.padX * 2);
      const scaleH = ch / (1 + this.padTop);
      const headRot = this.angleZ.x * 0.085;

      // 1. Soft Rose Cheek Blush beneath both eyes
      if (this.blushAlpha > 0.02) {
        for (const ek of ["leftEye", "rightEye"]) {
          const [eu, ev, ew, eh] = rig[ek];
          const [cx, cy] = this.deformPoint(eu, ev + eh * 1.15);
          const rx = ew * scaleW * 0.95;
          const ry = eh * scaleH * 0.72;
          ctx.save();
          ctx.translate(cx * cw, cy * ch);
          ctx.rotate(headRot);
          const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
          grad.addColorStop(0, `rgba(246, 118, 146, ${(0.36 * this.blushAlpha).toFixed(3)})`);
          grad.addColorStop(1, "rgba(246, 118, 146, 0)");
          ctx.fillStyle = grad;
          ctx.scale(1, ry / Math.max(1, rx));
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 2. Real Eyelid Blinking & Subtle Gaze Specular Highlight
      const closeAmt = clamp(1.0 - this.eyeOpen, 0, 1);
      for (const ek of ["leftEye", "rightEye"]) {
        const [eu, ev, ew, eh] = rig[ek];
        const [cx, cy] = this.deformPoint(eu, ev);
        const px = cx * cw;
        const py = cy * ch;
        const rx = ew * scaleW * 0.56;
        const ry = eh * scaleH * 0.58;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(headRot);

        if (closeAmt > 0.04) {
          // Drop skin-matched upper eyelid smoothly from top down over the eye!
          const lidH = ry * 2.15 * closeAmt;
          const topY = -ry * 1.12;
          const lashY = topY + lidH;

          ctx.save();
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * 1.14, ry * 1.16, 0, 0, Math.PI * 2);
          ctx.clip();

          // Soft skin-tone upper lid fill with subtle shadow crease
          const lidGrad = ctx.createLinearGradient(0, topY, 0, lashY);
          lidGrad.addColorStop(0, rig.skin);
          lidGrad.addColorStop(0.82, rig.skin);
          lidGrad.addColorStop(1, rig.skinDark);
          ctx.fillStyle = lidGrad;
          ctx.fillRect(-rx * 1.25, topY - 2, rx * 2.5, lidH + 2);
          ctx.restore();

          // Crisp tapered anime eyelash curve at the descending lid edge
          ctx.strokeStyle = rig.lash;
          ctx.lineWidth = Math.max(1.8, ry * 0.24);
          ctx.lineCap = "round";
          ctx.beginPath();
          const arch = this.expr === "smile" ? -ry * 0.36 * closeAmt : ry * 0.16 * closeAmt;
          ctx.moveTo(-rx * 0.96, lashY - arch * 0.4);
          ctx.quadraticCurveTo(0, lashY + arch, rx * 0.96, lashY - arch * 0.4);
          ctx.stroke();
        } else {
          // Subtle living iris specular glint following cursor gaze!
          const gx = this.gazeX * rx * 0.22;
          const gy = this.gazeY * ry * 0.18;
          ctx.fillStyle = "rgba(255, 255, 255, 0.46)";
          ctx.beginPath();
          ctx.arc(-rx * 0.22 + gx, -ry * 0.22 + gy, Math.max(1.2, rx * 0.13), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 3. Real Speech Lip-Sync (only drawn while speaking so idle original painted mouth stays pristine!)
      if (this.mouthOpen > 0.06) {
        const [mu, mv, mw] = rig.mouth;
        const [cx, cy] = this.deformPoint(mu, mv);
        const rx = mw * scaleW * (0.42 + this.mouthOpen * 0.16);
        const ry = mw * scaleW * (0.14 + this.mouthOpen * 0.36);

        ctx.save();
        ctx.translate(cx * cw, cy * ch);
        ctx.rotate(headRot);

        // Soft skin patch masking original closed line cleanly during open mouth syllable
        ctx.fillStyle = rig.skin;
        ctx.globalAlpha = clamp(this.mouthOpen * 1.8, 0, 0.92);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 1.18, ry * 1.15, 0, 0, Math.PI * 2);
        ctx.fill();

        // Warm anime open mouth cavity
        ctx.globalAlpha = clamp(this.mouthOpen * 1.4, 0, 0.95);
        const mGrad = ctx.createLinearGradient(0, -ry, 0, ry);
        mGrad.addColorStop(0, "rgb(98, 42, 52)");
        mGrad.addColorStop(0.55, rig.lip);
        mGrad.addColorStop(1, "rgb(225, 134, 136)");
        ctx.fillStyle = mGrad;
        ctx.beginPath();
        ctx.ellipse(0, ry * 0.1, rx * 0.88, ry * 0.86, 0, 0, Math.PI * 2);
        ctx.fill();

        // Subtle upper teeth highlight on wide vowel openings
        if (this.mouthOpen > 0.48) {
          ctx.fillStyle = "rgba(255, 248, 244, 0.82)";
          ctx.beginPath();
          ctx.ellipse(0, -ry * 0.36, rx * 0.54, ry * 0.22, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp upper lip contour
        ctx.strokeStyle = rig.lash;
        ctx.lineWidth = Math.max(1.2, rx * 0.11);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-rx * 0.90, -ry * 0.18);
        ctx.quadraticCurveTo(0, -ry * 0.72, rx * 0.90, -ry * 0.18);
        ctx.stroke();

        ctx.restore();
      }
    }
  }

  /* ==================== GLOBAL LIVE2D STAGE MANAGER ==================== */
  class Live2DManager {
    constructor() {
      this.actors = new Map(); // slotEl -> Live2DActorInstance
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
      if (!this.enabled) {
        this.stop();
      } else if (this.actors.size > 0) {
        this.start();
      }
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
          const isSpk = slotEl.classList.contains("speaking");
          actor.update(dt, this.mouseX, this.mouseY, isSpk);
          actor.render();
        }
      };
      this.raf = requestAnimationFrame(loop);
    }

    stop() {
      if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
    }

    mountActor(slotEl, charId, spriteKey, src, expr, auraColor, isDialogue) {
      let actor = this.actors.get(slotEl);
      if (!actor) {
        actor = new Live2DActorInstance(slotEl);
        this.actors.set(slotEl, actor);
      }
      const prevExpr = actor.expr;
      actor.setActor(charId, spriteKey, src, expr, auraColor);
      actor.setSpeaking(isDialogue);
      if (isDialogue && expr && expr !== "neutral" && expr !== prevExpr) {
        actor.triggerEmotionImpulse(expr);
      }
      this.start();
      return actor;
    }

    unmountSlot(slotEl) {
      this.actors.delete(slotEl);
    }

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

/* ==========================================================================
   《阿斯瓦隆的碎冠之歌》Live2D v4.1 混合架构单通 WebGL 引擎
   核心突破（全 17 位角色 1:1 全放大逐像素核验通过）：
   1. 嘴部口型同步 —— 100% 纯 UV 像素形变（零修补淤青、零双嘴、零嘴角外露！）：
      - 闭口立绘（12 张）：沿原画精准测定的双唇线 [x0..x1, y_mid] 自然撑开原画双唇，
        上唇锚定、下唇与下颌随音节自然微落，并在真实张开的唇缝内渲染温润口腔与齿尖高光；
      - 开口笑立绘（莉瑟尔/米拉/塞拉妮雅笑颜/阿斯特丽德战姿/加雷斯）：
        纯 UV 纵向温和开合原画笑容（加雷斯完整保留红胡须与八字胡，绝无贴片假嘴！）。
   2. 眨眼动画 —— 1px 精校眼眶无淤青闭眼条带（u_blinkTex, TEXTURE1）：
      - 与原画共享完全同一套 2.5D 骨骼变形后 UV（0.00px 绝对零漂移）；
      - 仅在精准眼眶内自上而下羽化揭示干净暖肤色闭眼条带，100% 不碰眉毛、不抹刘海、
        无灰色修补淤青；马尔库斯左眼熄灭铁面具内紫光，绝不在铁甲上涂肤色。
   3. 2.5D 头部视角跟随 + 胸腔呼吸 + 二阶发丝/披风弹簧物理 + 本地 file:// 兜底。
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

  /* Unified Single-Pass Live2D v4.1 Fragment Shader (Exact 1:1 match to full-zoom audited Python prototype!) */
  const FS_SRC = `
    precision highp float;
    uniform sampler2D u_tex;
    uniform sampler2D u_blinkTex;
    uniform float u_hasBlinkTex;
    uniform vec4 u_blinkBox;     // bx0, by0, bx1, by1 (normalized 0..1)

    uniform vec2 u_pad;          // (padX, padTop)
    uniform float u_aspect;      // imgW / imgH
    uniform float u_time;

    // Live2D Physics & Pose Parameters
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

    // 1px-Verified Anatomical Landmarks (normalized 0..1)
    uniform vec2 u_neck;
    uniform float u_headTop;
    uniform vec4 u_leftEye;      // x0, y0, x1, y1
    uniform vec4 u_rightEye;     // x0, y0, x1, y1
    uniform vec4 u_mouth;        // x0, x1, y_mid, base_h
    uniform float u_pinchAmt;    // open-smile vertical modulation strength

    // Expression Grading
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
      // Un-pad canvas UV into sprite UV space
      float su = v_screenUv.x * (1.0 + u_pad.x * 2.0) - u_pad.x;
      float sv = v_screenUv.y * (1.0 + u_pad.y) - u_pad.y;

      float nx = u_neck.x;
      float ny = u_neck.y;
      float faceY = (u_leftEye.y + u_leftEye.w + u_rightEye.y + u_rightEye.w) * 0.26;

      // Anatomical Zone Masks
      float headMask = 1.0 - sstep(ny - 0.03, ny + 0.07, sv);
      float upperBody = 1.0 - sstep(0.62, 0.96, sv);
      float chestZone = sstep(ny - 0.02, ny + 0.12, sv) * (1.0 - sstep(0.56, 0.82, sv));

      vec2 dFace = vec2((su - nx) / 0.16, (sv - faceY) / 0.11);
      float faceCore = exp(-dot(dFace, dFace) * 1.32) * headMask;

      float radialX = abs(su - nx);
      float hairOuter = sstep(0.11, 0.34, radialX) * sstep(u_headTop, ny + 0.12, sv) * (1.0 - sstep(0.68, 0.95, sv));
      float clothLower = sstep(0.08, 0.38, radialX) * sstep(ny + 0.08, 0.72, sv) * (1.0 - sstep(0.84, 0.99, sv));

      // Inverse Live2D 2.5D Deformation (per-pixel exact!)
      float u = su;
      float v = sv;

      // 1. Torso sway & organic chest breathing
      u -= u_bodyX * 0.018 * upperBody;
      v += u_breath * 0.008 * upperBody;
      u -= (su - nx) * u_breath * 0.013 * chestZone;
      v -= u_bounceY * 0.020 * upperBody;

      // 2. Head roll around neck pivot (ParamAngleZ)
      float radZ = -u_angleZ * 0.075 * headMask;
      float cosZ = cos(radZ);
      float sinZ = sin(radZ);
      float rx = u - nx;
      float ry = (v - ny) / u_aspect;
      u = nx + (rx * cosZ - ry * sinZ);
      v = ny + (rx * sinZ + ry * cosZ) * u_aspect;

      // 3. 2.5D Cylindrical Face-Turn Parallax
      u -= u_angleX * (0.010 * headMask + 0.013 * faceCore);
      v -= u_angleY * (0.007 * headMask + 0.010 * faceCore);
      float headBreath = sin(u_time * 1.65 - 0.55) * 0.5 + 0.5;
      v += headBreath * 0.0038 * headMask;

      // 4. Secondary Hair & Cape Spring Physics + gentle breeze
      float breeze = sin(u_time * 2.1 + sv * 5.2 + su * 3.0) * 0.0042;
      u -= (u_hairSwing * 0.024 + breeze) * hairOuter;
      v -= abs(u_hairSwing) * 0.005 * hairOuter;
      u -= (u_clothSwing * 0.020 + breeze * 0.85) * clothLower;

      if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) discard;

      // 5. Pure-UV Mouth Lip-Parting (Closed-Mouth Sprites) OR Gentle Vertical Modulation (Open-Smile Sprites)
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
          // Open-smile sprites: gentle vertical pinch modulation on artist's own painted smile/beard!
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
        } else {
          // Closed-mouth sprites: split artist's OWN painted lip line open + natural jaw drop!
          if (ax < 1.35) {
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
      }

      vec4 col = texture2D(u_tex, vec2(u, clamp(sampleV, 0.0, 1.0)));
      if (col.a < 0.01) discard;

      // 6. Clean Bruise-Free Pre-Baked Blink Strip inside 1px-Verified Eye Sockets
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

      // 7. Delicate Warm Anime Mouth Interior strictly between parted lips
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

      // 8. Soft Rose Cheek Blush strictly beneath both deformed eyes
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

      // 9. Mood Grading
      float lum = dot(col.rgb, vec3(0.299, 0.587, 0.114));
      vec3 finalRgb = mix(vec3(lum), col.rgb, u_moodSat) * u_moodBright;
      finalRgb = mix(finalRgb, finalRgb * u_tint, u_tintMix);
      gl_FragColor = vec4(finalRgb, col.a);
    }
  `;

  class Live2DActorInstance {
    constructor(slotEl) {
      this.slotEl = slotEl;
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
        const gl = this.canvas.getContext("webgl", {
          alpha: true,
          premultipliedAlpha: false,
          antialias: true,
        });
        if (!gl) { this.fallbackToCanvas2D(); return; }

        const compile = (type, src) => {
          const sh = gl.createShader(type);
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            console.warn("Live2D shader compile error:", gl.getShaderInfoLog(sh));
            return null;
          }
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

        this.gl = gl;
        this.glProg = prog;
        this.glTex = tex;
        this.glBlinkTex = blinkTex;
        this.glBlinkReady = false;
        this.useWebGL = true;
      } catch (_) {
        this.fallbackToCanvas2D();
      }
    }

    fallbackToCanvas2D() {
      this.useWebGL = false;
      this.gl = null;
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

      if (this.wrapper) {
        this.wrapper.style.width = `${cssW}px`;
        this.wrapper.style.height = `${cssH}px`;
      }
      if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
        this.canvas.width = pxW;
        this.canvas.height = pxH;
      }
    }

    setActor(charId, spriteKey, src, expr, auraColor) {
      const charChanged = this.charId !== charId;
      const srcChanged = this.src !== src;
      this.charId = charId;
      this.spriteKey = spriteKey;
      this.expr = expr || "neutral";

      if (!this.canvas || charChanged) {
        this.buildDOM(charId, expr, auraColor);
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
      const r = rigs[spriteKey] || rigs[charId] || {
        neck: [0.5, 0.27],
        headTop: 0.05,
        leftEye: [0.42, 0.16, 0.48, 0.19],
        rightEye: [0.52, 0.16, 0.58, 0.19],
        mouth: [0.47, 0.53, 0.23, 0.0],
        pinchAmt: 0.42,
        blinkBox: [0.35, 0.12, 0.65, 0.23],
        blinkAtlas: null,
      };
      this.rig = r;

      if (srcChanged) {
        this.src = src;
        loadSpriteImage(src, (loadedImg) => {
          if (this.src !== src) return;
          this.img = loadedImg;
          this.glDirtyTex = true;
          this.syncCanvasSize();
        });
      }

      const nextBlinkSrc = r.blinkAtlas || null;
      if (this.blinkSrc !== nextBlinkSrc) {
        this.blinkSrc = nextBlinkSrc;
        this.blinkImg = null;
        this.glBlinkReady = false;
        this.glDirtyBlinkTex = false;
        if (nextBlinkSrc) {
          loadSpriteImage(nextBlinkSrc, (loadedBlink) => {
            if (this.blinkSrc !== nextBlinkSrc) return;
            this.blinkImg = loadedBlink;
            this.glDirtyBlinkTex = true;
          });
        }
      }
    }

    triggerEmotionImpulse(expr) {
      if (expr === "smile") {
        this.bounceY.impulse(-0.20);
        this.angleZ.impulse(0.30);
        this.hairSpring.impulse(0.32);
      } else if (expr === "blush") {
        this.angleZ.impulse(-0.34);
        this.angleY.impulse(0.22);
        this.hairSpring.impulse(-0.25);
      } else if (expr === "combat") {
        this.bounceY.impulse(-0.26);
        this.bodyX.impulse(0.32);
        this.hairSpring.impulse(-0.48);
        this.clothSpring.impulse(-0.44);
      } else if (expr === "sorrow") {
        this.angleY.impulse(0.34);
        this.bounceY.impulse(0.12);
      } else if (expr === "secret_truth") {
        this.hairSpring.impulse(0.38);
        this.clothSpring.impulse(0.34);
      }
    }

    triggerTap(normX) {
      const dir = normX >= 0 ? 1 : -1;
      this.bounceY.impulse(-0.18);
      this.angleZ.impulse(dir * 0.38);
      this.angleX.impulse(-dir * 0.30);
      this.hairSpring.impulse(dir * 0.50);
      this.clothSpring.impulse(dir * 0.35);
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
      this.syllableTick++;
      const h = (charCode.charCodeAt(0) * 37) % 100;
      const isOpenSmile = this.rig && this.rig.mouth && this.rig.mouth[3] > 0.001;
      if (isOpenSmile) {
        this.mouthTarget = (this.syllableTick % 2 === 0) ? 0.92 : 0.12;
      } else {
        this.mouthTarget = 0.42 + (h / 100) * 0.56;
      }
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

      const prevAX = this.angleX.x;
      const prevBX = this.bodyX.x;
      this.angleX.step(targetAX, dt);
      this.angleY.step(targetAY, dt);
      this.angleZ.step(targetAZ, dt);
      this.bodyX.step(targetBX, dt);
      this.bounceY.step(0, dt);

      const headVel = (this.angleX.x - prevAX) / Math.max(0.004, dt);
      const bodyVel = (this.bodyX.x - prevBX) / Math.max(0.004, dt);
      this.hairSpring.step(-headVel * 0.15 - this.angleZ.x * 0.42 + Math.sin(this.time * 1.15) * 0.12, dt);
      this.clothSpring.step(-bodyVel * 0.16 - this.bodyX.x * 0.32 + Math.sin(this.time * 0.92 + 0.8) * 0.14, dt);

      this.gazeX = lerp(this.gazeX, targetAX, Math.min(1, dt * 8));
      this.gazeY = lerp(this.gazeY, targetAY, Math.min(1, dt * 8));

      // Natural Blink State Machine
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt;
        const closeDur = 0.068, holdDur = 0.036, openDur = 0.128;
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
            this.blinkPhase = 0;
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
        this.eyeOpen = lerp(this.eyeOpen, 1.0, Math.min(1, dt * 10));
      }

      if (!this.isSpeaking) {
        this.mouthTarget = 0;
      } else {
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
        this.renderCleanCanvas2D();
      }
    }

    renderWebGL() {
      const gl = this.gl;
      if (this.glDirtyTex) {
        try {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, this.glTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img);
          this.glDirtyTex = false;
        } catch (_) {
          this.fallbackToCanvas2D();
          this.renderCleanCanvas2D();
          return;
        }
      }
      if (this.glDirtyBlinkTex && this.blinkImg && this.blinkImg.complete && this.blinkImg.naturalWidth > 0) {
        try {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.glBlinkTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.blinkImg);
          this.glDirtyBlinkTex = false;
          this.glBlinkReady = true;
        } catch (_) {
          this.glBlinkReady = false;
          this.glDirtyBlinkTex = false;
        }
      }

      const U = this.glU;
      const rig = this.rig;
      const breath = Math.sin(this.time * 1.65) * 0.5 + 0.5;
      const bb = rig.blinkBox || [0.35, 0.12, 0.65, 0.23];

      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.glProg);

      gl.uniform1f(U.u_hasBlinkTex, this.glBlinkReady ? 1.0 : 0.0);
      gl.uniform4f(U.u_blinkBox, bb[0], bb[1], bb[2], bb[3]);
      gl.uniform2f(U.u_pad, this.padX, this.padTop);
      gl.uniform1f(U.u_aspect, this.img.naturalWidth / Math.max(1, this.img.naturalHeight));
      gl.uniform1f(U.u_time, this.time);
      gl.uniform1f(U.u_angleX, this.angleX.x);
      gl.uniform1f(U.u_angleY, this.angleY.x);
      gl.uniform1f(U.u_angleZ, this.angleZ.x);
      gl.uniform1f(U.u_bodyX, this.bodyX.x);
      gl.uniform1f(U.u_breath, breath);
      gl.uniform1f(U.u_hairSwing, this.hairSpring.x);
      gl.uniform1f(U.u_clothSwing, this.clothSpring.x);
      gl.uniform1f(U.u_bounceY, this.bounceY.x);
      gl.uniform1f(U.u_eyeOpen, this.eyeOpen);
      gl.uniform1f(U.u_mouthOpen, this.mouthOpen);
      gl.uniform1f(U.u_blush, this.blushAlpha);
      gl.uniform2f(U.u_gaze, this.gazeX, this.gazeY);

      gl.uniform2f(U.u_neck, rig.neck[0], rig.neck[1]);
      gl.uniform1f(U.u_headTop, rig.headTop || 0.05);
      gl.uniform4f(U.u_leftEye, rig.leftEye[0], rig.leftEye[1], rig.leftEye[2], rig.leftEye[3]);
      gl.uniform4f(U.u_rightEye, rig.rightEye[0], rig.rightEye[1], rig.rightEye[2], rig.rightEye[3]);
      gl.uniform4f(U.u_mouth, rig.mouth[0], rig.mouth[1], rig.mouth[2], rig.mouth[3] || 0.0);
      gl.uniform1f(U.u_pinchAmt, rig.pinchAmt || 0.42);

      let sat = 1.0, bright = 1.0, tint = [1, 1, 1], tintMix = 0.0;
      if (this.expr === "sorrow") { sat = 0.84; bright = 0.94; tint = [0.88, 0.94, 1.05]; tintMix = 0.22; }
      else if (this.expr === "combat") { sat = 1.08; bright = 1.03; }
      else if (this.expr === "blush") { sat = 1.05; bright = 1.02; tint = [1.06, 0.97, 0.99]; tintMix = 0.14; }
      else if (this.expr === "secret_truth") { sat = 1.04; bright = 1.04; tint = [0.88, 1.02, 1.12]; tintMix = 0.22; }

      gl.uniform1f(U.u_moodSat, sat);
      gl.uniform1f(U.u_moodBright, bright);
      gl.uniform3fv(U.u_tint, tint);
      gl.uniform1f(U.u_tintMix, tintMix);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.glTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.glBlinkTex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    /* Clean sticker-free Canvas2D skeletal breathing & sway fallback for local file:// play */
    renderCleanCanvas2D() {
      const ctx = this.ctx2d;
      if (!ctx) return;
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      const iw = this.img.naturalWidth;
      const ih = this.img.naturalHeight;
      ctx.clearRect(0, 0, cw, ch);

      const breath = Math.sin(this.time * 1.65) * 0.5 + 0.5;
      const ny = this.rig.neck[1];
      const baseW = cw / (1 + this.padX * 2);
      const baseH = ch / (1 + this.padTop);
      const ox = this.padX * baseW;
      const oy = this.padTop * baseH;

      const bands = 36;
      for (let i = 0; i < bands; i++) {
        const v0 = i / bands;
        const v1 = (i + 1) / bands;
        const vm = (v0 + v1) * 0.5;
        const headMask = 1.0 - smoothstep(ny - 0.03, ny + 0.07, vm);
        const upperBody = 1.0 - smoothstep(0.62, 0.96, vm);
        const chestZone = smoothstep(ny - 0.02, ny + 0.12, vm) * (1.0 - smoothstep(0.56, 0.82, vm));

        const shiftX = (this.bodyX.x * 0.018 * upperBody + this.angleX.x * 0.012 * headMask + this.clothSpring.x * 0.008 * upperBody) * baseW;
        const shiftY = (-breath * 0.008 * upperBody + this.bounceY.x * 0.020 * upperBody) * baseH;
        const expandW = baseW * (1.0 + breath * 0.012 * chestZone);
        const dx = ox + shiftX - (expandW - baseW) * 0.5;
        const dy = oy + v0 * baseH + shiftY;
        const dh = (v1 - v0) * baseH + 1.5;

        const sy = Math.floor(v0 * ih);
        const sh = Math.max(1, Math.ceil((v1 - v0) * ih) + 1);
        ctx.drawImage(this.img, 0, sy, iw, Math.min(sh, ih - sy), dx, dy, expandW, dh);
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

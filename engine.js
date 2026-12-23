/* ==========================================================================
   《阿斯瓦隆的碎冠之歌》电影级视觉小说动态引擎 v3.0（Denova v5.1）
   特性：rAF 阻尼视差 · DPR 柔焦粒子 · 三槽智能舞台(含居中槽) · 真数值闭环与反刷回滚 ·
        选后即时反应节拍 · 旗标剧情差分 · 正文专名超链 · SVG 追想双轴星轨图 ·
        究明矛盾指认解谜 · 真已读快进 · 存档 JSON 导出导入 · 字号缩放与预加载
   ========================================================================== */

(function () {
  "use strict";

  const STORAGE_KEY = "asvalon_v5_saves_v1";
  const META_KEY = "asvalon_v5_meta_v2";
  const SETTINGS_KEY = "asvalon_v5_settings_v2";

  const HEROINE_IDS = ["serania", "liesel", "astrid", "sylviane", "mira", "noctia", "rion", "camilla"];
  const HEROINE_ANCHOR_FLAGS = {
    serania: "flag_bell_cipher",
    liesel: "flag_liesel_scar",
    astrid: "flag_astrid_oath",
    sylviane: "flag_poem_acrostic",
    mira: "flag_ark07_plate",
    noctia: "flag_dandelion_keep",
    rion: "flag_rion_applepie",
    camilla: "flag_camilla_ledger",
  };
  const MODE_LABELS = {
    pilgrimage: "巡礼篇",
    remembrance: "追想星轨",
    destruction: "崩坏终战",
    route: "分支终局",
  };
  const EXPR_LABELS = {
    neutral: "沉静",
    smile: "含笑",
    blush: "微红",
    combat: "临阵",
    sorrow: "低沉",
    secret_truth: "星纹共振",
  };
  const VOLUME_NAMES = {
    "vol-01": "第一卷 · 微风初剑与星咏启程（ch-001 ~ ch-016）",
    "vol-02": "第二卷 · 云海飞舟与霜冠挽歌（ch-017 ~ ch-032）",
    "vol-03": "第三卷 · 流沙残碑与叛神圣女（ch-033 ~ ch-048）",
    "vol-04": "第四卷 · 灰烬七日与伪神星穹（ch-049 ~ ch-064）",
    "vol-05": "第五卷 · 碎冠破晓：群星重临之歌（ch-065 ~ ch-080）",
    "routes": "分支终局库 · 八女主个人线 / 四大坏结局 / 双外传 / 双终局（16 节）",
  };

  // 8 flagship interactive contradiction challenges for Archives tab
  const ARCHIVE_CHALLENGES = {
    "ARCH-01": {
      q: "【矛盾指认】圣典称阿斯瓦隆是无边神造大地，哪项实证直接击穿了这一表象？",
      opts: [
        { text: "龙骨光学投影显示其为等效直径 1850 公里、悬停于晨曦星轨道的生态方舟 ARK-07", ok: true },
        { text: "微风谷的木齿风车每天早晨都会向东旋转三圈", ok: false },
        { text: "鎏金港的行商习惯用铁砧红铜子购买黑麦饼", ok: false },
      ],
    },
    "ARCH-02": {
      q: "【矛盾指认】为何白银界柱·奥瑞尔地底总传来每分钟十二次的规律震颤？",
      opts: [
        { text: "那是女神拨动创世银弦赐予谷物的心跳", ok: false },
        { text: "它是方舟中央轨道电梯轴与主冷却散热泵的机械搏动", ok: true },
        { text: "矮人在地下偷挖黑铁矿产生的锤音回声", ok: false },
      ],
    },
    "ARCH-08": {
      q: "【矛盾指认】瑟兰妮娅的白银星咏圣铃内壁为何藏着细密倒刻刻痕？",
      opts: [
        { text: "铁匠铺铸造时的粗心划痕", ok: false },
        { text: "她潜伏八年暗刻的逆频反写矩阵，专用于震碎圣堂单向抽魂阵", ok: true },
        { text: "为了在旅店偷吃核桃派时用来切分酥皮", ok: false },
      ],
    },
    "ARCH-13": {
      q: "【矛盾指认】希尔薇安的《银叶漫游诗集》中真正隐藏着什么？",
      opts: [
        { text: "精灵酿酒师的百年浆果酿秘方", ok: false },
        { text: "各句首字拼出的「断碑血誓」，暗藏三百年前赤铜断碑真相", ok: true },
        { text: "霜冠冻土的假魔法洋葱交易清单", ok: false },
      ],
    },
    "ARCH-18": {
      q: "【矛盾指认】苍风雀号焦黑主脊龙骨上的「ARK-07」残纹意味着什么？",
      opts: [
        { text: "老匠师巴林随手刻下的防雷七符", ok: false },
        { text: "十七年前初代破壁飞舟所用宇航级应急发射龙骨的方舟编号", ok: true },
        { text: "夜莺商盟用来标识走私丝绸的货号", ok: false },
      ],
    },
    "ARCH-31": {
      q: "【矛盾指认】“白雾涤世”为何令微风谷全村人独独忘却了十七年前大雪持续的天数？",
      opts: [
        { text: "那年冬天严寒导致村民普遍患上健忘风寒", ok: false },
        { text: "它是星碑神经微晶气溶胶与定向次声波联动的记忆抹除协议", ok: true },
        { text: "女神慈悲降雾让人们安睡了三天三夜", ok: false },
      ],
    },
    "ARCH-32": {
      q: "【矛盾指认】为何圣历 1385 年冬月廿六之后，微风谷外同时出现两岁艾兰与三岁莉瑟尔？",
      opts: [
        { text: "白金摇篮再生舱强行截断生物重建，将重伤的二人幼龄化送出并清零记忆", ok: true },
        { text: "他们本就是相邻村庄逃难而来的普通孤儿", ok: false },
        { text: "精灵贤者用时间魔法把他们从未来送回过去", ok: false },
      ],
    },
  };

  function defaultGameState() {
    return {
      chapterId: "ch-001",
      sceneIdx: 0,
      beatIdx: 0,
      affection: {
        serania: 10, liesel: 30, astrid: 5, sylviane: 5,
        mira: 10, noctia: 0, rion: 15, camilla: 5,
      },
      truth_sync: 0,
      alliance_bond: 10,
      route_lock_heroine: null,
      ending_branch: "te-01",
      flags: {},
      runArchives: {},       // Per-run archive progression (isolated from meta!)
      claimedRewards: {},    // Ensures each chapter's campfire/alliance reward fires once per run
      history: [],
      backlog: [],
      stageLeft: null,
      stageCenter: null,
      stageRight: null,
    };
  }

  function defaultMeta() {
    return {
      clearedEndings: [],
      unlockedArchives: {},
      seenCGs: [],
      seenChapters: [],
      seenBeats: {},
      freeRoam: false,
    };
  }

  function defaultSettings() {
    return {
      textSpeed: 18,
      autoDelay: 1400,
      bgmVol: 0.26,
      sfxVol: 0.42,
      bgmOn: true,
      textScale: 1.0,
      showChoiceHints: false,
      skipUnread: false,
      typeSfx: false,
      live2dOn: true,
    };
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ==================== DPR-AWARE SOFT-GLOW AMBIENT PARTICLES ==================== */
  class AmbientParticles {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext("2d") : null;
      this.kind = "petals";
      this.particles = [];
      this.raf = null;
      this.dpr = 1;
      this.reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.resize();
      window.addEventListener("resize", () => this.resize());
    }

    resize() {
      if (!this.canvas || !this.ctx) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = window.innerWidth;
      this.h = window.innerHeight;
      this.canvas.width = Math.floor(this.w * this.dpr);
      this.canvas.height = Math.floor(this.h * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.seed();
    }

    setWeather(kind) {
      if (this.kind === kind && this.particles.length) return;
      this.kind = kind || "petals";
      this.seed();
    }

    seed() {
      if (!this.ctx) return;
      const count = Math.min(64, Math.max(22, Math.floor((this.w * this.h) / 25000)));
      this.particles = [];
      for (let i = 0; i < count; i++) {
        const depth = 0.45 + Math.random() * 0.9; // 3-layer depth sizing
        this.particles.push({
          x: Math.random() * this.w,
          y: Math.random() * this.h,
          r: (1.2 + Math.random() * 2.2) * depth,
          vx: (Math.random() - 0.5) * 0.5 * depth,
          vy: (0.18 + Math.random() * 0.62) * depth,
          a: (0.18 + Math.random() * 0.48) * Math.min(1, depth),
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          depth,
        });
      }
    }

    start() {
      if (this.reduced || !this.ctx || this.raf) return;
      const loop = () => {
        this.draw();
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    }

    stop() {
      if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
    }

    draw() {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.clearRect(0, 0, this.w, this.h);
      const k = this.kind;
      for (const p of this.particles) {
        p.phase += 0.017;
        p.rot += 0.012 * p.depth;
        let color = `rgba(240, 214, 154, ${p.a * 0.78})`;
        if (k === "embers") {
          p.y -= p.vy * 1.2;
          p.x += Math.sin(p.phase) * 0.75;
          if (p.y < -12) { p.y = this.h + 12; p.x = Math.random() * this.w; }
          color = `rgba(248, 158, 72, ${p.a})`;
        } else if (k === "stars") {
          const tw = 0.2 + 0.68 * (0.5 + 0.5 * Math.sin(p.phase * 1.5));
          color = `rgba(175, 228, 255, ${tw})`;
        } else if (k === "snow") {
          p.y += p.vy * 1.1;
          p.x += Math.sin(p.phase) * 0.85 - 0.4;
          if (p.y > this.h + 12) { p.y = -12; p.x = Math.random() * this.w; }
          color = `rgba(232, 244, 255, ${p.a})`;
        } else if (k === "ash") {
          p.y += p.vy * 0.75;
          p.x += Math.cos(p.phase) * 0.78 + 0.35;
          if (p.y > this.h + 12) { p.y = -12; p.x = Math.random() * this.w; }
          color = `rgba(210, 202, 220, ${p.a * 0.82})`;
        } else if (k === "wind") {
          p.x += 1.5 + p.r * 0.55;
          p.y += Math.sin(p.phase) * 0.45;
          if (p.x > this.w + 12) { p.x = -12; p.y = Math.random() * this.h; }
          color = `rgba(245, 225, 180, ${p.a * 0.68})`;
        } else {
          p.y += p.vy * 0.5;
          p.x += Math.sin(p.phase) * 0.7 + 0.28;
          if (p.y > this.h + 12) { p.y = -12; p.x = Math.random() * this.w; }
          if (p.x > this.w + 12) p.x = -12;
        }

        // Soft glowing orb / petal shape
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.fillStyle = color;
        if (k === "petals") {
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.55, p.r * 0.72, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const rad = p.r * 1.65;
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
          g.addColorStop(0, color);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  /* ==================== MAIN ENGINE ==================== */
  class AsvalonEngine {
    constructor(data) {
      this.data = data;
      this.chapterMap = new Map(data.chapters.map((c) => [c.id, c]));
      this.cgMap = new Map(data.cg_gallery.map((g) => [g.id, g]));
      this.archiveMap = new Map(data.archives.map((a) => [a.id, a]));
      this.remByChapter = new Map(data.remembrances.map((r) => [r.chapter_id, r]));

      // Build inline keyword index for clickable Codex terms in dialogue
      this.archiveTerms = data.archives
        .filter((a) => a.name && a.name.length >= 2 && a.name.length <= 12)
        .map((a) => ({ term: a.name.split("（")[0].split("·")[0].trim(), id: a.id }))
        .filter((t) => t.term.length >= 2)
        .sort((a, b) => b.term.length - a.term.length);

      this.state = defaultGameState();
      this.meta = this.loadJSON(META_KEY, defaultMeta());
      this.settings = this.loadJSON(SETTINGS_KEY, defaultSettings());

      this.activeBgSlot = "a";
      this.currentBg = null;
      this.typeTimer = null;
      this.autoTimer = null;
      this.skipTimer = null;
      this.ccTimer = null;
      this.cgBannerTimer = null;
      this.isTyping = false;
      this.fullCurrentText = "";
      this.autoMode = false;
      this.skipMode = false;
      this.uiHidden = false;
      this.currentCGInView = null;
      this.activeSpeakingSlot = null;
      this.reactionQueue = null; // { beats: [], idx: 0, nextChapter: "" }
      this.archiveTruthFlip = {};
      this.cgTruthFlip = {};
      this.reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // Smooth rAF lerp parallax state
      this.pxTarget = { x: 0, y: 0 };
      this.pxCurr = { x: 0, y: 0 };

      this.cacheDOM();
      this.titleParticles = new AmbientParticles(this.el.titleCanvas);
      this.stageParticles = new AmbientParticles(this.el.stageCanvas);
      this.applySettings();
      this.bindEvents();
      this.bindParallax();
      this.refreshTitleScreen();
      this.titleParticles.start();
    }

    loadJSON(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        return Object.assign(fallback, JSON.parse(raw));
      } catch (_) {
        return fallback;
      }
    }

    saveJSON(key, val) {
      try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
    }

    cacheDOM() {
      const $ = (id) => document.getElementById(id);
      this.el = {
        titleScreen: $("title-screen"),
        playScreen: $("play-screen"),
        titleParallax: $("title-parallax"),
        cameraRig: $("camera-rig"),
        portraitStage: $("portrait-stage"),
        titleCanvas: $("title-canvas"),
        stageCanvas: $("stage-canvas"),

        btnContinue: $("btn-continue"),
        continueMeta: $("continue-meta"),
        btnNewGame: $("btn-new-game"),
        chkFreeRoam: $("chk-free-roam"),
        titleStatsBadge: $("title-stats-badge"),
        btnTitleBgm: $("btn-title-bgm"),
        btnTitleSettings: $("btn-title-settings"),
        btnTitleChapters: $("btn-title-chapters"),
        btnTitleArchive: $("btn-title-archive"),
        btnTitleBonds: $("btn-title-bonds"),
        btnTitleCG: $("btn-title-cg"),
        btnTitleLoad: $("btn-title-load"),

        bgA: $("bg-layer-a"),
        bgB: $("bg-layer-b"),
        slotLeft: $("slot-left"),
        slotCenter: $("slot-center"),
        slotRight: $("slot-right"),

        fxSlash: $("fx-slash"),
        fxGlitch: $("fx-glitch"),
        fxBlush: $("fx-blush"),
        sceneVeil: $("scene-veil"),
        chapterCard: $("chapter-card"),
        ccMode: $("cc-mode"),
        ccTitle: $("cc-title"),
        ccStamp: $("cc-stamp"),

        cgStageLayer: $("cg-stage-layer"),
        cgStageImg: $("cg-stage-img"),
        cgBanner: $("cg-banner"),
        cgBannerId: $("cg-banner-id"),
        cgBannerTitle: $("cg-banner-title"),
        cgBannerQuote: $("cg-banner-quote"),
        btnCgDetail: $("btn-cg-open-detail"),
        btnCgDismiss: $("btn-cg-dismiss"),

        cgLightbox: $("cg-lightbox"),
        cgLbStage: $("cg-lb-stage"),
        cgLbId: $("cg-lb-id"),
        cgLbTitle: $("cg-lb-title"),
        cgLbQuote: $("cg-lb-quote"),
        cgLbNote: $("cg-lb-note"),
        btnLbFlip: $("btn-lb-flip"),
        btnLbJump: $("btn-lb-jump"),
        btnLbClose: $("btn-lb-close"),

        hudMode: $("hud-mode-badge"),
        hudTitle: $("hud-chapter-title"),
        hudSceneProg: $("hud-scene-progress"),
        hudTimelineLoc: $("hud-timeline-loc"),
        hudTruthVal: $("hud-truth-val"),
        hudBondVal: $("hud-bond-val"),
        hudTruthChip: $("hud-truth-chip"),
        hudBondChip: $("hud-bond-chip"),
        btnOpenCodex: $("btn-open-codex"),
        btnHideUi: $("btn-hide-ui"),
        btnRestoreUi: $("btn-restore-ui"),
        btnReturnTitle: $("btn-return-title"),

        clickZone: $("stage-click-zone"),
        toastStack: $("toast-stack"),
        choiceOverlay: $("choice-overlay"),
        choiceIdLabel: $("choice-id-label"),
        choicePrompt: $("choice-prompt-text"),
        choiceOptions: $("choice-options"),

        dialogueBox: $("dialogue-box"),
        dialogueBodyWrap: $("dialogue-body-wrap"),
        faceMedallion: $("face-medallion"),
        speakerSwatch: $("speaker-swatch"),
        speakerName: $("speaker-name"),
        speakerRole: $("speaker-role"),
        speakerExpr: $("speaker-expr-tag"),
        dialogueText: $("dialogue-text"),
        progConstellation: $("progress-constellation"),
        btnNext: $("btn-next"),

        btnBack: $("btn-back"),
        btnBacklog: $("btn-backlog"),
        btnAuto: $("btn-auto"),
        btnSkip: $("btn-skip"),
        btnQSave: $("btn-qsave"),
        btnQLoad: $("btn-qload"),
        btnSaves: $("btn-saves"),
        btnPrevCh: $("btn-prev-ch"),
        btnNextCh: $("btn-next-ch"),
        btnBgmToggle: $("btn-bgm-toggle"),
        btnSettings: $("btn-settings"),

        modalBackdrop: $("modal-backdrop"),
        modalTitle: $("modal-title"),
        modalTabs: $("modal-tabs"),
        modalBody: $("modal-body"),
        btnCloseModal: $("btn-close-modal"),
      };
    }

    bindParallax() {
      if (this.reducedMotion) return;
      if (window.matchMedia && !window.matchMedia("(pointer: fine)").matches) return;
      window.addEventListener("mousemove", (e) => {
        this.pxTarget.x = (e.clientX / window.innerWidth - 0.5) * 2;
        this.pxTarget.y = (e.clientY / window.innerHeight - 0.5) * 2;
      });
      if (typeof requestAnimationFrame !== "function") return;
      const tick = () => {
        this.pxCurr.x += (this.pxTarget.x - this.pxCurr.x) * 0.08;
        this.pxCurr.y += (this.pxTarget.y - this.pxCurr.y) * 0.08;
        const nx = this.pxCurr.x;
        const ny = this.pxCurr.y;
        if (!this.el.titleScreen.hidden) {
          this.el.titleParallax.style.transform = `translate3d(${(-nx * 9).toFixed(2)}px, ${(-ny * 5).toFixed(2)}px, 0)`;
        } else if (!this.el.playScreen.hidden) {
          this.el.cameraRig.style.transform = `translate3d(${(-nx * 6).toFixed(2)}px, ${(-ny * 3.5).toFixed(2)}px, 0)`;
          this.el.portraitStage.style.transform = `translate3d(${(nx * 7).toFixed(2)}px, ${(ny * 1.8).toFixed(2)}px, 0)`;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    applySettings() {
      document.documentElement.style.setProperty("--text-scale", String(this.settings.textScale || 1));
      if (window.ASVALON_LIVE2D) {
        window.ASVALON_LIVE2D.setEnabled(this.settings.live2dOn !== false);
      }
      const A = window.ASVALON_AUDIO;
      if (!A) return;
      A.setBgmEnabled(this.settings.bgmOn);
      A.setBgmVolume(this.settings.bgmVol);
      A.setSfxVolume(this.settings.sfxVol);
      this.el.btnTitleBgm.textContent = `♪ 配乐 · ${this.settings.bgmOn ? "开" : "关"}`;
      this.el.btnBgmToggle.textContent = `♪${this.settings.bgmOn ? "开" : "关"}`;
    }

    bindEvents() {
      const E = this.el;
      E.chkFreeRoam.checked = this.meta.freeRoam;
      E.chkFreeRoam.addEventListener("change", () => {
        this.meta.freeRoam = E.chkFreeRoam.checked;
        this.saveJSON(META_KEY, this.meta);
      });

      E.btnNewGame.addEventListener("click", () => {
        window.ASVALON_AUDIO.sfx("bell");
        this.state = defaultGameState();
        this.reactionQueue = null;
        this.enterPlayScreen();
        this.loadChapter("ch-001", 0, 0, true);
      });

      E.btnContinue.addEventListener("click", () => {
        window.ASVALON_AUDIO.sfx("choice");
        const saves = this.getSaves();
        const latest = saves.autosave || saves.quicksave || Object.values(saves).find(Boolean);
        if (latest) this.restoreState(latest.state);
      });

      E.btnTitleChapters.addEventListener("click", () => this.openCodex("chapters"));
      E.btnTitleArchive.addEventListener("click", () => this.openCodex("archives"));
      E.btnTitleBonds.addEventListener("click", () => this.openCodex("bonds"));
      E.btnTitleCG.addEventListener("click", () => this.openCodex("cg"));
      E.btnTitleLoad.addEventListener("click", () => this.openSavesModal("load"));
      E.btnTitleSettings.addEventListener("click", () => this.openSettingsModal());

      const toggleBgm = () => {
        this.settings.bgmOn = !this.settings.bgmOn;
        this.saveJSON(SETTINGS_KEY, this.settings);
        this.applySettings();
        if (this.settings.bgmOn) {
          const ch = this.chapterMap.get(this.state.chapterId);
          const sc = ch && ch.scenes[this.state.sceneIdx];
          window.ASVALON_AUDIO.playTheme((sc && sc.bgm) || "pastoral");
        }
      };
      E.btnTitleBgm.addEventListener("click", toggleBgm);
      E.btnBgmToggle.addEventListener("click", toggleBgm);

      E.chapterCard.addEventListener("click", () => this.dismissChapterCard());

      const advanceHandler = (ev) => {
        if (ev && ev.target && ev.target.closest("button, .inline-term")) return;
        if (!E.choiceOverlay.hidden || !E.modalBackdrop.hidden) return;
        if (!E.chapterCard.hidden) { this.dismissChapterCard(); return; }
        if (this.uiHidden) { this.setUiHidden(false); return; }
        this.advance();
      };
      E.clickZone.addEventListener("click", (ev) => {
        if (window.ASVALON_LIVE2D && ev && typeof ev.clientX === "number") {
          window.ASVALON_LIVE2D.tapAtClientPoint(ev.clientX, ev.clientY);
        }
        advanceHandler(ev);
      });
      E.dialogueBox.addEventListener("click", advanceHandler);
      E.btnNext.addEventListener("click", (e) => { e.stopPropagation(); this.advance(); });

      // Clickable inline Codex terms inside dialogue!
      E.dialogueText.addEventListener("click", (e) => {
        const termEl = e.target && e.target.closest(".inline-term");
        if (!termEl) return;
        e.stopPropagation();
        const aid = termEl.dataset.archId;
        if (aid) {
          window.ASVALON_AUDIO.sfx("archive");
          this.openCodex("archives", aid);
        }
      });

      E.btnBack.addEventListener("click", () => this.rollback());
      E.btnBacklog.addEventListener("click", () => this.openBacklogModal());
      E.btnAuto.addEventListener("click", () => this.toggleAuto());
      E.btnSkip.addEventListener("click", () => this.toggleSkip());
      E.btnQSave.addEventListener("click", () => this.saveSlot("quicksave", "快速存档"));
      E.btnQLoad.addEventListener("click", () => {
        const s = this.getSaves().quicksave;
        if (!s) return this.toast("尚无快速存档（按 F5 可随时快存）");
        this.restoreState(s.state);
        this.toast("已读取快速存档");
      });
      E.btnSaves.addEventListener("click", () => this.openSavesModal("save"));
      E.btnPrevCh.addEventListener("click", () => this.jumpRelativeChapter(-1));
      E.btnNextCh.addEventListener("click", () => this.jumpRelativeChapter(1));
      E.btnSettings.addEventListener("click", () => this.openSettingsModal());

      E.btnOpenCodex.addEventListener("click", () => this.openCodex("chapters"));
      E.hudTruthChip.addEventListener("click", () => this.openCodex("archives"));
      E.hudBondChip.addEventListener("click", () => this.openCodex("bonds"));
      E.btnHideUi.addEventListener("click", () => this.setUiHidden(true));
      E.btnRestoreUi.addEventListener("click", () => this.setUiHidden(false));
      E.btnReturnTitle.addEventListener("click", () => this.returnToTitle());

      E.btnCgDismiss.addEventListener("click", () => { E.cgBanner.hidden = true; });
      E.btnCgDetail.addEventListener("click", () => {
        if (this.currentCGInView) this.openCGLightbox(this.currentCGInView);
      });
      E.btnLbClose.addEventListener("click", () => { E.cgLightbox.hidden = true; });
      E.cgLightbox.addEventListener("click", (e) => {
        if (e.target === E.cgLightbox) E.cgLightbox.hidden = true;
      });

      E.btnCloseModal.addEventListener("click", () => this.closeModal());
      E.modalBackdrop.addEventListener("click", (e) => {
        if (e.target === E.modalBackdrop) this.closeModal();
      });

      window.addEventListener("keydown", (e) => {
        if (!E.cgLightbox.hidden) {
          if (e.key === "Escape") E.cgLightbox.hidden = true;
          return;
        }
        if (!E.modalBackdrop.hidden) {
          if (e.key === "Escape") this.closeModal();
          return;
        }
        if (E.playScreen.hidden) return;
        if (!E.chapterCard.hidden) { this.dismissChapterCard(); return; }
        if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
          if (!E.choiceOverlay.hidden) return;
          e.preventDefault();
          if (this.uiHidden) this.setUiHidden(false);
          else this.advance();
        } else if (e.key === "ArrowLeft" || e.key === "Backspace") {
          e.preventDefault();
          this.rollback();
        } else if (e.key.toLowerCase() === "h") {
          this.setUiHidden(!this.uiHidden);
        } else if (e.key === "F5") {
          e.preventDefault();
          this.saveSlot("quicksave", "快速存档");
        } else if (e.key === "F9") {
          e.preventDefault();
          const s = this.getSaves().quicksave;
          if (s) { this.restoreState(s.state); this.toast("已读取快速存档"); }
        }
      });
    }

    refreshTitleScreen() {
      const saves = this.getSaves();
      const latest = saves.autosave || saves.quicksave;
      if (latest && latest.state) {
        this.el.btnContinue.hidden = false;
        const ch = this.chapterMap.get(latest.state.chapterId);
        this.el.continueMeta.textContent = ch ? ch.title.slice(0, 14) : latest.state.chapterId;
      } else {
        this.el.btnContinue.hidden = true;
      }
      const archCount = Object.keys(this.meta.unlockedArchives || {}).length;
      const endCount = (this.meta.clearedEndings || []).length;
      this.el.titleStatsBadge.textContent = `究明 ${archCount}/36 · 章节 ${(this.meta.seenChapters || []).length}/96 · 结局 ${endCount}/14`;
    }

    enterPlayScreen() {
      this.el.titleScreen.hidden = true;
      this.el.titleScreen.classList.remove("active");
      this.el.playScreen.hidden = false;
      this.el.playScreen.classList.add("active");
      this.titleParticles.stop();
      this.stageParticles.start();
    }

    returnToTitle() {
      this.stopTimers();
      this.dismissChapterCard();
      this.saveSlot("autosave", "自动进度", true);
      this.el.playScreen.hidden = true;
      this.el.playScreen.classList.remove("active");
      this.el.titleScreen.hidden = false;
      this.el.titleScreen.classList.add("active");
      this.stageParticles.stop();
      this.titleParticles.start();
      this.refreshTitleScreen();
    }

    stopTimers() {
      if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
      if (this.autoTimer) { clearTimeout(this.autoTimer); this.autoTimer = null; }
      if (this.skipTimer) { clearTimeout(this.skipTimer); this.skipTimer = null; }
      this.isTyping = false;
    }

    showChapterCard(ch) {
      if (this.skipMode) return;
      if (this.ccTimer) clearTimeout(this.ccTimer);
      const rem = this.remByChapter.get(ch.id);
      this.el.ccMode.textContent = rem
        ? `${rem.id} · 追想星轨断章 · ${rem.pov}`
        : `${MODE_LABELS[ch.mode] || "巡礼篇"} · ${ch.volume.toUpperCase()}`;
      this.el.ccTitle.textContent = ch.title;
      this.el.ccStamp.textContent = rem ? rem.apparent_stamp : `${ch.apparent_timeline || ""} · ${ch.location || ""}`;
      this.el.chapterCard.hidden = false;
      if (ch.mode === "remembrance") this.triggerGlitch();
      this.ccTimer = setTimeout(() => this.dismissChapterCard(), 1750);
    }

    dismissChapterCard() {
      if (this.ccTimer) { clearTimeout(this.ccTimer); this.ccTimer = null; }
      this.el.chapterCard.hidden = true;
    }

    triggerSceneTransition(callback) {
      if (this.skipMode || this.reducedMotion) {
        callback();
        return;
      }
      this.el.sceneVeil.classList.add("active");
      setTimeout(() => {
        callback();
        setTimeout(() => this.el.sceneVeil.classList.remove("active"), 180);
      }, 260);
    }

    triggerCombatFX() {
      if (this.reducedMotion) return;
      const rig = this.el.cameraRig;
      const slash = this.el.fxSlash;
      rig.classList.remove("shake-hit");
      slash.classList.remove("fire");
      void rig.offsetWidth;
      rig.classList.add("shake-hit");
      slash.classList.add("fire");
      window.ASVALON_AUDIO.sfx("slash");
      setTimeout(() => {
        rig.classList.remove("shake-hit");
        slash.classList.remove("fire");
      }, 480);
    }

    triggerGlitch() {
      if (this.reducedMotion) return;
      const g = this.el.fxGlitch;
      g.classList.remove("fire");
      void g.offsetWidth;
      g.classList.add("fire");
      window.ASVALON_AUDIO.sfx("glitch");
      setTimeout(() => g.classList.remove("fire"), 700);
    }

    setUiHidden(hidden) {
      this.uiHidden = hidden;
      this.el.playScreen.classList.toggle("ui-hidden", hidden);
      this.el.btnRestoreUi.hidden = !hidden;
    }

    toggleAuto() {
      this.autoMode = !this.autoMode;
      if (this.autoMode) this.skipMode = false;
      this.el.btnAuto.setAttribute("aria-pressed", String(this.autoMode));
      this.el.btnSkip.setAttribute("aria-pressed", String(this.skipMode));
      if (this.autoMode && !this.isTyping) this.scheduleAuto();
      else if (this.autoTimer) { clearTimeout(this.autoTimer); this.autoTimer = null; }
    }

    toggleSkip() {
      this.skipMode = !this.skipMode;
      if (this.skipMode) this.autoMode = false;
      this.el.btnSkip.setAttribute("aria-pressed", String(this.skipMode));
      this.el.btnAuto.setAttribute("aria-pressed", String(this.autoMode));
      if (this.skipMode) this.scheduleSkip();
      else if (this.skipTimer) { clearTimeout(this.skipTimer); this.skipTimer = null; }
    }

    currentBeatKey() {
      return `${this.state.chapterId}:${this.state.sceneIdx}:${this.state.beatIdx}`;
    }

    scheduleAuto() {
      if (!this.autoMode || !this.el.choiceOverlay.hidden || !this.el.modalBackdrop.hidden) return;
      if (this.autoTimer) clearTimeout(this.autoTimer);
      // Dynamic length-adaptive reading duration scaled by user slider
      const scale = (this.settings.autoDelay || 1400) / 1400;
      const baseMs = clamp(900, (this.fullCurrentText || "").length * 62 + 650, 5200);
      this.autoTimer = setTimeout(() => this.advance(), Math.round(baseMs * scale));
    }

    scheduleSkip() {
      if (!this.skipMode || !this.el.choiceOverlay.hidden || !this.el.modalBackdrop.hidden) return;
      if (!this.settings.skipUnread && !this.meta.seenBeats[this.currentBeatKey()]) {
        // True read-only skip pauses gently at unread lines!
        this.skipMode = false;
        this.el.btnSkip.setAttribute("aria-pressed", "false");
        this.toast("已抵达未读剧情，自动停止快进（可在设置中开启跳过未读）");
        return;
      }
      if (this.skipTimer) clearTimeout(this.skipTimer);
      this.skipTimer = setTimeout(() => {
        if (this.isTyping) this.finishTyping();
        this.advance();
      }, 85);
    }

    toast(msg, kind) {
      const div = document.createElement("div");
      div.className = "toast" + (kind ? ` ${kind}` : "");
      div.textContent = msg;
      this.el.toastStack.appendChild(div);
      setTimeout(() => {
        div.style.opacity = "0";
        div.style.transform = "translateX(-12px)";
        setTimeout(() => div.remove(), 350);
      }, 3200);
    }

    getEffectiveSceneBeats(ch, scIdx) {
      const sc = ch.scenes[scIdx];
      if (!sc) return [];
      if (scIdx !== 0 || !ch.branch_intros || !ch.branch_intros.length) return sc.beats;
      const prefix = [];
      for (const bi of ch.branch_intros) {
        const val = Boolean(this.state.flags[bi.require_flag]);
        if (val === Boolean(bi.expect)) {
          prefix.push(...bi.beats);
        }
      }
      return prefix.length ? prefix.concat(sc.beats) : sc.beats;
    }

    preloadUpcomingAssets(ch, scIdx) {
      if (!window.ASVALON_PORTRAITS || !window.ASVALON_PORTRAITS.preload) return;
      const urls = [];
      const nextSc = ch.scenes[scIdx + 1];
      if (nextSc) {
        urls.push(`assets/bg/${nextSc.bg}.jpg`);
        if (nextSc.cg) {
          const cgU = window.ASVALON_PORTRAITS.getCGUrl(nextSc.cg);
          if (cgU) urls.push(cgU);
        }
      }
      if (ch.next && this.chapterMap.has(ch.next)) {
        const nch = this.chapterMap.get(ch.next);
        if (nch && nch.scenes[0]) urls.push(`assets/bg/${nch.scenes[0].bg}.jpg`);
      }
      window.ASVALON_PORTRAITS.preload(urls);
    }

    loadChapter(chapterId, sceneIdx = 0, beatIdx = 0, showCard = true) {
      const ch = this.chapterMap.get(chapterId);
      if (!ch) { this.toast(`未找到章节：${chapterId}`); return; }
      this.stopTimers();
      this.reactionQueue = null;
      this.el.choiceOverlay.hidden = true;
      this.el.cgBanner.hidden = true;
      this.state.chapterId = chapterId;
      this.state.sceneIdx = clamp(sceneIdx, 0, Math.max(0, ch.scenes.length - 1));
      const beats = this.getEffectiveSceneBeats(ch, this.state.sceneIdx);
      this.state.beatIdx = clamp(beatIdx, 0, Math.max(0, beats.length - 1));
      this.clearPortraits();

      if (!this.meta.seenChapters.includes(chapterId)) {
        this.meta.seenChapters.push(chapterId);
      }
      this.processChapterProgression(ch);
      this.preloadUpcomingAssets(ch, this.state.sceneIdx);
      this.saveJSON(META_KEY, this.meta);
      this.saveSlot("autosave", "自动进度", true);
      this.renderCurrentBeat();
      if (showCard && sceneIdx === 0 && beatIdx === 0) {
        this.showChapterCard(ch);
      }
    }

    processChapterProgression(ch) {
      // 1. Per-run archives (isolated from global meta so New Game cleanly earns truth_sync!)
      this.state.runArchives ||= {};
      let gainedTruth = 0;
      for (const a of this.data.archives) {
        const runCur = this.state.runArchives[a.id] || 0;
        const metaCur = this.meta.unlockedArchives[a.id] || 0;
        if (a.unlock_ch === ch.id && runCur < 1) {
          this.state.runArchives[a.id] = 1;
          if (metaCur < 1) this.meta.unlockedArchives[a.id] = 1;
          gainedTruth++;
          this.toast(`究明密卷初解：${a.id}《${a.name}》`, "truth");
        }
        if (a.overwrite_ch === ch.id && runCur < 2) {
          this.state.runArchives[a.id] = 2;
          if (metaCur < 2) this.meta.unlockedArchives[a.id] = 2;
          if (runCur === 0) gainedTruth++;
          this.triggerGlitch();
          this.toast(`【真相覆写】${a.id}《${a.name}》底层记录已揭封！`, "truth");
        }
      }
      if (gainedTruth > 0) this.state.truth_sync = clamp(this.state.truth_sync + gainedTruth, 0, 36);

      // 2. Campfire & Seven-Realms milestone rewards (claimed once per run so freeRoam=false is 100% reachable!)
      this.state.claimedRewards ||= {};
      if (ch.rewards && Object.keys(ch.rewards).length && !this.state.claimedRewards[ch.id]) {
        this.state.claimedRewards[ch.id] = true;
        for (const [k, v] of Object.entries(ch.rewards)) {
          if (k.startsWith("affection_")) {
            const hid = k.replace("affection_", "");
            this.state.affection[hid] = clamp((this.state.affection[hid] || 0) + v, 0, 100);
          } else if (k === "alliance_bond") {
            this.state.alliance_bond = clamp(this.state.alliance_bond + v, 0, 100);
          }
        }
      }

      if (ch.id === "ch-050") this.state.flags.flag_ark07_decoded = true;
      if (ch.volume === "routes" && !this.meta.clearedEndings.includes(ch.id)) {
        this.meta.clearedEndings.push(ch.id);
      }
    }

    setBackground(bgKey) {
      if (this.currentBg === bgKey) return;
      this.currentBg = bgKey;
      const url = `url('assets/bg/${bgKey}.jpg')`;
      const incoming = this.activeBgSlot === "a" ? this.el.bgB : this.el.bgA;
      const outgoing = this.activeBgSlot === "a" ? this.el.bgA : this.el.bgB;
      incoming.style.backgroundImage = url;
      incoming.classList.add("active");
      outgoing.classList.remove("active");
      this.activeBgSlot = this.activeBgSlot === "a" ? "b" : "a";
    }

    clearPortraits() {
      this.state.stageLeft = null;
      this.state.stageCenter = null;
      this.state.stageRight = null;
      this.activeSpeakingSlot = null;
      for (const slot of [this.el.slotLeft, this.el.slotCenter, this.el.slotRight]) {
        if (window.ASVALON_LIVE2D) window.ASVALON_LIVE2D.unmountSlot(slot);
        slot.classList.remove("visible", "speaking", "dimmed", "act-smile", "act-blush", "act-combat", "act-sorrow");
        slot.innerHTML = "";
      }
    }

    updatePortraits(speakerId, expr, isDialogue, fx, isRollback = false) {
      const hasPainted = speakerId && window.ASVALON_PORTRAITS.hasPainted(speakerId);

      this.el.cameraRig.classList.toggle("mood-sorrow", expr === "sorrow");
      this.el.cameraRig.classList.toggle("mood-combat", expr === "combat");
      this.el.fxBlush.classList.toggle("active", expr === "blush" && isDialogue);

      // Fire combat slash ONLY on explicit fx:"slash" beat (and never replay during rollback)
      if (fx === "slash" && !isRollback) {
        this.triggerCombatFX();
      }
      if (expr === "secret_truth" && isDialogue && !isRollback) {
        this.triggerGlitch();
      }

      if (!hasPainted) {
        this.activeSpeakingSlot = null;
        if (window.ASVALON_LIVE2D) window.ASVALON_LIVE2D.setSpeakingSlot(null, false);
        for (const s of [this.el.slotLeft, this.el.slotCenter, this.el.slotRight]) {
          if (s.classList.contains("visible")) {
            s.classList.remove("speaking");
            s.classList.add("dimmed");
          }
        }
        return;
      }

      // Smart 3-slot staging: single speaker uses slotCenter; 2nd speaker transitions smoothly to Left + Right!
      let activeSlotEl = null;
      let otherSlotEl = null;

      if (this.state.stageCenter === speakerId) {
        activeSlotEl = this.el.slotCenter;
      } else if (this.state.stageLeft === speakerId) {
        activeSlotEl = this.el.slotLeft;
        otherSlotEl = this.el.slotRight;
      } else if (this.state.stageRight === speakerId) {
        activeSlotEl = this.el.slotRight;
        otherSlotEl = this.el.slotLeft;
      } else if (!this.state.stageCenter && !this.state.stageLeft && !this.state.stageRight) {
        // First character in scene -> Center Stage!
        this.state.stageCenter = speakerId;
        activeSlotEl = this.el.slotCenter;
      } else if (this.state.stageCenter) {
        // Promote solo center actor to Left, place incoming 2nd speaker on Right!
        const prevCenter = this.state.stageCenter;
        this.state.stageCenter = null;
        if (window.ASVALON_LIVE2D) window.ASVALON_LIVE2D.unmountSlot(this.el.slotCenter);
        this.el.slotCenter.classList.remove("visible", "speaking", "dimmed");
        this.el.slotCenter.innerHTML = "";

        this.state.stageLeft = prevCenter;
        window.ASVALON_PORTRAITS.renderStageSprite(this.el.slotLeft, prevCenter, "neutral", false);
        this.el.slotLeft.classList.add("visible", "dimmed");
        this.el.slotLeft.classList.remove("speaking");

        this.state.stageRight = speakerId;
        activeSlotEl = this.el.slotRight;
        otherSlotEl = this.el.slotLeft;
      } else if (!this.state.stageLeft) {
        this.state.stageLeft = speakerId;
        activeSlotEl = this.el.slotLeft;
        otherSlotEl = this.el.slotRight;
      } else if (!this.state.stageRight) {
        this.state.stageRight = speakerId;
        activeSlotEl = this.el.slotRight;
        otherSlotEl = this.el.slotLeft;
      } else if (this.el.slotLeft.classList.contains("dimmed")) {
        this.state.stageLeft = speakerId;
        activeSlotEl = this.el.slotLeft;
        otherSlotEl = this.el.slotRight;
      } else {
        this.state.stageRight = speakerId;
        activeSlotEl = this.el.slotRight;
        otherSlotEl = this.el.slotLeft;
      }

      this.activeSpeakingSlot = isDialogue ? activeSlotEl : null;
      window.ASVALON_PORTRAITS.renderStageSprite(activeSlotEl, speakerId, expr, isDialogue);
      activeSlotEl.classList.add("visible");
      activeSlotEl.classList.toggle("speaking", isDialogue);
      activeSlotEl.classList.toggle("dimmed", !isDialogue);

      activeSlotEl.classList.remove("act-smile", "act-blush", "act-combat", "act-sorrow");
      if (isDialogue && !isRollback && ["smile", "blush", "combat", "sorrow"].includes(expr)) {
        void activeSlotEl.offsetWidth;
        activeSlotEl.classList.add(`act-${expr}`);
      }

      if (otherSlotEl && otherSlotEl.classList.contains("visible")) {
        otherSlotEl.classList.remove("speaking", "act-smile", "act-blush", "act-combat", "act-sorrow");
        otherSlotEl.classList.add("dimmed");
      }
    }

    setCGStageVisible(paintedUrl) {
      const layer = this.el.cgStageLayer;
      if (paintedUrl) {
        this.el.cgStageImg.style.backgroundImage = `url('${paintedUrl}')`;
        layer.hidden = false;
        void layer.offsetWidth;
        layer.classList.add("active");
      } else {
        layer.classList.remove("active");
        setTimeout(() => {
          if (!layer.classList.contains("active")) layer.hidden = true;
        }, 520);
      }
    }

    renderBeatObject(beat, ch, sc, isRollback = false) {
      const isDialogue = beat.t === "d";
      if (isDialogue) {
        const c = this.data.characters[beat.s] || { name: beat.sn || beat.s, color: "#dfb974", title: "" };
        const dispName = beat.sn || c.name;
        this.el.speakerSwatch.style.background = c.color || "#dfb974";
        this.el.speakerName.textContent = dispName;
        this.el.speakerName.style.color = c.color || "#fcf4e4";
        this.el.speakerRole.textContent = beat.sn ? "同行人物" : (c.title || "");
        this.el.speakerExpr.textContent = EXPR_LABELS[beat.e] || "对白";
        this.el.speakerExpr.hidden = false;

        // Show face medallion ONLY for off-stage / non-painted speakers (eliminates redundant double-head!)
        const hasStageSprite = window.ASVALON_PORTRAITS.hasPainted(beat.s);
        if (!hasStageSprite) {
          this.el.faceMedallion.innerHTML = window.ASVALON_PORTRAITS.renderFaceMedallionHTML(beat.s, dispName, c.color);
          this.el.faceMedallion.style.borderColor = c.color || "var(--gold)";
          this.el.faceMedallion.hidden = false;
        } else {
          this.el.faceMedallion.hidden = true;
        }
        this.el.dialogueText.classList.remove("narration");
        this.updatePortraits(beat.s, beat.e || "neutral", true, beat.fx, isRollback);
      } else {
        this.el.speakerSwatch.style.background = "var(--gold)";
        this.el.speakerName.textContent = ch.mode === "remembrance" ? `追想视角 · ${ch.pov_name}` : "旁白";
        this.el.speakerName.style.color = "var(--gold)";
        this.el.speakerRole.textContent = "";
        this.el.speakerExpr.hidden = true;
        this.el.faceMedallion.hidden = true;
        this.el.dialogueText.classList.add("narration");
        this.updatePortraits(null, "neutral", false, beat.fx, isRollback);
      }

      const spkLabel = isDialogue ? this.el.speakerName.textContent : "旁白";
      const lastLog = this.state.backlog[this.state.backlog.length - 1];
      if (!lastLog || lastLog.text !== beat.x) {
        this.state.backlog.push({
          speaker: spkLabel,
          color: this.el.speakerName.style.color,
          text: beat.x,
          chapter: ch.title,
        });
        if (this.state.backlog.length > 180) this.state.backlog.shift();
      }

      this.startTyping(beat.x);
    }

    renderCurrentBeat(isRollback = false) {
      const ch = this.chapterMap.get(this.state.chapterId);
      if (!ch) return;
      const sc = ch.scenes[this.state.sceneIdx];
      if (!sc) return;

      // If playing post-choice reaction beats, render those first
      if (this.reactionQueue) {
        const rb = this.reactionQueue.beats[this.reactionQueue.idx];
        if (rb) {
          this.renderBeatObject(rb, ch, sc, false);
          return;
        }
      }

      const beats = this.getEffectiveSceneBeats(ch, this.state.sceneIdx);
      const beat = beats[this.state.beatIdx];
      if (!beat) return;

      const beatKey = this.currentBeatKey();
      const wasSeen = Boolean(this.meta.seenBeats[beatKey]);
      this.el.dialogueText.classList.toggle("is-seen", wasSeen);
      if (!wasSeen) {
        this.meta.seenBeats[beatKey] = 1;
      }

      this.el.playScreen.classList.toggle("mode-remembrance", ch.mode === "remembrance");
      this.el.hudMode.textContent = MODE_LABELS[ch.mode] || "巡礼篇";
      this.el.hudMode.className = `mode-seal ${ch.mode}`;
      this.el.hudTitle.textContent = ch.title;
      this.el.hudSceneProg.textContent = `幕 ${sc.idx}/${ch.scenes.length} · ${this.state.beatIdx + 1}/${beats.length}`;

      const rem = this.remByChapter.get(ch.id);
      this.el.hudTimelineLoc.textContent = rem
        ? `${rem.id} · ${rem.pov} · ${rem.apparent_stamp}`
        : `${ch.apparent_timeline || ""} · ${ch.location || ""}`;

      this.el.hudTruthVal.textContent = String(this.state.truth_sync);
      this.el.hudBondVal.textContent = String(this.state.alliance_bond);

      this.setBackground(sc.bg);
      this.stageParticles.setWeather(sc.weather);
      if (this.settings.bgmOn) window.ASVALON_AUDIO.playTheme(sc.bgm);

      // Dynamic CG beat-window display (replaces rigid beatIdx < 4!)
      const paintedCgUrl = sc.cg ? window.ASVALON_PORTRAITS.getCGUrl(sc.cg) : null;
      const cgStart = sc.cg_range ? sc.cg_range[0] : 0;
      const cgEnd = sc.cg_range ? sc.cg_range[1] : 4;
      const inCgWindow = Boolean(sc.cg && this.state.beatIdx >= cgStart && this.state.beatIdx <= cgEnd);
      this.setCGStageVisible(paintedCgUrl && inCgWindow ? paintedCgUrl : null);

      if (sc.cg && this.state.beatIdx === cgStart && !isRollback) {
        const cgObj = this.cgMap.get(sc.cg);
        if (cgObj) {
          this.currentCGInView = cgObj.id;
          if (!this.meta.seenCGs.includes(cgObj.id)) {
            this.meta.seenCGs.push(cgObj.id);
            this.saveJSON(META_KEY, this.meta);
          }
          this.el.cgBannerId.textContent = cgObj.id;
          this.el.cgBannerTitle.textContent = cgObj.title;
          this.el.cgBannerQuote.textContent = cgObj.quote || "";
          this.el.cgBanner.hidden = false;
          if (this.cgBannerTimer) clearTimeout(this.cgBannerTimer);
          this.cgBannerTimer = setTimeout(() => { this.el.cgBanner.hidden = true; }, 4200);
          window.ASVALON_AUDIO.sfx("cg");
        }
      }

      const totalBeatsInCh = ch.scenes.reduce((acc, s, i) => acc + this.getEffectiveSceneBeats(ch, i).length, 0);
      const passed = ch.scenes.slice(0, this.state.sceneIdx).reduce((acc, s, i) => acc + this.getEffectiveSceneBeats(ch, i).length, 0) + this.state.beatIdx + 1;
      const pct = Math.round((passed / Math.max(1, totalBeatsInCh)) * 100);
      const stars = Math.max(1, Math.min(7, Math.ceil((pct / 100) * 7)));
      this.el.progConstellation.textContent = `${"✦".repeat(stars)}${"✧".repeat(7 - stars)}  ${pct}%`;

      this.renderBeatObject(beat, ch, sc, isRollback);
    }

    decorateInlineTerms(text) {
      let html = escapeHtml(text);
      let linked = 0;
      for (const item of this.archiveTerms) {
        if (linked >= 2) break;
        const safeTerm = escapeHtml(item.term);
        const idx = html.indexOf(safeTerm);
        if (idx !== -1) {
          // Avoid replacing inside an already-inserted HTML tag
          const before = html.slice(0, idx);
          if ((before.match(/</g) || []).length === (before.match(/>/g) || []).length) {
            html = `${before}<span class="inline-term" data-arch-id="${item.id}" title="点击查阅究明密卷 ${item.id}">${safeTerm}</span>${html.slice(idx + safeTerm.length)}`;
            linked++;
          }
        }
      }
      return html;
    }

    startTyping(text) {
      if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
      this.fullCurrentText = text;
      // Fix: reset the ACTUAL scroll container (.dialogue-body-wrap)!
      if (this.el.dialogueBodyWrap) this.el.dialogueBodyWrap.scrollTop = 0;

      const speed = this.skipMode ? 0 : this.settings.textSpeed;
      if (speed <= 0) {
        this.el.dialogueText.innerHTML = this.decorateInlineTerms(text);
        this.isTyping = false;
        if (window.ASVALON_LIVE2D) window.ASVALON_LIVE2D.setSpeakingSlot(null, false);
        if (this.skipMode) this.scheduleSkip();
        else if (this.autoMode) this.scheduleAuto();
        return;
      }
      this.isTyping = true;
      if (window.ASVALON_LIVE2D) window.ASVALON_LIVE2D.setSpeakingSlot(this.activeSpeakingSlot, true);
      this.el.dialogueText.textContent = "";
      let i = 0;
      const step = text.length > 90 ? 2 : 1;
      this.typeTimer = setInterval(() => {
        i += step;
        this.el.dialogueText.textContent = text.slice(0, i);
        if (window.ASVALON_LIVE2D && this.activeSpeakingSlot) {
          const chNow = text[Math.min(i - 1, text.length - 1)] || " ";
          window.ASVALON_LIVE2D.pulseTypingChar(this.activeSpeakingSlot, chNow);
        }
        if (this.settings.typeSfx && i % 3 === 0) window.ASVALON_AUDIO.sfx("type");
        if (this.el.dialogueBodyWrap) {
          this.el.dialogueBodyWrap.scrollTop = this.el.dialogueBodyWrap.scrollHeight;
        }
        if (i >= text.length) this.finishTyping();
      }, speed);
    }

    finishTyping() {
      if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
      this.el.dialogueText.innerHTML = this.decorateInlineTerms(this.fullCurrentText);
      this.isTyping = false;
      if (window.ASVALON_LIVE2D) window.ASVALON_LIVE2D.setSpeakingSlot(null, false);
      if (this.skipMode) this.scheduleSkip();
      else if (this.autoMode) this.scheduleAuto();
    }

    advance() {
      if (this.isTyping) { this.finishTyping(); return; }
      window.ASVALON_AUDIO.sfx("click");

      // Step through post-choice reaction queue first!
      if (this.reactionQueue) {
        this.reactionQueue.idx++;
        if (this.reactionQueue.idx < this.reactionQueue.beats.length) {
          this.renderCurrentBeat(false);
          return;
        }
        const nextCh = this.reactionQueue.nextChapter;
        this.reactionQueue = null;
        this.loadChapter(nextCh, 0, 0, true);
        return;
      }

      const ch = this.chapterMap.get(this.state.chapterId);
      if (!ch) return;
      const beats = this.getEffectiveSceneBeats(ch, this.state.sceneIdx);

      this.state.history.push({
        chapterId: this.state.chapterId,
        sceneIdx: this.state.sceneIdx,
        beatIdx: this.state.beatIdx,
      });
      if (this.state.history.length > 60) this.state.history.shift();

      if (this.state.beatIdx + 1 < beats.length) {
        this.state.beatIdx++;
        this.renderCurrentBeat(false);
        return;
      }
      if (this.state.sceneIdx + 1 < ch.scenes.length) {
        this.triggerSceneTransition(() => {
          this.state.sceneIdx++;
          this.state.beatIdx = 0;
          this.clearPortraits();
          this.preloadUpcomingAssets(ch, this.state.sceneIdx);
          this.renderCurrentBeat(false);
        });
        return;
      }

      if (ch.choice) {
        this.autoMode = false;
        this.skipMode = false;
        this.el.btnAuto.setAttribute("aria-pressed", "false");
        this.el.btnSkip.setAttribute("aria-pressed", "false");
        this.showChoice(ch.choice);
        return;
      }

      if (ch.next === "ENDING_DISPATCH") {
        const targetEnd = this.state.ending_branch || "te-01";
        this.toast(`进入终局尾声：${targetEnd === "te-01" ? "True End" : "Normal End"}`, "truth");
        this.loadChapter(targetEnd, 0, 0, true);
        return;
      }
      if (ch.next === "ROUTE_DISPATCH") {
        if (this.state.route_lock_heroine) {
          this.toast("True End 通关！正在无缝接入专属女主个人线……", "bond");
          this.loadChapter(`route-${this.state.route_lock_heroine}-01`, 0, 0, true);
          return;
        }
        this.toast("恭喜通关正史 True End！可在星穹档案台直达 8 位女主个人线与跨纪元外传！", "truth");
        this.openCodex("bonds");
        return;
      }

      if (ch.next && this.chapterMap.has(ch.next)) {
        this.loadChapter(ch.next, 0, 0, true);
        return;
      }

      this.autoMode = false;
      this.skipMode = false;
      window.ASVALON_AUDIO.sfx("bell");
      this.toast(`《${ch.title}》完结！已收录至星穹档案台，可继续探索其他路线与结局。`, "truth");
      this.openCodex("chapters");
    }

    rollback() {
      if (this.reactionQueue) {
        this.toast("抉择已落定，无法回退跨越命运分歧");
        return;
      }
      const prev = this.state.history.pop();
      if (!prev) { this.toast("已退回当前分歧点或记录起点"); return; }
      this.stopTimers();
      this.state.chapterId = prev.chapterId;
      this.state.sceneIdx = prev.sceneIdx;
      this.state.beatIdx = prev.beatIdx;
      this.renderCurrentBeat(true);
    }

    jumpRelativeChapter(delta) {
      const idx = this.data.chapters.findIndex((c) => c.id === this.state.chapterId);
      if (idx === -1) return;
      const target = this.data.chapters[idx + delta];
      if (!target) return this.toast(delta < 0 ? "已是全书第一章" : "已是全书最后一节");
      this.loadChapter(target.id, 0, 0, true);
    }

    /* ==================== INTERACTIVE CHOICE ENGINE ==================== */
    checkRequirement(req) {
      if (!req) return true;
      if (this.meta.freeRoam) return true;
      const evalCond = (cond) => {
        if (cond.truth_sync_gte != null) return this.state.truth_sync >= cond.truth_sync_gte;
        if (cond.alliance_bond_gte != null) return this.state.alliance_bond >= cond.alliance_bond_gte;
        if (cond.flag) return Boolean(this.state.flags[cond.flag]);
        if (cond.affection_gte) {
          const [hid, minV] = cond.affection_gte;
          return (this.state.affection[hid] || 0) >= minV;
        }
        return true;
      };
      if (req.all) return req.all.every(evalCond);
      if (req.any) return req.any.some(evalCond);
      return true;
    }

    showChoice(choice) {
      window.ASVALON_AUDIO.sfx("bell");
      this.el.choiceIdLabel.textContent = `${choice.id} · 宿命分歧`;
      this.el.choicePrompt.textContent = choice.prompt;
      this.el.choiceOptions.innerHTML = "";

      for (const opt of choice.options) {
        const unlocked = this.checkRequirement(opt.require);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "choice-btn";
        btn.disabled = !unlocked;
        const showHint = this.settings.showChoiceHints || !unlocked;
        btn.innerHTML = `
          <span class="choice-btn-label">${escapeHtml(opt.key.toUpperCase())}. ${escapeHtml(opt.label)}</span>
          ${showHint ? `<span class="choice-btn-hint">${unlocked ? escapeHtml(opt.hint) : "【条件未满足】" + escapeHtml(opt.hint)}</span>` : ""}
        `;
        btn.addEventListener("click", () => {
          if (!unlocked) {
            window.ASVALON_AUDIO.sfx("lock");
            return;
          }
          window.ASVALON_AUDIO.sfx("choice");
          this.applyEffects(opt.effects || {});
          // Clear rollback history across choice boundary so players cannot farm infinite affection!
          this.state.history = [];
          this.el.choiceOverlay.hidden = true;
          if (opt.reaction && opt.reaction.length) {
            this.reactionQueue = { beats: opt.reaction, idx: 0, nextChapter: opt.next };
            this.renderCurrentBeat(false);
          } else {
            this.loadChapter(opt.next, 0, 0, true);
          }
        });
        this.el.choiceOptions.appendChild(btn);
      }

      // Subtle toggle button to reveal/hide guide hints right inside choice panel
      const hintBtn = document.createElement("button");
      hintBtn.type = "button";
      hintBtn.className = "whisper-link";
      hintBtn.style.marginTop = "8px";
      hintBtn.style.alignSelf = "flex-end";
      hintBtn.textContent = this.settings.showChoiceHints ? "隐藏攻略提示" : "显示攻略提示";
      hintBtn.addEventListener("click", () => {
        this.settings.showChoiceHints = !this.settings.showChoiceHints;
        this.saveJSON(SETTINGS_KEY, this.settings);
        this.showChoice(choice);
      });
      this.el.choiceOptions.appendChild(hintBtn);
      this.el.choiceOverlay.hidden = false;
    }

    applyEffects(effects) {
      for (const [k, v] of Object.entries(effects)) {
        if (k.startsWith("affection_")) {
          const hid = k.replace("affection_", "");
          this.state.affection[hid] = clamp((this.state.affection[hid] || 0) + v, 0, 100);
          const cname = (this.data.characters[hid] && this.data.characters[hid].name) || hid;
          if (v > 0) window.ASVALON_AUDIO.sfx("bond");
          this.toast(`${cname} 羁绊 ${v >= 0 ? "+" : ""}${v}`, "bond");
        } else if (k === "truth_sync") {
          this.state.truth_sync = clamp(this.state.truth_sync + v, 0, 36);
          this.toast(`究明同步度 +${v}（当前 ${this.state.truth_sync}/36）`, "truth");
        } else if (k === "alliance_bond") {
          this.state.alliance_bond = clamp(this.state.alliance_bond + v, 0, 100);
          this.toast(`七邦同盟凝聚度 +${v}（当前 ${this.state.alliance_bond}）`);
        } else if (k === "route_lock_heroine") {
          this.state.route_lock_heroine = v;
          if (v) {
            const cname = (this.data.characters[v] && this.data.characters[v].name) || v;
            window.ASVALON_AUDIO.sfx("bond");
            this.toast(`已立下前夜誓约：锁定【${cname}】专属个人线`, "bond");
          }
        } else if (k === "ending_branch") {
          this.state.ending_branch = v;
        } else {
          this.state.flags[k] = v;
        }
      }
    }

    /* ==================== SAVE / LOAD + JSON BACKUP ==================== */
    getSaves() { return this.loadJSON(STORAGE_KEY, {}); }

    saveSlot(slotKey, label, silent = false) {
      const saves = this.getSaves();
      const ch = this.chapterMap.get(this.state.chapterId);
      saves[slotKey] = {
        label,
        savedAt: new Date().toLocaleString("zh-CN"),
        chapterTitle: ch ? ch.title : this.state.chapterId,
        truth_sync: this.state.truth_sync,
        alliance_bond: this.state.alliance_bond,
        state: JSON.parse(JSON.stringify(this.state)),
      };
      this.saveJSON(STORAGE_KEY, saves);
      if (!silent) {
        window.ASVALON_AUDIO.sfx("save");
        this.toast(`已保存至【${label}】`);
      }
    }

    restoreState(savedState) {
      this.state = Object.assign(defaultGameState(), JSON.parse(JSON.stringify(savedState)));
      this.reactionQueue = null;
      this.enterPlayScreen();
      this.closeModal();
      this.dismissChapterCard();
      this.el.choiceOverlay.hidden = true;
      this.clearPortraits();
      this.renderCurrentBeat(true);
    }

    exportBackupJSON() {
      const payload = {
        version: "2.0",
        exportedAt: new Date().toISOString(),
        saves: this.getSaves(),
        meta: this.meta,
        settings: this.settings,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "asvalon_save_backup.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.toast("已导出存档与星穹档案备份 JSON");
    }

    importBackupJSON(file) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = JSON.parse(String(reader.result || "{}"));
          if (obj.saves) this.saveJSON(STORAGE_KEY, obj.saves);
          if (obj.meta) { this.meta = Object.assign(defaultMeta(), obj.meta); this.saveJSON(META_KEY, this.meta); }
          if (obj.settings) { this.settings = Object.assign(defaultSettings(), obj.settings); this.saveJSON(SETTINGS_KEY, this.settings); this.applySettings(); }
          this.refreshTitleScreen();
          this.toast("已成功导入存档备份！");
          this.openSavesModal("save");
        } catch (_) {
          this.toast("导入失败：无效的 JSON 存档文件");
        }
      };
      reader.readAsText(file, "utf-8");
    }

    /* ==================== STAR CODEX & MODALS ==================== */
    openModal(title, tabs, activeTabId, renderFn) {
      this.el.modalTitle.textContent = title;
      this.el.modalTabs.innerHTML = "";
      if (tabs && tabs.length) {
        for (const t of tabs) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tab-btn" + (t.id === activeTabId ? " active" : "");
          btn.textContent = t.label;
          btn.addEventListener("click", () => {
            window.ASVALON_AUDIO.sfx("click");
            this.openCodex(t.id);
          });
          this.el.modalTabs.appendChild(btn);
        }
      }
      this.el.modalBody.innerHTML = "";
      renderFn(this.el.modalBody);
      this.el.modalBackdrop.hidden = false;
    }

    closeModal() { this.el.modalBackdrop.hidden = true; }

    openCodex(tabId = "chapters", focusId = null) {
      const tabs = [
        { id: "chapters", label: "章节编年 · 96节" },
        { id: "remembrance", label: "追想星轨 · 15断章" },
        { id: "archives", label: "究明密卷 · 36档案" },
        { id: "bonds", label: "羁绊星盘 · 8女主" },
        { id: "cg", label: "记忆画廊 · 48分镜" },
      ];
      this.openModal("星穹档案台", tabs, tabId, (body) => {
        if (tabId === "chapters") this.renderChaptersTab(body);
        else if (tabId === "remembrance") this.renderRemembranceTab(body);
        else if (tabId === "archives") this.renderArchivesTab(body, focusId);
        else if (tabId === "bonds") this.renderBondsTab(body);
        else if (tabId === "cg") this.renderCGTab(body, focusId);
      });
    }

    renderChaptersTab(body) {
      const byVol = {};
      for (const ch of this.data.chapters) (byVol[ch.volume] ||= []).push(ch);
      for (const volKey of ["vol-01", "vol-02", "vol-03", "vol-04", "vol-05", "routes"]) {
        const list = byVol[volKey] || [];
        const sec = document.createElement("div");
        sec.className = "vol-section";
        sec.innerHTML = `<h3>${VOLUME_NAMES[volKey] || volKey}</h3>`;
        const grid = document.createElement("div");
        grid.className = "chapter-grid";
        for (const ch of list) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "chapter-card"
            + (ch.mode === "remembrance" ? " remembrance" : "")
            + (ch.id === this.state.chapterId ? " current" : "");
          const seen = this.meta.seenChapters.includes(ch.id);
          btn.innerHTML = `
            <div class="ch-card-top">
              <span>${escapeHtml(ch.id.toUpperCase())} · ${MODE_LABELS[ch.mode] || ch.mode}</span>
              <span>${seen ? "已阅" : (ch.cg || "")}</span>
            </div>
            <div class="ch-card-title">${escapeHtml(ch.title)}</div>
            <div class="ch-card-meta">视角：${escapeHtml(ch.pov_name)} ${ch.choice ? " · ✦含抉择" : ""}</div>
          `;
          btn.addEventListener("click", () => {
            window.ASVALON_AUDIO.sfx("choice");
            this.enterPlayScreen();
            this.closeModal();
            this.loadChapter(ch.id, 0, 0, true);
          });
          grid.appendChild(btn);
        }
        sec.appendChild(grid);
        body.appendChild(sec);
      }
    }

    /* Interactive Dual-Axis SVG Remembrance Topology Graph (renders r.anchor & r.links!) */
    renderRemembranceTab(body) {
      const showTruth = this.meta.freeRoam || this.state.truth_sync >= 20;
      const info = document.createElement("p");
      info.className = "archive-body";
      info.style.marginBottom = "14px";
      info.textContent = "跨纪元双轴追想星轨：横轴映射真实历史纪元（旧纪元/1102/1385 灰烬之冬/1402 正史），纵轴按视角人物分轨，连线标示伏笔关联。点击星轨节点或下方断章可直达该节。";
      body.appendChild(info);

      // Build SVG Swimlane Topology
      const rems = this.data.remembrances;
      const svgW = 920;
      const rowH = 38;
      const povList = [...new Set(rems.map((r) => r.pov))];
      const svgH = 60 + povList.length * rowH;

      const eraX = (stamp) => {
        const s = String(stamp || "");
        if (s.includes("1102") || s.includes("300") || s.includes("三百")) return 210;
        if (s.includes("1385") || s.includes("灰烬")) return 470;
        if (s.includes("139") || s.includes("八年")) return 640;
        return 790;
      };

      const nodePos = new Map();
      const laneCounts = {};
      rems.forEach((r) => {
        const lane = povList.indexOf(r.pov);
        const baseX = eraX(r.true_stamp);
        const key = `${lane}_${baseX}`;
        laneCounts[key] = (laneCounts[key] || 0) + 1;
        const x = baseX + (laneCounts[key] - 1) * 58;
        const y = 48 + lane * rowH;
        nodePos.set(r.id, { x, y, r });
      });

      let edgesSvg = "";
      rems.forEach((r) => {
        const from = nodePos.get(r.id);
        const matches = String(r.links || "").match(/REM-\d+/g) || [];
        matches.forEach((tid) => {
          const to = nodePos.get(tid);
          if (from && to && tid !== r.id) {
            edgesSvg += `<path d="M${from.x},${from.y} Q${(from.x + to.x) / 2},${Math.min(from.y, to.y) - 18} ${to.x},${to.y}" fill="none" stroke="rgba(118,206,242,0.34)" stroke-width="1.3" stroke-dasharray="4 3"/>`;
          }
        });
      });

      let lanesSvg = `
        <text x="210" y="20" fill="#dfb974" font-size="11" text-anchor="middle">圣历 1102 · 赤铜断碑</text>
        <text x="470" y="20" fill="#76cef2" font-size="11" text-anchor="middle">圣历 1385 · 灰烬之冬</text>
        <text x="640" y="20" fill="#cbbda6" font-size="11" text-anchor="middle">潜伏期 · 1394~1401</text>
        <text x="790" y="20" fill="#f5da9d" font-size="11" text-anchor="middle">圣历 1402 · 正史交汇</text>
      `;
      povList.forEach((p, idx) => {
        const y = 48 + idx * rowH;
        lanesSvg += `<line x1="110" y1="${y}" x2="${svgW - 20}" y2="${y}" stroke="rgba(223,185,116,0.12)" stroke-width="1"/>`;
        lanesSvg += `<text x="12" y="${y + 4}" fill="#cbbda6" font-size="11.5">${escapeHtml(p.slice(0, 6))}</text>`;
      });

      let nodesSvg = "";
      nodePos.forEach(({ x, y, r }) => {
        const seen = this.meta.seenChapters.includes(r.chapter_id);
        const fill = seen ? "#76cef2" : "#182438";
        const stroke = seen ? "#f5da9d" : "#76cef2";
        nodesSvg += `
          <g class="rem-node" data-ch="${escapeHtml(r.chapter_id)}" opacity="${seen ? 1 : 0.82}">
            <circle cx="${x}" cy="${y}" r="9" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>
            <text x="${x}" y="${y - 12}" fill="#e6f6ff" font-size="10" text-anchor="middle">${escapeHtml(r.id)}</text>
          </g>
        `;
      });

      const svgWrap = document.createElement("div");
      svgWrap.className = "rem-svg-wrap";
      svgWrap.innerHTML = `<svg viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg">${lanesSvg}${edgesSvg}${nodesSvg}</svg>`;
      svgWrap.querySelectorAll(".rem-node").forEach((g) => {
        g.addEventListener("click", () => {
          const cid = g.getAttribute("data-ch");
          if (cid) {
            window.ASVALON_AUDIO.sfx("flip");
            this.enterPlayScreen();
            this.closeModal();
            this.loadChapter(cid, 0, 0, true);
          }
        });
      });
      body.appendChild(svgWrap);

      const list = document.createElement("div");
      list.className = "rem-timeline";
      for (const r of rems) {
        const ch = this.chapterMap.get(r.chapter_id);
        const row = document.createElement("div");
        row.className = "rem-row";
        row.innerHTML = `
          <div class="rem-code">${escapeHtml(r.id)}<br><small style="color:var(--ink-muted)">${escapeHtml(r.chapter_id)}</small></div>
          <div>
            <strong style="font-family:var(--font-serif);font-size:15px;">${escapeHtml(ch ? ch.title : r.chapter_id)}</strong>
            <div class="rem-stamps">视角：${escapeHtml(r.pov)} ｜ 表层圣历戳：${escapeHtml(r.apparent_stamp)}</div>
            <div class="rem-true-stamp">${showTruth ? "真实时间坐标：" + escapeHtml(r.true_stamp) : "真实时间坐标：【究明同步 ≥ 20 或自由鉴赏模式下揭封】"}</div>
            ${r.anchor ? `<div class="rem-anchor-line">✦ 记忆锚点：${escapeHtml(r.anchor)}${r.links ? " ｜ 关联：" + escapeHtml(r.links) : ""}</div>` : ""}
          </div>
          <button type="button" class="pill-btn">进入追想 →</button>
        `;
        row.querySelector("button").addEventListener("click", () => {
          this.enterPlayScreen();
          this.closeModal();
          this.loadChapter(r.chapter_id, 0, 0, true);
        });
        list.appendChild(row);
      }
      body.appendChild(list);
    }

    /* Dual-Layer Archives with Interactive Contradiction Challenge */
    renderArchivesTab(body, focusId = null) {
      const toolbar = document.createElement("div");
      toolbar.className = "codex-toolbar";
      const runCount = Object.keys(this.state.runArchives || {}).length;
      toolbar.innerHTML = `
        <span style="font-size:13px;color:var(--ink-warm)">36 枚双态究明密卷（本周目同步：${this.state.truth_sync}/36 · 已解 ${runCount}/36）。核心档案支持【矛盾指认】主动击穿表象赚取究明同步度。</span>
        ${this.meta.freeRoam ? `<button type="button" class="pill-btn" id="btn-flip-all-arch">自由鉴赏：一键切换真相层</button>` : ""}
      `;
      body.appendChild(toolbar);

      const grid = document.createElement("div");
      grid.className = "archive-grid";
      body.appendChild(grid);

      const renderCards = () => {
        grid.innerHTML = "";
        for (const a of this.data.archives) {
          const runSt = (this.state.runArchives && this.state.runArchives[a.id]) || 0;
          const metaSt = this.meta.unlockedArchives[a.id] || 0;
          const st = Math.max(runSt, metaSt);
          const canSeeTruth = this.meta.freeRoam || st >= 2;
          const isTruth = Boolean(this.archiveTruthFlip[a.id]) && canSeeTruth;
          const challenge = ARCHIVE_CHALLENGES[a.id];

          const card = document.createElement("article");
          card.className = "archive-card" + (isTruth ? " truth-view" : "");
          if (focusId === a.id) card.style.borderColor = "var(--gold-bright)";
          card.innerHTML = `
            <div class="archive-card-head">
              <span class="archive-id">${escapeHtml(a.id)} · ${escapeHtml(a.code)}</span>
              <div style="display:flex;gap:6px;">
                ${challenge && !canSeeTruth ? `<button type="button" class="pill-btn btn-challenge">矛盾指认</button>` : ""}
                <button type="button" class="pill-btn btn-flip">${isTruth ? "切回圣典表象" : (canSeeTruth ? "覆写：揭开真相" : "待覆写(" + a.overwrite_ch + ")")}</button>
              </div>
            </div>
            <h4 class="archive-name">${escapeHtml(a.name)}</h4>
            <p class="archive-body">${escapeHtml(isTruth ? a.truth : a.surface)}</p>
            <div class="challenge-slot"></div>
            <div style="font-size:11.5px;color:var(--ink-muted);margin-top:auto;">关联：${escapeHtml(a.related)} ｜ ${escapeHtml(a.unlock_ch)} → ${escapeHtml(a.overwrite_ch)}</div>
          `;

          card.querySelector(".btn-flip").addEventListener("click", () => {
            if (!canSeeTruth) {
              window.ASVALON_AUDIO.sfx("lock");
              this.toast(`推进至 ${a.overwrite_ch} 或通过【矛盾指认】即可击穿覆写`, "truth");
              return;
            }
            window.ASVALON_AUDIO.sfx("flip");
            this.archiveTruthFlip[a.id] = !this.archiveTruthFlip[a.id];
            renderCards();
          });

          const chBtn = card.querySelector(".btn-challenge");
          if (chBtn && challenge) {
            chBtn.addEventListener("click", () => {
              const slot = card.querySelector(".challenge-slot");
              slot.innerHTML = `
                <div class="challenge-box">
                  <div style="font-size:12.5px;color:var(--cyan);font-weight:600;">${escapeHtml(challenge.q)}</div>
                  <div class="challenge-opts"></div>
                </div>
              `;
              const optsEl = slot.querySelector(".challenge-opts");
              challenge.opts.forEach((o) => {
                const ob = document.createElement("button");
                ob.type = "button";
                ob.className = "challenge-opt-btn";
                ob.textContent = o.text;
                ob.addEventListener("click", () => {
                  if (o.ok) {
                    this.state.runArchives[a.id] = 2;
                    this.meta.unlockedArchives[a.id] = 2;
                    this.state.truth_sync = clamp(this.state.truth_sync + 1, 0, 36);
                    this.archiveTruthFlip[a.id] = true;
                    this.saveJSON(META_KEY, this.meta);
                    this.triggerGlitch();
                    this.toast(`指认成功！击穿 ${a.id} 真相覆写，究明同步 +1`, "truth");
                    renderCards();
                  } else {
                    window.ASVALON_AUDIO.sfx("lock");
                    this.toast("该线索不足以反驳圣典表象，再仔细核对实证！");
                  }
                });
                optsEl.appendChild(ob);
              });
            });
          }

          grid.appendChild(card);
        }
      };

      const flipAll = toolbar.querySelector("#btn-flip-all-arch");
      if (flipAll) {
        flipAll.addEventListener("click", () => {
          window.ASVALON_AUDIO.sfx("glitch");
          const anyFalse = this.data.archives.some((a) => !this.archiveTruthFlip[a.id]);
          for (const a of this.data.archives) this.archiveTruthFlip[a.id] = anyFalse;
          renderCards();
        });
      }
      renderCards();
    }

    renderBondsTab(body) {
      const grid = document.createElement("div");
      grid.className = "heroine-grid";
      for (const hid of HEROINE_IDS) {
        const c = this.data.characters[hid];
        if (!c) continue;
        const aff = this.state.affection[hid] || 0;
        const hasAnchor = Boolean(this.state.flags[HEROINE_ANCHOR_FLAGS[hid]]);
        const canEnterRoute = this.meta.freeRoam || (aff >= 75 && hasAnchor);
        const item = (c.signature_items && c.signature_items[0]) || null;
        const tierLabel = aff >= 75 ? "誓约共鸣" : aff >= 50 ? "深厚羁绊" : aff >= 25 ? "并肩同行" : "初遇相识";

        const card = document.createElement("article");
        card.className = "heroine-card";
        card.innerHTML = `
          <div class="heroine-visual">${window.ASVALON_PORTRAITS.renderFullCardHTML(hid, c.name)}</div>
          <div class="heroine-info">
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <strong style="font-family:var(--font-serif);font-size:17px;color:${c.color}">${escapeHtml(c.name)}</strong>
              <span style="font-size:12px;color:var(--gold)">${tierLabel} · ${aff}/100</span>
            </div>
            <div style="font-size:11.5px;color:var(--ink-muted)">${escapeHtml(c.title || "")} ${hasAnchor ? " · ✦心结已锚定" : ""}</div>
            <div class="meter-bar"><div class="meter-fill" style="width:${aff}%;background:${c.color || "var(--gold)"}"></div></div>
            ${item ? `<div style="font-size:12px;color:var(--ink-warm);line-height:1.58;"><strong>专属信物：</strong>${escapeHtml(item.name)}<br>${escapeHtml((aff >= 50 && item.truth_role) ? item.truth_role : (item.surface_role || "")).slice(0, 72)}…</div>` : ""}
            <button type="button" class="pill-btn" style="margin-top:auto;" ${canEnterRoute ? "" : "disabled"}>
              ${canEnterRoute ? "进入专属个人线 →" : "需好感 ≥ 75 且锚定心结"}
            </button>
          </div>
        `;
        card.querySelector("button").addEventListener("click", () => {
          window.ASVALON_AUDIO.sfx("bell");
          this.enterPlayScreen();
          this.closeModal();
          this.loadChapter(`route-${hid}-01`, 0, 0, true);
        });
        grid.appendChild(card);
      }
      body.appendChild(grid);
    }

    openCGLightbox(cgId) {
      const g = this.cgMap.get(cgId);
      if (!g) return;
      const ch = this.chapterMap.get(g.chapter_id);
      const bgKey = (ch && ch.scenes[0] && ch.scenes[0].bg) || "bg_breezewood";
      const paintedUrl = window.ASVALON_PORTRAITS.getCGUrl(g.id);

      const renderLightbox = () => {
        const isTruth = Boolean(this.cgTruthFlip[g.id]);
        this.el.cgLbId.textContent = `${g.id} · ${paintedUrl ? "电影级手绘原画" : "双层剧情分镜案"}`;
        this.el.cgLbTitle.textContent = g.title;
        this.el.cgLbQuote.textContent = g.quote || "";
        this.el.cgLbNote.textContent = `${isTruth ? "【二周目真相解读】" : "【一周目表象解读】"}${isTruth ? (g.truth_note || g.surface_note) : g.surface_note}`;
        this.el.btnLbFlip.textContent = isTruth ? "切回一周目表象解读" : "切换二周目真相解读";

        if (paintedUrl) {
          this.el.cgLbStage.classList.remove("cover-mode");
          this.el.cgLbStage.style.backgroundImage = `url('${paintedUrl}')`;
          this.el.cgLbStage.innerHTML = "";
        } else {
          this.el.cgLbStage.classList.add("cover-mode");
          this.el.cgLbStage.style.backgroundImage = `linear-gradient(180deg, rgba(6,10,18,0.45), rgba(6,10,18,0.82)), url('assets/bg/${bgKey}.jpg')`;
          this.el.cgLbStage.innerHTML = `
            <div style="max-width:680px;padding:32px;text-align:center;margin:auto;color:#efe6d4;">
              <div style="font-size:12px;letter-spacing:0.24em;color:var(--gold);margin-bottom:12px;">STORYBOARD COMPOSITION · ${escapeHtml(g.id)}</div>
              <div style="font-family:var(--font-serif);font-size:20px;line-height:1.8;margin-bottom:14px;">${escapeHtml(g.quote || g.title)}</div>
              <div style="font-size:13.5px;line-height:1.8;color:var(--ink-warm);">${escapeHtml(g.composition || "")}</div>
            </div>
          `;
        }
      };

      this.el.btnLbFlip.onclick = () => {
        window.ASVALON_AUDIO.sfx("flip");
        this.cgTruthFlip[g.id] = !this.cgTruthFlip[g.id];
        renderLightbox();
      };
      this.el.btnLbJump.hidden = !ch;
      this.el.btnLbJump.onclick = () => {
        this.el.cgLightbox.hidden = true;
        this.closeModal();
        this.enterPlayScreen();
        this.loadChapter(g.chapter_id, 0, 0, true);
      };

      renderLightbox();
      this.el.cgLightbox.hidden = false;
    }

    renderCGTab(body, focusId) {
      const paintedCount = window.ASVALON_PORTRAITS.getPaintedCGCount();
      const toolbar = document.createElement("div");
      toolbar.className = "codex-toolbar";
      toolbar.innerHTML = `<span style="font-size:13px;color:var(--ink-warm)">全书 48 枚双层记忆节点（已实装 ${paintedCount} 张 16:9 电影级手绘原画 CG + ${48 - paintedCount} 枚剧情氛围分镜案）。点击可全屏鉴赏与切换双层真相解读。</span>`;
      body.appendChild(toolbar);

      const grid = document.createElement("div");
      grid.className = "cg-grid";
      body.appendChild(grid);

      const render = () => {
        grid.innerHTML = "";
        for (const g of this.data.cg_gallery) {
          const ch = this.chapterMap.get(g.chapter_id);
          const bgKey = (ch && ch.scenes[0] && ch.scenes[0].bg) || "bg_breezewood";
          const paintedUrl = window.ASVALON_PORTRAITS.getCGUrl(g.id);
          const isTruth = Boolean(this.cgTruthFlip[g.id]);
          const card = document.createElement("article");
          card.className = "cg-card";
          if (focusId === g.id) card.style.borderColor = "var(--cyan)";
          card.innerHTML = `
            <div class="cg-thumb ${paintedUrl ? "" : "storyboard-mode"}" style="background-image:url('${paintedUrl || ("assets/bg/" + bgKey + ".jpg")}')">
              <span class="cg-thumb-badge">${paintedUrl ? "✦ 手绘原画" : "分镜预览"}</span>
              <span class="cg-thumb-label">${escapeHtml(g.id)} · ${escapeHtml(g.title)}</span>
            </div>
            <div class="cg-card-body">
              <div style="color:var(--gold);font-family:var(--font-serif)">${escapeHtml(g.quote || "")}</div>
              <div><strong>${isTruth ? "【二周目真相解读】" : "【一周目表象解读】"}</strong>${escapeHtml(isTruth ? (g.truth_note || g.surface_note) : g.surface_note)}</div>
              <div style="display:flex;gap:8px;margin-top:auto;flex-wrap:wrap;">
                <button type="button" class="pill-btn btn-zoom">${paintedUrl ? "全屏原画" : "查看分镜"}</button>
                <button type="button" class="pill-btn btn-flip">${isTruth ? "切回表象" : "切换真相"}</button>
                ${ch ? `<button type="button" class="pill-btn btn-jump">跳转 ${escapeHtml(g.chapter_id)}</button>` : ""}
              </div>
            </div>
          `;
          card.querySelector(".cg-thumb").addEventListener("click", () => this.openCGLightbox(g.id));
          card.querySelector(".btn-zoom").addEventListener("click", () => this.openCGLightbox(g.id));
          card.querySelector(".btn-flip").addEventListener("click", () => {
            window.ASVALON_AUDIO.sfx("flip");
            this.cgTruthFlip[g.id] = !this.cgTruthFlip[g.id];
            render();
          });
          const jBtn = card.querySelector(".btn-jump");
          if (jBtn) {
            jBtn.addEventListener("click", () => {
              this.enterPlayScreen();
              this.closeModal();
              this.loadChapter(g.chapter_id, 0, 0, true);
            });
          }
          grid.appendChild(card);
        }
      };
      render();
    }

    openBacklogModal() {
      this.openModal("对话历史回看（Backlog）", [], null, (body) => {
        const list = document.createElement("div");
        list.className = "backlog-list";
        const logs = this.state.backlog.slice().reverse();
        if (!logs.length) {
          list.innerHTML = `<p class="archive-body">暂无已读记录。</p>`;
        } else {
          for (const item of logs) {
            const div = document.createElement("div");
            div.className = "backlog-item";
            div.innerHTML = `
              <div class="backlog-spk" style="color:${item.color || "var(--gold)"}">${escapeHtml(item.speaker)} <span style="font-weight:400;font-size:11px;color:var(--ink-muted)">· ${escapeHtml(item.chapter)}</span></div>
              <div class="backlog-txt">${escapeHtml(item.text)}</div>
            `;
            list.appendChild(div);
          }
        }
        body.appendChild(list);
      });
    }

    openSavesModal(mode) {
      this.openModal(mode === "load" ? "读取存档" : "保存 / 读取与备份（12 槽位）", [], null, (body) => {
        const bar = document.createElement("div");
        bar.className = "codex-toolbar";
        bar.innerHTML = `
          <span style="font-size:12.5px;color:var(--ink-warm)">本地存档自动保存于浏览器存储，支持 JSON 跨设备导出与恢复。</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="pill-btn" id="btn-export-json">导出 JSON 备份</button>
            <label class="pill-btn" style="cursor:pointer;">导入 JSON 备份<input type="file" id="inp-import-json" accept="application/json" style="display:none;"></label>
          </div>
        `;
        bar.querySelector("#btn-export-json").addEventListener("click", () => this.exportBackupJSON());
        bar.querySelector("#inp-import-json").addEventListener("change", (e) => {
          const f = e.target.files && e.target.files[0];
          if (f) this.importBackupJSON(f);
        });
        body.appendChild(bar);

        const saves = this.getSaves();
        const grid = document.createElement("div");
        grid.className = "save-grid";
        const slots = [["quicksave", "快速存档（F5/F9）"], ["autosave", "自动进度"]];
        for (let i = 1; i <= 10; i++) slots.push([`slot_${i}`, `旅途记录 #${String(i).padStart(2, "0")}`]);

        for (const [key, label] of slots) {
          const data = saves[key];
          const div = document.createElement("div");
          div.className = "save-slot";
          div.innerHTML = `
            <strong style="color:var(--gold);font-family:var(--font-serif)">${label}</strong>
            <div style="font-size:13.5px;color:var(--ink-ivory)">${data ? escapeHtml(data.chapterTitle) : "（空槽位）"}</div>
            <div style="font-size:11.5px;color:var(--ink-muted)">${data ? `保存于 ${data.savedAt} ｜ 究明 ${data.truth_sync}/36 · 同盟 ${data.alliance_bond}` : "尚无记录"}</div>
            <div class="save-slot-actions">
              ${mode !== "load" && key !== "autosave" ? `<button type="button" class="pill-btn btn-do-save">保存到此</button>` : ""}
              ${data ? `<button type="button" class="pill-btn btn-do-load">读取进度</button>` : ""}
            </div>
          `;
          const sBtn = div.querySelector(".btn-do-save");
          if (sBtn) sBtn.addEventListener("click", () => { this.saveSlot(key, label); this.openSavesModal(mode); });
          const lBtn = div.querySelector(".btn-do-load");
          if (lBtn) lBtn.addEventListener("click", () => { window.ASVALON_AUDIO.sfx("choice"); this.restoreState(data.state); });
          grid.appendChild(div);
        }
        body.appendChild(grid);
      });
    }

    openSettingsModal() {
      this.openModal("系统设置", [], null, (body) => {
        const wrap = document.createElement("div");
        wrap.className = "settings-panel";
        wrap.innerHTML = `
          <div class="setting-row">
            <span>文字逐字速度（0 为瞬显）</span>
            <input type="range" id="set-speed" min="0" max="44" step="4" value="${this.settings.textSpeed}">
          </div>
          <div class="setting-row">
            <span>正文字号缩放（${Math.round((this.settings.textScale || 1) * 100)}%）</span>
            <input type="range" id="set-scale" min="0.85" max="1.30" step="0.05" value="${this.settings.textScale || 1}">
          </div>
          <div class="setting-row">
            <span>自动阅读基准节奏（按字数自适应）</span>
            <input type="range" id="set-auto" min="800" max="3200" step="200" value="${this.settings.autoDelay}">
          </div>
          <div class="setting-row">
            <span>背景管弦配乐音量</span>
            <input type="range" id="set-bgm" min="0" max="0.8" step="0.04" value="${this.settings.bgmVol}">
          </div>
          <div class="setting-row">
            <span>交互音效音量</span>
            <input type="range" id="set-sfx" min="0" max="1" step="0.05" value="${this.settings.sfxVol}">
          </div>
          <div class="setting-row">
            <span>快进模式允许跳过未读剧情</span>
            <input type="checkbox" id="set-skip-unread" ${this.settings.skipUnread ? "checked" : ""}>
          </div>
          <div class="setting-row">
            <span>抉择界面默认显示攻略提示</span>
            <input type="checkbox" id="set-hints" ${this.settings.showChoiceHints ? "checked" : ""}>
          </div>
          <div class="setting-row">
            <span>打字机柔和按键音</span>
            <input type="checkbox" id="set-type-sfx" ${this.settings.typeSfx ? "checked" : ""}>
          </div>
          <div class="setting-row">
            <span>Live2D 2.5D 动态立绘（眨眼 / 口型同步 / 物理发丝）</span>
            <input type="checkbox" id="set-live2d" ${this.settings.live2dOn !== false ? "checked" : ""}>
          </div>
          <div class="setting-row">
            <span>自由鉴赏模式（全 96 节与八女主线无门槛直达）</span>
            <input type="checkbox" id="set-free" ${this.meta.freeRoam ? "checked" : ""}>
          </div>
        `;
        body.appendChild(wrap);
        wrap.querySelector("#set-speed").addEventListener("input", (e) => { this.settings.textSpeed = Number(e.target.value); this.saveJSON(SETTINGS_KEY, this.settings); });
        wrap.querySelector("#set-scale").addEventListener("input", (e) => { this.settings.textScale = Number(e.target.value); this.saveJSON(SETTINGS_KEY, this.settings); this.applySettings(); });
        wrap.querySelector("#set-auto").addEventListener("input", (e) => { this.settings.autoDelay = Number(e.target.value); this.saveJSON(SETTINGS_KEY, this.settings); });
        wrap.querySelector("#set-bgm").addEventListener("input", (e) => { this.settings.bgmVol = Number(e.target.value); this.saveJSON(SETTINGS_KEY, this.settings); this.applySettings(); });
        wrap.querySelector("#set-sfx").addEventListener("input", (e) => { this.settings.sfxVol = Number(e.target.value); this.saveJSON(SETTINGS_KEY, this.settings); this.applySettings(); });
        wrap.querySelector("#set-skip-unread").addEventListener("change", (e) => { this.settings.skipUnread = e.target.checked; this.saveJSON(SETTINGS_KEY, this.settings); });
        wrap.querySelector("#set-hints").addEventListener("change", (e) => { this.settings.showChoiceHints = e.target.checked; this.saveJSON(SETTINGS_KEY, this.settings); });
        wrap.querySelector("#set-type-sfx").addEventListener("change", (e) => { this.settings.typeSfx = e.target.checked; this.saveJSON(SETTINGS_KEY, this.settings); });
        wrap.querySelector("#set-live2d").addEventListener("change", (e) => {
          this.settings.live2dOn = e.target.checked;
          this.saveJSON(SETTINGS_KEY, this.settings);
          this.applySettings();
          this.clearPortraits();
          if (!this.el.playScreen.hidden) this.renderCurrentBeat(true);
        });
        wrap.querySelector("#set-free").addEventListener("change", (e) => { this.meta.freeRoam = e.target.checked; this.el.chkFreeRoam.checked = e.target.checked; this.saveJSON(META_KEY, this.meta); });
      });
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    if (!window.ASVALON_DATA) {
      document.body.innerHTML = "<p style='padding:40px;color:#fff'>缺少 story_data.js，请先运行 python scripts/build_galgame.py</p>";
      return;
    }
    window.ASVALON_GAME = new AsvalonEngine(window.ASVALON_DATA);
  });
})();

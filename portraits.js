/* ==========================================================================
   《阿斯瓦隆的碎冠之歌》全员 13 核心立绘 + 5 独立表情战姿差分 + 10 电影级事件 CG 管理器 v2.0
   ========================================================================== */

(function () {
  "use strict";

  const PAINTED_CAST = new Set([
    "aelan", "serania", "liesel", "astrid", "sylviane",
    "mira", "noctia", "rion", "camilla",
    "gareth", "sebastian", "malchus", "aetheria",
  ]);

  // 已实装 4 张独立手绘表情/战姿差分立绘（全部经暗底检视 100% 洁净透明）
  const PAINTED_VARIANTS = {
    serania: {
      combat: "assets/portraits/serania_combat.png",
      smile: "assets/portraits/serania_smile.png",
    },
    noctia: {
      sorrow: "assets/portraits/noctia_sorrow.png",
    },
    astrid: {
      combat: "assets/portraits/astrid_combat.png",
    },
  };

  // 已实装 11 张 16:9 电影级全屏手绘剧情事件 CG（全部精准归位至 cg-gallery.md 对应真章节）
  const PAINTED_CGS = new Set([
    "CG-01", "CG-02", "CG-04", "CG-09", "CG-13",
    "CG-19", "CG-20", "CG-24", "CG-32", "CG-34", "CG-48",
  ]);

  const CREST_STYLES = {
    evelyn:   { color: "#f0cf9b", sigil: "✧" },
    valerian: { color: "#cfc6b4", sigil: "❖" },
    npc:      { color: "#b9c0cc", sigil: "◈" },
  };

  const EXPR_AURA_COLORS = {
    smile:        "rgba(248, 214, 134, 0.20)",
    blush:        "rgba(248, 138, 168, 0.28)",
    combat:       "rgba(232, 92, 118, 0.26)",
    sorrow:       "rgba(104, 152, 212, 0.24)",
    secret_truth: "rgba(118, 206, 242, 0.34)",
    neutral:      "rgba(223, 185, 116, 0.10)",
  };

  const PRELOADED = new Set();

  window.ASVALON_PORTRAITS = {
    hasPainted(charId) {
      return PAINTED_CAST.has(charId);
    },

    hasPaintedCG(cgId) {
      return PAINTED_CGS.has(cgId);
    },

    getPaintedCGCount() {
      return PAINTED_CGS.size;
    },

    getCGUrl(cgId) {
      return PAINTED_CGS.has(cgId) ? `assets/cg/${cgId}.jpg` : null;
    },

    getSpriteKey(charId, expr) {
      if (!PAINTED_CAST.has(charId)) return null;
      const vMap = PAINTED_VARIANTS[charId];
      if (vMap && expr && vMap[expr]) return `${charId}_${expr}`;
      return charId;
    },

    getSpriteUrl(charId, expr) {
      if (!PAINTED_CAST.has(charId)) return null;
      const vMap = PAINTED_VARIANTS[charId];
      if (vMap && expr && vMap[expr]) return vMap[expr];
      return `assets/portraits/${charId}.png`;
    },

    getFaceUrl(charId) {
      return PAINTED_CAST.has(charId) ? `assets/portraits/${charId}_face.png` : null;
    },

    preload(urls) {
      if (typeof Image === "undefined") return;
      (urls || []).forEach((u) => {
        if (!u || PRELOADED.has(u)) return;
        PRELOADED.add(u);
        const im = new Image();
        im.src = u;
      });
    },

    renderStageSprite(slotEl, charId, expr, isDialogue = false) {
      if (!slotEl) return false;
      const src = this.getSpriteUrl(charId, expr);
      if (!src) {
        if (window.ASVALON_LIVE2D) window.ASVALON_LIVE2D.unmountSlot(slotEl);
        slotEl.innerHTML = "";
        return false;
      }
      const auraColor = EXPR_AURA_COLORS[expr] || EXPR_AURA_COLORS.neutral;
      const spriteKey = this.getSpriteKey(charId, expr) || charId;

      // Primary path: Real-Time 2.5D Live2D WebGL/Canvas2D Mesh + Blink + Lip-Sync + Physics!
      if (window.ASVALON_LIVE2D && window.ASVALON_LIVE2D.enabled && !window.ASVALON_LIVE2D.reduced) {
        window.ASVALON_LIVE2D.mountActor(slotEl, charId, spriteKey, src, expr || "neutral", auraColor, isDialogue);
        return true;
      }

      if (window.ASVALON_LIVE2D) window.ASVALON_LIVE2D.unmountSlot(slotEl);
      const existing = slotEl.querySelector("img.actor-sprite");
      if (existing && existing.dataset.charId === charId) {
        if (existing.getAttribute("src") !== src) {
          existing.setAttribute("src", src);
        }
        existing.dataset.expr = expr || "neutral";
        const rig = slotEl.querySelector(".actor-rig");
        if (rig) {
          rig.dataset.expr = expr || "neutral";
          rig.style.setProperty("--expr-aura", auraColor);
        }
        return true;
      }
      slotEl.innerHTML = `
        <div class="actor-rig" data-char="${charId}" data-expr="${expr || "neutral"}" style="--expr-aura:${auraColor}">
          <div class="actor-aura"></div>
          <img class="actor-sprite" src="${src}" data-char-id="${charId}" data-expr="${expr || "neutral"}" alt="${charId}" draggable="false">
        </div>
      `;
      return true;
    },

    renderFaceMedallionHTML(charId, charName, themeColor) {
      if (PAINTED_CAST.has(charId)) {
        return `<img class="face-img" src="assets/portraits/${charId}_face.png" alt="${charName || charId}" draggable="false">`;
      }
      const crest = CREST_STYLES[charId] || { color: themeColor || "#dfb974", sigil: "✦" };
      return `<div class="face-crest" style="--crest-color:${crest.color}"><span class="crest-sigil">${crest.sigil}</span></div>`;
    },

    renderFullCardHTML(charId, charName, expr) {
      const src = this.getSpriteUrl(charId, expr);
      if (src) {
        return `<img class="bond-portrait-img" src="${src}" alt="${charName || charId}" draggable="false">`;
      }
      const crest = CREST_STYLES[charId] || { color: "#dfb974", sigil: "✦" };
      return `<div class="face-crest large" style="--crest-color:${crest.color}"><span>${crest.sigil}</span></div>`;
    },
  };
})();

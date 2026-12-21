/* ==========================================================================
   《阿斯瓦隆的碎冠之歌》电影级 Web Audio 管弦合成 + 混响声场 + 外部音轨/语音闪避引擎 v2.0
   升级特性：
   1. ctx.currentTime Lookahead 精准时钟调度（零 setInterval 抖动）
   2. 32 步 A/B 乐句 + 三声部（微失谐双振荡主旋律 + 温暖和弦 Pad + 贝斯）+ 算法立体声混响
   3. 1.2s 曲目平滑交叉淡入淡出 + 静音立刻停表省电 + 完整 11 套交互音效（含斩击/羁绊/门禁/翻页/微打字）
   4. 预留外部 MP3/OGG BGM 与语音播报自动闪避接口（duckBgm -> 0.32x）
   ========================================================================== */

(function () {
  "use strict";

  const THEMES = {
    // 微风谷田园竖琴与长笛（D Major 32步 A/B 乐段）
    pastoral: {
      tempo: 92,
      leadWave: "triangle",
      cutoff: 2200,
      hasDrums: false,
      notes: [
        293.66, 369.99, 440.0, 587.33, 554.37, 440.0, 369.99, 329.63,
        293.66, 369.99, 440.0, 659.25, 587.33, 493.88, 440.0, 0,
        493.88, 587.33, 659.25, 739.99, 659.25, 587.33, 493.88, 440.0,
        369.99, 440.0, 587.33, 493.88, 440.0, 369.99, 293.66, 0,
      ],
      chords: [
        [293.66, 369.99, 440.0], [220.0, 277.18, 329.63],
        [246.94, 293.66, 369.99], [196.0, 246.94, 293.66],
        [246.94, 293.66, 369.99], [220.0, 277.18, 329.63],
        [196.0, 246.94, 293.66], [293.66, 369.99, 440.0],
      ],
      bass: [146.83, 110.0, 123.47, 98.0, 123.47, 110.0, 98.0, 146.83],
    },
    // 白银圣都管风琴与圣钟（C Minor / Eb）
    sanctum: {
      tempo: 68,
      leadWave: "sine",
      cutoff: 1900,
      hasDrums: false,
      notes: [
        523.25, 0, 622.25, 587.33, 466.16, 0, 523.25, 392.0,
        622.25, 0, 698.46, 622.25, 587.33, 523.25, 466.16, 0,
        392.0, 466.16, 523.25, 622.25, 587.33, 0, 523.25, 466.16,
        415.30, 466.16, 523.25, 0, 392.0, 466.16, 523.25, 0,
      ],
      chords: [
        [261.63, 311.13, 392.0], [233.08, 293.66, 349.23],
        [207.65, 261.63, 311.13], [196.0, 246.94, 293.66],
        [261.63, 311.13, 392.0], [207.65, 261.63, 311.13],
        [174.61, 207.65, 261.63], [196.0, 233.08, 293.66],
      ],
      bass: [130.81, 116.54, 103.83, 98.0, 130.81, 103.83, 87.31, 98.0],
    },
    // 云海飞舟与鎏金港弦乐（G Major）
    skyship: {
      tempo: 112,
      leadWave: "triangle",
      cutoff: 2600,
      hasDrums: true,
      notes: [
        392.0, 493.88, 587.33, 783.99, 739.99, 587.33, 659.25, 493.88,
        523.25, 659.25, 783.99, 659.25, 587.33, 493.88, 440.0, 0,
        392.0, 587.33, 659.25, 783.99, 880.0, 783.99, 739.99, 587.33,
        659.25, 587.33, 493.88, 523.25, 493.88, 440.0, 392.0, 0,
      ],
      chords: [
        [196.0, 246.94, 293.66], [220.0, 293.66, 369.99],
        [261.63, 329.63, 392.0], [220.0, 261.63, 329.63],
        [196.0, 246.94, 293.66], [246.94, 293.66, 369.99],
        [261.63, 329.63, 392.0], [293.66, 369.99, 440.0],
      ],
      bass: [196.0, 146.83, 130.81, 164.81, 196.0, 123.47, 130.81, 146.83],
    },
    // 追想星轨八音盒与冷寂钢琴（A Minor）
    mystery: {
      tempo: 74,
      leadWave: "sine",
      cutoff: 2100,
      hasDrums: false,
      notes: [
        440.0, 523.25, 659.25, 493.88, 440.0, 0, 392.0, 440.0,
        349.23, 440.0, 523.25, 659.25, 587.33, 523.25, 493.88, 0,
        659.25, 587.33, 523.25, 493.88, 440.0, 0, 329.63, 440.0,
        349.23, 392.0, 440.0, 523.25, 493.88, 0, 440.0, 0,
      ],
      chords: [
        [220.0, 261.63, 329.63], [196.0, 246.94, 293.66],
        [174.61, 220.0, 261.63], [164.81, 207.65, 246.94],
        [220.0, 261.63, 329.63], [174.61, 220.0, 261.63],
        [146.83, 174.61, 220.0], [164.81, 196.0, 246.94],
      ],
      bass: [110.0, 98.0, 87.31, 82.41, 110.0, 87.31, 73.42, 82.41],
    },
    // 崩坏终战紧迫弦乐与滤波战鼓（D Minor — 温和滤波防刺耳）
    battle: {
      tempo: 126,
      leadWave: "triangle",
      cutoff: 1350,
      hasDrums: true,
      notes: [
        293.66, 0, 349.23, 440.0, 466.16, 440.0, 349.23, 329.63,
        293.66, 440.0, 587.33, 523.25, 466.16, 440.0, 392.0, 329.63,
        440.0, 0, 523.25, 587.33, 659.25, 587.33, 523.25, 466.16,
        440.0, 392.0, 349.23, 440.0, 329.63, 293.66, 261.63, 293.66,
      ],
      chords: [
        [146.83, 174.61, 220.0], [116.54, 146.83, 174.61],
        [130.81, 164.81, 196.0], [110.0, 138.59, 164.81],
        [146.83, 174.61, 220.0], [174.61, 220.0, 261.63],
        [116.54, 146.83, 174.61], [110.0, 138.59, 164.81],
      ],
      bass: [73.42, 58.27, 65.41, 55.0, 73.42, 87.31, 58.27, 55.0],
    },
    // 晨曦星破晓终曲（F Major 恢弘温暖）
    dawn: {
      tempo: 84,
      leadWave: "triangle",
      cutoff: 2400,
      hasDrums: false,
      notes: [
        349.23, 440.0, 523.25, 698.46, 659.25, 523.25, 587.33, 440.0,
        466.16, 587.33, 698.46, 783.99, 698.46, 659.25, 587.33, 523.25,
        698.46, 783.99, 880.0, 783.99, 698.46, 659.25, 587.33, 523.25,
        466.16, 523.25, 587.33, 659.25, 523.25, 440.0, 349.23, 0,
      ],
      chords: [
        [174.61, 220.0, 261.63], [196.0, 261.63, 329.63],
        [233.08, 293.66, 349.23], [196.0, 261.63, 329.63],
        [174.61, 220.0, 261.63], [220.0, 261.63, 329.63],
        [233.08, 293.66, 349.23], [174.61, 220.0, 261.63],
      ],
      bass: [174.61, 130.81, 116.54, 130.81, 174.61, 110.0, 116.54, 174.61],
    },
  };

  class AsvalonAudio {
    constructor() {
      this.ctx = null;
      this.masterBgm = null;
      this.bgmBus = null;
      this.masterSfx = null;
      this.reverbNode = null;
      this.noiseBuf = null;
      this.bgmEnabled = true;
      this.bgmVol = 0.26;
      this.sfxVol = 0.42;
      this.ducked = false;
      this.currentTheme = null;
      this.schedulerTimer = null;
      this.nextNoteTime = 0;
      this.step = 0;
    }

    buildImpulseResponse(ctx, seconds, decay) {
      const rate = ctx.sampleRate;
      const len = Math.floor(rate * seconds);
      const buf = ctx.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
        }
      }
      return buf;
    }

    ensureContext() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
        this.masterBgm = this.ctx.createGain();
        this.bgmBus = this.ctx.createGain();
        this.masterSfx = this.ctx.createGain();

        // Algorithmic stereo reverb send for lush orchestral hall feel
        this.reverbNode = this.ctx.createConvolver();
        this.reverbNode.buffer = this.buildImpulseResponse(this.ctx, 2.2, 2.8);
        const wetGain = this.ctx.createGain();
        wetGain.gain.value = 0.34;

        this.bgmBus.connect(this.masterBgm);
        this.bgmBus.connect(this.reverbNode);
        this.reverbNode.connect(wetGain);
        wetGain.connect(this.masterBgm);

        this.masterBgm.gain.value = this.bgmEnabled ? this.effectiveBgmVol() : 0;
        this.masterSfx.gain.value = this.sfxVol;
        this.masterBgm.connect(this.ctx.destination);
        this.masterSfx.connect(this.ctx.destination);

        // Shared white-noise buffer for drums & sword slash SFX
        const nLen = Math.floor(this.ctx.sampleRate * 0.6);
        this.noiseBuf = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
        const nd = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    effectiveBgmVol() {
      return this.bgmVol * (this.ducked ? 0.32 : 1.0);
    }

    duckBgm(on) {
      this.ducked = Boolean(on);
      if (this.masterBgm && this.ctx && this.bgmEnabled) {
        this.masterBgm.gain.setTargetAtTime(this.effectiveBgmVol(), this.ctx.currentTime, 0.12);
      }
    }

    setBgmEnabled(on) {
      this.bgmEnabled = Boolean(on);
      if (!this.bgmEnabled) {
        this.stopScheduler();
        if (this.masterBgm && this.ctx) {
          this.masterBgm.gain.setTargetAtTime(0, this.ctx.currentTime, 0.14);
        }
        return;
      }
      if (this.ensureContext()) {
        this.masterBgm.gain.setTargetAtTime(this.effectiveBgmVol(), this.ctx.currentTime, 0.22);
        if (this.currentTheme && !this.schedulerTimer) {
          this.startScheduler();
        }
      }
    }

    setBgmVolume(v) {
      this.bgmVol = Math.max(0, Math.min(1, v));
      if (this.masterBgm && this.ctx && this.bgmEnabled) {
        this.masterBgm.gain.setTargetAtTime(this.effectiveBgmVol(), this.ctx.currentTime, 0.08);
      }
    }

    setSfxVolume(v) {
      this.sfxVol = Math.max(0, Math.min(1, v));
      if (this.masterSfx && this.ctx) {
        this.masterSfx.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.05);
      }
    }

    playTheme(themeName) {
      const target = THEMES[themeName] ? themeName : "pastoral";
      if (this.currentTheme === target && this.schedulerTimer) return;
      const changed = this.currentTheme && this.currentTheme !== target;
      this.currentTheme = target;
      if (!this.bgmEnabled) return;
      if (!this.ensureContext()) return;

      if (changed && this.bgmBus) {
        // 1.2s smooth crossfade dip on theme transition
        const now = this.ctx.currentTime;
        this.bgmBus.gain.cancelScheduledValues(now);
        this.bgmBus.gain.setValueAtTime(this.bgmBus.gain.value, now);
        this.bgmBus.gain.linearRampToValueAtTime(0.08, now + 0.45);
        this.bgmBus.gain.linearRampToValueAtTime(1.0, now + 1.2);
      }
      this.step = 0;
      this.startScheduler();
    }

    stopScheduler() {
      if (this.schedulerTimer) {
        clearInterval(this.schedulerTimer);
        this.schedulerTimer = null;
      }
    }

    startScheduler() {
      this.stopScheduler();
      if (!this.ctx) return;
      this.nextNoteTime = this.ctx.currentTime + 0.06;
      // Precision lookahead loop (25ms poll, 120ms ahead)
      this.schedulerTimer = setInterval(() => {
        if (!this.bgmEnabled || !this.ctx || this.ctx.state !== "running") return;
        const theme = THEMES[this.currentTheme || "pastoral"];
        const stepSec = (60 / theme.tempo) * 0.5;
        while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
          this.scheduleStep(theme, this.step, this.nextNoteTime, stepSec);
          this.nextNoteTime += stepSec;
          this.step = (this.step + 1) % 32;
        }
      }, 25);
    }

    scheduleStep(theme, step, time, stepSec) {
      // 1. Dual-detuned lead melody
      const note = theme.notes[step % theme.notes.length];
      if (note > 0) {
        this.toneAt(note, theme.leadWave, 0.10, stepSec * 1.45, this.bgmBus, theme.cutoff, time, -4);
        this.toneAt(note, "sine", 0.055, stepSec * 1.55, this.bgmBus, theme.cutoff, time, +4);
      }
      // 2. Warm 3-note chord pad & deep bass every 4 steps
      if (step % 4 === 0) {
        const barIdx = (step >> 2) % theme.chords.length;
        const chord = theme.chords[barIdx];
        chord.forEach((f) => {
          this.toneAt(f, "sine", 0.036, stepSec * 4.2, this.bgmBus, 920, time, 0);
        });
        const b = theme.bass[barIdx % theme.bass.length];
        if (b > 0) {
          this.toneAt(b, "triangle", 0.12, stepSec * 3.8, this.bgmBus, 440, time, 0);
        }
      }
      // 3. Soft filtered drum pulse on skyship/battle
      if (theme.hasDrums && this.noiseBuf) {
        if (step % 4 === 0) {
          this.drumKickAt(time, 0.11);
        } else if (step % 4 === 2) {
          this.noiseBurstAt(time, 0.032, 0.07, 1100, this.bgmBus);
        }
      }
    }

    toneAt(freq, wave, peak, dur, dest, cutoff, startTime, detuneCents) {
      if (!this.ctx || !dest) return;
      const t = startTime || this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, t);
      if (detuneCents) osc.detune.setValueAtTime(detuneCents, t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(cutoff || 2200, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.028);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    }

    drumKickAt(time, peak) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(118, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.13);
      gain.gain.setValueAtTime(peak, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
      osc.connect(gain);
      gain.connect(this.bgmBus);
      osc.start(time);
      osc.stop(time + 0.18);
    }

    noiseBurstAt(time, peak, dur, freq, dest) {
      if (!this.noiseBuf || !dest) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(freq, time);
      filter.Q.setValueAtTime(1.4, time);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(peak, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(time);
      src.stop(time + dur + 0.03);
    }

    sfx(kind) {
      if (this.sfxVol <= 0.01) return;
      if (!this.ensureContext()) return;
      const t = this.ctx.currentTime;
      if (kind === "click") {
        this.toneAt(660, "triangle", 0.06, 0.05, this.masterSfx, 2400, t);
      } else if (kind === "type") {
        this.toneAt(920 + Math.random() * 90, "sine", 0.014, 0.022, this.masterSfx, 2200, t);
      } else if (kind === "bell") {
        this.toneAt(1046.5, "sine", 0.14, 0.72, this.masterSfx, 4200, t);
        this.toneAt(1567.98, "sine", 0.08, 0.62, this.masterSfx, 4200, t + 0.055);
      } else if (kind === "choice") {
        this.toneAt(523.25, "triangle", 0.11, 0.16, this.masterSfx, 2800, t);
        this.toneAt(783.99, "triangle", 0.13, 0.28, this.masterSfx, 3200, t + 0.07);
      } else if (kind === "bond") {
        [440, 554.37, 659.25, 880].forEach((f, i) => {
          this.toneAt(f, "triangle", 0.10, 0.34, this.masterSfx, 3600, t + i * 0.065);
        });
      } else if (kind === "slash") {
        this.noiseBurstAt(t, 0.22, 0.18, 2200, this.masterSfx);
        this.toneAt(1320, "triangle", 0.11, 0.14, this.masterSfx, 3800, t + 0.02);
        this.toneAt(185, "sine", 0.16, 0.16, this.masterSfx, 480, t);
      } else if (kind === "lock") {
        this.toneAt(190, "triangle", 0.12, 0.12, this.masterSfx, 680, t);
        this.toneAt(145, "triangle", 0.11, 0.16, this.masterSfx, 520, t + 0.09);
      } else if (kind === "flip") {
        this.toneAt(698.46, "sine", 0.10, 0.22, this.masterSfx, 3600, t);
        this.toneAt(1046.5, "sine", 0.12, 0.34, this.masterSfx, 4000, t + 0.07);
      } else if (kind === "archive" || kind === "cg") {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this.toneAt(f, "sine", 0.11, 0.36, this.masterSfx, 3800, t + i * 0.065);
        });
      } else if (kind === "glitch") {
        [210, 490, 165, 880].forEach((f, i) => {
          this.toneAt(f, "sawtooth", 0.07, 0.065, this.masterSfx, 1300, t + i * 0.035);
        });
      } else if (kind === "save") {
        this.toneAt(587.33, "sine", 0.11, 0.18, this.masterSfx, 3000, t);
        this.toneAt(880.0, "sine", 0.12, 0.32, this.masterSfx, 3400, t + 0.08);
      }
    }
  }

  window.ASVALON_AUDIO = new AsvalonAudio();
})();

"use strict";
// BUU Library Quest — sound

  /* =========================================================================
     1. WEB AUDIO API PROCEDURAL SOUND ENGINE
     ========================================================================= */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.volume = 0.8;
      this.stepCooldown = 0;
      this.voices = new Set();
      this.pendingResume = null;
    }

    ensureContext() {
      try {
        if (!this.ctx || this.ctx.state === "closed") {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return Promise.resolve(false);
          this.ctx = new AudioCtx();
        }
        if (this.ctx.state === "running") return Promise.resolve(true);
        if (!this.pendingResume || this.ctx.state === "suspended" || this.ctx.state === "interrupted") {
          const resume = Promise.resolve(this.ctx.resume())
            .then(() => this.ctx.state === "running", () => false)
            .finally(() => { if (this.pendingResume === resume) this.pendingResume = null; });
          this.pendingResume = resume;
        }
        return this.pendingResume;
      } catch (_) { return Promise.resolve(false); }
    }

    playTone(freq, type = "sine", duration = 0.15, gainVal = 0.18, slideTo = null, delay = 0) {
      if (this.muted || this.volume <= 0) return;
      const schedule = () => {
        if (this.muted || this.volume <= 0 || this.ctx?.state !== "running") return;
        let osc, gain;
        try {
          const now = this.ctx.currentTime + delay;
          osc = this.ctx.createOscillator(); gain = this.ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now);
          if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(Math.max(0.001, gainVal * this.volume), now + Math.min(0.015, duration / 2));
          gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
          osc.connect(gain); gain.connect(this.ctx.destination);
          const voice = {osc, gain}; this.voices.add(voice);
          osc.onended = () => { this.voices.delete(voice); try { osc.disconnect(); gain.disconnect(); } catch (_) {} };
          osc.start(now); osc.stop(now + duration + 0.02);
        } catch (_) { try { osc?.disconnect(); gain?.disconnect(); } catch (_) {} }
      };
      // Never queue stale game effects while autoplay is blocked.
      if (this.ctx?.state === "running") schedule();
      else if (navigator.userActivation?.isActive) void this.ensureContext().then(ok => { if (ok) schedule(); });
    }

    stopVoices() {
      for (const {osc,gain} of this.voices) {
        try { osc.stop(); } catch (_) {}
        try { osc.disconnect(); gain.disconnect(); } catch (_) {}
      }
      this.voices.clear();
    }

    setMuted(value) { this.muted = Boolean(value); if (this.muted) this.stopVoices(); }
    setVolume(value) { const n = Number(value); if (Number.isFinite(n)) this.volume = Math.max(0, Math.min(1,n)); if (!this.volume) this.stopVoices(); }

    uiClick() {
      this.playTone(620, "sine", 0.06, 0.12, 740);
    }

    footstep() {
      this.playTone(150 + Math.random() * 40, "triangle", 0.05, 0.07, 90);
    }

    jump() {
      this.playTone(320, "sine", 0.18, 0.2, 640);
    }

    bookOpen() {
      this.playTone(523.25, "triangle", 0.12, 0.18, null, 0);
      this.playTone(659.25, "triangle", 0.16, 0.18, null, 0.08);
    }

    correct() {
      this.playTone(523.25, "sine", 0.14, 0.22, null, 0);
      this.playTone(659.25, "sine", 0.14, 0.22, null, 0.09);
      this.playTone(783.99, "sine", 0.16, 0.22, null, 0.18);
      this.playTone(1046.5, "triangle", 0.32, 0.25, null, 0.27);
    }

    wrong() {
      this.playTone(230, "sawtooth", 0.22, 0.18, 160, 0);
      this.playTone(175, "sawtooth", 0.32, 0.2, 120, 0.16);
    }

    hurt() {
      this.playTone(300, "square", 0.15, 0.16, 110, 0);
    }

    checkpoint() {
      this.playTone(587.33, "sine", 0.14, 0.2, null, 0);
      this.playTone(880, "sine", 0.24, 0.22, null, 0.1);
    }

    angryOwl() {
      this.playTone(190, "sawtooth", 0.18, 0.18, 140, 0);
      this.playTone(190, "sawtooth", 0.22, 0.18, 130, 0.2);
    }

    gameOver() {
      this.playTone(330, "sawtooth", 0.2, 0.18, 280, 0);
      this.playTone(260, "sawtooth", 0.22, 0.18, 210, 0.18);
      this.playTone(180, "sawtooth", 0.4, 0.2, 110, 0.36);
    }

    victory() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      const times = [0, 0.11, 0.22, 0.33, 0.48, 0.6];
      notes.forEach((n, i) => {
        this.playTone(n, "triangle", 0.25, 0.24, null, times[i]);
      });
    }
  }

  const sound = new SoundEngine();

  function syncSoundButtonsUI() {
    const a = document.getElementById("btnSoundToggle"), b = document.getElementById("btnStartSoundToggle"), slider = document.getElementById("volumeSlider");
    if (a) { a.textContent = sound.muted ? "🔇" : "🔊"; a.setAttribute("aria-pressed", String(!sound.muted)); }
    if (b) b.textContent = sound.muted ? "🔇 เสียง: ปิด" : "🔊 เสียง: เปิด";
    if (slider) slider.value = String(Math.round(sound.volume * 100));
  }
  function saveSoundPreferences() {
    try { window.BackendStore?.savePreferences({soundEnabled: !sound.muted, soundVolume: sound.volume}); } catch (_) {}
  }
  function initSoundPreferences() {
    try { const p = window.BackendStore?.getPreferences(); if (p) { sound.setMuted(p.soundEnabled === false); sound.setVolume(p.soundVolume); } } catch (_) {}
    syncSoundButtonsUI();
  }
  for (const id of ["btnSoundToggle", "btnStartSoundToggle"]) {
    document.getElementById(id)?.addEventListener("click", () => {
      sound.setMuted(!sound.muted); saveSoundPreferences(); syncSoundButtonsUI();
      if (!sound.muted) void sound.ensureContext().then(ok => { if (ok) sound.uiClick(); });
    });
  }
  document.getElementById("volumeSlider")?.addEventListener("input", e => {
    sound.setVolume(Number(e.target.value) / 100); saveSoundPreferences(); syncSoundButtonsUI();
  });
  for (const event of ["pointerdown", "keydown", "touchend", "click"]) {
    document.addEventListener?.(event, () => { if (!sound.muted) void sound.ensureContext(); }, {capture:true, passive:true});
  }
  if (document.readyState === "loading") document.addEventListener?.("DOMContentLoaded", initSoundPreferences, {once:true});
  else initSoundPreferences();

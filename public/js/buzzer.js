/**
 * BioShield Web Audio Buzzer Engine
 * Produces two distinct, unmistakable sound alerts:
 * 1. Animal Entry: Deep alternating horn/pulse (220Hz <-> 310Hz)
 * 2. Human Entry: Sharp high-pitched rapid triple-beep security siren (920Hz <-> 1220Hz)
 * Includes unlock() for Android/iOS mobile browser autoplay policies.
 */
(function () {
  let audioCtx = null;
  let unlocked = false;

  function getContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function unlock() {
    const ctx = getContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
      unlocked = true;
    } catch {
      // Ignore unlock error
    }
    return unlocked;
  }

  function playTone(ctx, freq, startTime, duration, type, gainVal) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(gainVal, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  // Automatically unlock audio on first user interaction anywhere on the page
  ['touchstart', 'click'].forEach((evt) => {
    window.addEventListener(evt, () => { unlock(); }, { passive: true, once: true });
  });

  window.BioShieldBuzzer = {
    unlock,
    isUnlocked: function () {
      const ctx = getContext();
      return Boolean(ctx && ctx.state === 'running');
    },
    playAnimalBuzzer: function () {
      const ctx = getContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.45;
        playTone(ctx, 220, t, 0.22, 'sawtooth', 0.35);
        playTone(ctx, 310, t + 0.18, 0.22, 'sawtooth', 0.35);
      }
    },
    playHumanBuzzer: function () {
      const ctx = getContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      for (let i = 0; i < 6; i++) {
        const t = now + i * 0.16;
        playTone(ctx, i % 2 === 0 ? 920 : 1220, t, 0.12, 'square', 0.28);
      }
    }
  };
})();

/**
 * BioShield Web Audio Buzzer Engine
 * Produces two distinct, unmistakable sound alerts:
 * 1. Animal Entry: Deep alternating horn/pulse (220Hz <-> 310Hz)
 * 2. Human Entry: Sharp high-pitched rapid triple-beep security siren (880Hz <-> 1180Hz)
 */
(function () {
  let audioCtx = null;

  function getContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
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

  window.BioShieldBuzzer = {
    playAnimalBuzzer: function () {
      const ctx = getContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Distinct low-mid animal warning horn (3 slow pulses)
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.45;
        playTone(ctx, 220, t, 0.22, 'sawtooth', 0.28);
        playTone(ctx, 310, t + 0.18, 0.22, 'sawtooth', 0.28);
      }
    },

    playHumanBuzzer: function () {
      const ctx = getContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Distinct high-pitched rapid security siren (6 fast beeps)
      for (let i = 0; i < 6; i++) {
        const t = now + i * 0.16;
        playTone(ctx, i % 2 === 0 ? 920 : 1220, t, 0.12, 'square', 0.22);
      }
    }
  };
})();

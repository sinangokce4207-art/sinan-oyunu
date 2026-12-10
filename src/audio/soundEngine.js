// Harici ses dosyası kullanmadan Web Audio API ile üretilen dövüş sesleri.
// Tarayıcı kuralı gereği ses bağlamı ilk kullanıcı dokunuşu/tuşuyla açılır.

export function createSoundEngine() {
  let ctx = null;
  let noiseBuffer = null;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuffer && ctx) {
      const length = Math.floor(ctx.sampleRate * 0.35);
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  window.addEventListener('pointerdown', unlock, { once: true, passive: true });
  window.addEventListener('keydown', unlock, { once: true, passive: true });

  function playSwing(isHeavy = false) {
    const audio = ensureContext();
    if (!audio || !noiseBuffer) return;

    const now = audio.currentTime;
    const duration = isHeavy ? 0.24 : 0.14;

    const src = audio.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = isHeavy ? 2.2 : 3.0;
    filter.frequency.setValueAtTime(isHeavy ? 520 : 980, now);
    filter.frequency.exponentialRampToValueAtTime(isHeavy ? 160 : 280, now + duration);

    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isHeavy ? 0.28 : 0.18, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);

    src.start(now);
    src.stop(now + duration);
  }

  function playHit(isHeavy = false) {
    const audio = ensureContext();
    if (!audio) return;

    const now = audio.currentTime;
    const duration = isHeavy ? 0.22 : 0.12;

    // Gövde darbesi (alçak frekanslı vuruş)
    const osc = audio.createOscillator();
    osc.type = isHeavy ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isHeavy ? 145 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isHeavy ? 42 : 68, now + duration);

    const oscGain = audio.createGain();
    oscGain.gain.setValueAtTime(isHeavy ? 0.42 : 0.26, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(oscGain);
    oscGain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration);

    // Keskin temas çıtırtısı
    if (noiseBuffer) {
      const src = audio.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = audio.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(isHeavy ? 900 : 1400, now);

      const nGain = audio.createGain();
      nGain.gain.setValueAtTime(isHeavy ? 0.22 : 0.13, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(audio.destination);
      src.start(now);
      src.stop(now + 0.065);
    }
  }

  function playDodge() {
    const audio = ensureContext();
    if (!audio || !noiseBuffer) return;

    const now = audio.currentTime;
    const duration = 0.16;

    const src = audio.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + duration);

    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);

    src.start(now);
    src.stop(now + duration);
  }

  return {
    playSwing,
    playHit,
    playDodge,
  };
}

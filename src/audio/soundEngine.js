// Web Audio API ile tamamen kod üzerinden üretilen sesler (harici ses dosyası yoktur).
// Tarayıcı kuralı gereği ses bağlamı ilk kullanıcı dokunuşunda / tuş basışında açılır.

export function createSoundEngine(config) {
  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = config.combat.audio.masterVolume;
        masterGain.connect(ctx.destination);

        // Tek seferlik 1 saniyelik beyaz gürültü tamponu
        const length = Math.floor(ctx.sampleRate * 1.0);
        noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } catch {
        ctx = null;
        return null;
      }
    }

    return ctx;
  }

  function unlock() {
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') {
      c.resume().catch(() => {});
    }
  }

  function isReady() {
    return ctx && masterGain && noiseBuffer && ctx.state === 'running';
  }

  function playSwing(isHeavy = false, comboIndex = 1) {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = isHeavy ? 0.22 : 0.125;

    // Hava kesme gürültüsü (bandpass tarama)
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = isHeavy ? 1.8 : 2.3;
    const comboPitchBoost = 1 + ((comboIndex || 1) - 1) * 0.12;
    const startFreq = (isHeavy ? 640 : 1120) * comboPitchBoost;
    const endFreq = isHeavy ? 150 : 320;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    const gain = ctx.createGain();
    const peak = isHeavy ? 0.44 : 0.30;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + dur * 0.22);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);

    src.start(now);
    src.stop(now + dur + 0.02);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };

    // Hafif metalik bıçak tınısı
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isHeavy ? 220 : 360 * comboPitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(isHeavy ? 85 : 150, now + dur);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(isHeavy ? 0.12 : 0.07, now + 0.015);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(oscGain);
    oscGain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      oscGain.disconnect();
    };
  }

  function playHit(isHeavy = false) {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = isHeavy ? 0.19 : 0.105;

    // Gövde darbesi (sub-bass / orta vuruş)
    const osc = ctx.createOscillator();
    osc.type = isHeavy ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isHeavy ? 138 : 175, now);
    osc.frequency.exponentialRampToValueAtTime(isHeavy ? 32 : 48, now + dur);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(isHeavy ? 0.65 : 0.44, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(oscGain);
    oscGain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      oscGain.disconnect();
    };

    // Keskin temas çıtırtısı
    const burstDur = isHeavy ? 0.095 : 0.055;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isHeavy ? 1450 : 2050, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + burstDur);
    filter.Q.value = 1.2;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(isHeavy ? 0.52 : 0.34, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + burstDur);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(masterGain);
    src.start(now);
    src.stop(now + burstDur + 0.02);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      nGain.disconnect();
    };
  }

  function playDummyDefeat() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.22;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  function playRoll() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.20;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  function playStaminaEmpty() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.075;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  function playPlayerHurt() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.16;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(720, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  function playPlayerDeath() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.72;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.48, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  function playCheckpoint() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.065;
      const dur = 0.28;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + dur + 0.02);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    });
  }

  function playEnemySwing() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.11;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + dur);
    filter.Q.value = 2.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  return {
    unlock,
    playSwing,
    playHit,
    playDummyDefeat,
    playRoll,
    playStaminaEmpty,
    playPlayerHurt,
    playPlayerDeath,
    playCheckpoint,
    playEnemySwing,
  };
}

// Web Audio API ile tamamen kod üzerinden üretilen katmanlı ve tok sesler (harici ses dosyası yoktur).
// Tarayıcı kuralı gereği ses bağlamı ilk kullanıcı dokunuşunda / tuş basışında açılır.

function makeSaturationCurve(amount = 14) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export function createSoundEngine(config) {
  let ctx = null;
  let masterGain = null;
  let shaper = null;
  let noiseBuffer = null;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!ctx) {
      try {
        ctx = new AudioCtx();
        shaper = ctx.createWaveShaper();
        shaper.curve = makeSaturationCurve(12);
        shaper.oversample = '2x';

        masterGain = ctx.createGain();
        masterGain.gain.value = config.combat.audio.masterVolume;

        shaper.connect(masterGain);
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
    return ctx && masterGain && shaper && noiseBuffer && ctx.state === 'running';
  }

  function playHeavyCharge() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.24;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + dur);
    filter.Q.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + dur * 0.65);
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

  function playSwing(isHeavy = false, comboIndex = 1) {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const isFinisher = !isHeavy && comboIndex === 3;
    const dur = isHeavy ? 0.27 : (isFinisher ? 0.175 : 0.145);

    // 1. Derin hava yarma uğultusu
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = isHeavy ? 1.45 : 1.9;
    const pitchScale = isFinisher ? 0.88 : (1 + ((comboIndex || 1) - 1) * 0.1);
    const startFreq = (isHeavy ? 520 : 980) * pitchScale;
    const endFreq = isHeavy ? 110 : 230;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    const gain = ctx.createGain();
    const peak = isHeavy ? 0.56 : (isFinisher ? 0.44 : 0.36);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + dur * 0.24);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(shaper);
    src.start(now);
    src.stop(now + dur + 0.02);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };

    // 2. Ağır kılıç gövde salınım tınısı
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isHeavy ? 175 : (isFinisher ? 245 : 310 * pitchScale), now);
    osc.frequency.exponentialRampToValueAtTime(isHeavy ? 58 : 105, now + dur);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(isHeavy ? 0.24 : 0.13, now + 0.02);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(oscGain);
    oscGain.connect(shaper);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      oscGain.disconnect();
    };
  }

  function playHit(isHeavy = false, isFinisher = false) {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = isHeavy ? 0.23 : (isFinisher ? 0.16 : 0.125);

    // 1. Etli alt-bas gövde darbesi
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(isHeavy ? 128 : (isFinisher ? 152 : 168), now);
    subOsc.frequency.exponentialRampToValueAtTime(isHeavy ? 28 : 40, now + dur);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(isHeavy ? 0.85 : (isFinisher ? 0.68 : 0.54), now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    subOsc.connect(subGain);
    subGain.connect(shaper);
    subOsc.start(now);
    subOsc.stop(now + dur + 0.02);
    subOsc.onended = () => {
      subOsc.disconnect();
      subGain.disconnect();
    };

    // 2. Orta gövde doygunluğu (triangle punch)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(isHeavy ? 210 : 260, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(52, now + dur * 0.7);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(isHeavy ? 0.45 : 0.28, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.72);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(shaper);
    bodyOsc.start(now);
    bodyOsc.stop(now + dur + 0.02);
    bodyOsc.onended = () => {
      bodyOsc.disconnect();
      bodyGain.disconnect();
    };

    // 3. Keskin darbe çıtırtısı
    const burstDur = isHeavy ? 0.11 : 0.065;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isHeavy ? 1350 : 1950, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + burstDur);
    filter.Q.value = 1.1;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(isHeavy ? 0.65 : (isFinisher ? 0.5 : 0.4), now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + burstDur);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(shaper);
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
    const dur = 0.24;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(shaper);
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

  function playEvade() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.16;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(960, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.02);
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
    const dur = 0.18;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(170, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.48, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(shaper);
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

  function playShieldBlock() {
    if (!isReady()) return;
    const now = ctx.currentTime;

    // Metalik kalkan çınlaması (çift frekans)
    for (const [freq, peak, dur] of [[980, 0.28, 0.14], [1560, 0.18, 0.10]]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(gain);
      gain.connect(shaper);
      osc.start(now);
      osc.stop(now + dur + 0.02);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    }

    // Kısa çarpışma çıtırtısı
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1600, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.24, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(masterGain);
    src.start(now);
    src.stop(now + 0.07);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      nGain.disconnect();
    };
  }

  function playShieldBreak() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.30;

    // 1. Tok ağır kalkan kırma bası
    const lowOsc = ctx.createOscillator();
    lowOsc.type = 'sawtooth';
    lowOsc.frequency.setValueAtTime(150, now);
    lowOsc.frequency.exponentialRampToValueAtTime(34, now + dur);

    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.setValueAtTime(1100, now);
    lowFilter.frequency.exponentialRampToValueAtTime(180, now + dur);

    const lowGain = ctx.createGain();
    lowGain.gain.setValueAtTime(0.72, now);
    lowGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    lowOsc.connect(lowFilter);
    lowFilter.connect(lowGain);
    lowGain.connect(shaper);
    lowOsc.start(now);
    lowOsc.stop(now + dur + 0.02);
    lowOsc.onended = () => {
      lowOsc.disconnect();
      lowFilter.disconnect();
      lowGain.disconnect();
    };

    // 2. Kırılan parça çınlamaları
    const freqs = [1120, 820, 610];
    freqs.forEach((f, idx) => {
      const start = now + idx * 0.032;
      const d = 0.16;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, start + d);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + d);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(start);
      osc.stop(start + d + 0.02);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    });

    // 3. Parçalanma gürültüsü
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(2100, now);
    nFilter.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    nFilter.Q.value = 1.0;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    src.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(shaper);
    src.start(now);
    src.stop(now + 0.24);
    src.onended = () => {
      src.disconnect();
      nFilter.disconnect();
      nGain.disconnect();
    };
  }

  function playLockOn(mode = 'lock') {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = mode === 'switch' ? 0.065 : 0.095;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    if (mode === 'clear') {
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + dur);
    } else if (mode === 'switch') {
      osc.frequency.setValueAtTime(720, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + dur);
    } else {
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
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

  function playPickup() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const notes = [392, 523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.055;
      const dur = 0.28;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(shaper);
      osc.start(start);
      osc.stop(start + dur + 0.02);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    });
  }

  function playChestOpen() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.22;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.linearRampToValueAtTime(240, now + 0.1);
    osc.frequency.exponentialRampToValueAtTime(115, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.03);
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

  function playInteract() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.08);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  function playAmbushRise() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.65;

    // Yerden doğma uğultusu + kemik tıkırtısı
    const rumble = ctx.createOscillator();
    rumble.type = 'triangle';
    rumble.frequency.setValueAtTime(88, now);
    rumble.frequency.exponentialRampToValueAtTime(42, now + dur);

    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.001, now);
    rGain.gain.linearRampToValueAtTime(0.42, now + 0.12);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    rumble.connect(rGain);
    rGain.connect(shaper);
    rumble.start(now);
    rumble.stop(now + dur + 0.02);
    rumble.onended = () => {
      rumble.disconnect();
      rGain.disconnect();
    };

    for (let k = 0; k < 3; k++) {
      const start = now + k * 0.14;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100 + k * 240, start);
      filter.Q.value = 3.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.08);
      src.connect(filter);
      filter.connect(g);
      g.connect(masterGain);
      src.start(start);
      src.stop(start + 0.1);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      };
    }
  }

  function playGateOpen() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.58;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.linearRampToValueAtTime(62, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.03);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  function playFogSeal() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = 0.68;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(196, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.03);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  function playBossTelegraph(shape = 'cone') {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = shape === 'line' ? 0.34 : 0.28;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(shape === 'line' ? 210 : 185, now);
    osc.frequency.exponentialRampToValueAtTime(shape === 'line' ? 420 : 340, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, now);
    filter.Q.setValueAtTime(2.6, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.03);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  function playBossStrike(shape = 'cone', comboHit = 1) {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const dur = shape === 'line' ? 0.26 : 0.19;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = shape === 'line' ? 240 : comboHit === 2 ? 215 : 190;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(shape === 'line' ? 1450 : 1150, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.03);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  function playBossDefeat() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const notes = [220, 293.66, 369.99, 440, 587.33];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.12;
      const dur = 0.78;
      const osc = ctx.createOscillator();
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.25, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(start + dur + 0.03);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    });
  }

  return {
    unlock,
    playHeavyCharge,
    playSwing,
    playHit,
    playDummyDefeat,
    playRoll,
    playEvade,
    playStaminaEmpty,
    playPlayerHurt,
    playPlayerDeath,
    playCheckpoint,
    playEnemySwing,
    playShieldBlock,
    playShieldBreak,
    playLockOn,
    playPickup,
    playChestOpen,
    playInteract,
    playAmbushRise,
    playGateOpen,
    playFogSeal,
    playBossTelegraph,
    playBossStrike,
    playBossDefeat,
  };
}

// Minimal arayüz katmanı:
// - Sol üstte kamera açısı (56° / 64°) değiştirme butonu
// - Sol üstte açılıp kapanabilir FPS göstergesi
// - Sol tarafta dokunulan yerde beliren sanal joystick görseli
// Sağ taraf bilerek tamamen boş bırakılmıştır.

export function createHud({
  config,
  initialAngleDeg,
  onToggleCameraAngle,
}) {
  const angleBtn = document.getElementById('btn-camera-angle');
  const angleValueEl = document.getElementById('camera-angle-value');
  const fpsBtn = document.getElementById('btn-fps-toggle');
  const fpsValueEl = document.getElementById('fps-value');
  const joystickLayer = document.getElementById('joystick-layer');
  const joystickBase = document.getElementById('joystick-base');
  const joystickKnob = document.getElementById('joystick-knob');

  joystickLayer.style.setProperty('--joy-radius', `${config.controls.joystickMaxRadius}px`);

  let fpsVisible = Boolean(config.hud.fpsVisibleByDefault);
  let frameCount = 0;
  let lastFpsSampleTime = performance.now();
  let lastDisplayedFps = null;
  let currentFps = 0;
  let lastJoyActive = false;

  function blockCanvasTouch(event) {
    event.stopPropagation();
  }

  for (const el of [angleBtn, fpsBtn]) {
    el.addEventListener('pointerdown', blockCanvasTouch);
    el.addEventListener('touchstart', blockCanvasTouch, { passive: true });
  }

  function setCameraAngle(angleDeg) {
    angleValueEl.textContent = `${Math.round(angleDeg)}°`;
  }

  function applyFpsVisibility() {
    fpsBtn.setAttribute('aria-pressed', fpsVisible ? 'true' : 'false');
    fpsBtn.classList.toggle('is-off', !fpsVisible);
    fpsValueEl.hidden = !fpsVisible;
  }

  angleBtn.addEventListener('click', () => {
    const nextAngle = onToggleCameraAngle?.();
    if (typeof nextAngle === 'number') {
      setCameraAngle(nextAngle);
    }
  });

  fpsBtn.addEventListener('click', () => {
    fpsVisible = !fpsVisible;
    applyFpsVisibility();
  });

  function updateFps(nowMs) {
    frameCount += 1;
    const elapsed = nowMs - lastFpsSampleTime;
    if (elapsed < config.hud.fpsSampleWindowMs) {
      return;
    }

    const measured = Math.round((frameCount * 1000) / Math.max(elapsed, 1));
    currentFps = measured;
    frameCount = 0;
    lastFpsSampleTime = nowMs;

    if (fpsVisible && measured !== lastDisplayedFps) {
      lastDisplayedFps = measured;
      fpsValueEl.textContent = String(measured);
    }
  }

  function updateJoystick(state) {
    if (state.active) {
      if (!lastJoyActive) {
        joystickLayer.classList.add('is-active');
        lastJoyActive = true;
      }
      joystickBase.style.transform = `translate3d(${state.originX}px, ${state.originY}px, 0)`;
      joystickKnob.style.transform = `translate3d(${state.knobX}px, ${state.knobY}px, 0)`;
    } else if (lastJoyActive) {
      joystickLayer.classList.remove('is-active');
      lastJoyActive = false;
    }
  }

  function getFpsState() {
    return {
      visible: fpsVisible,
      fps: currentFps,
    };
  }

  setCameraAngle(initialAngleDeg);
  applyFpsVisibility();

  return {
    setCameraAngle,
    updateFps,
    updateJoystick,
    getFpsState,
  };
}

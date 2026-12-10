import { Vector3 } from '../../vendor/three/three.module.js';

// Minimal arayüz katmanı:
// - Sol üstte kamera açısı (56° / 64°) değiştirme butonu, FPS göstergesi ve stamina barı
// - Sol tarafta dokunulan yerde beliren sanal joystick görseli
// - Uçan hasar sayıları

export function createHud({
  config,
  initialAngleDeg,
  onToggleCameraAngle,
}) {
  const angleBtn = document.getElementById('btn-camera-angle');
  const angleValueEl = document.getElementById('camera-angle-value');
  const fpsBtn = document.getElementById('btn-fps-toggle');
  const fpsValueEl = document.getElementById('fps-value');
  const staminaFillEl = document.getElementById('stamina-fill');
  const damageLayerEl = document.getElementById('floating-damage-layer');
  const joystickLayer = document.getElementById('joystick-layer');
  const joystickBase = document.getElementById('joystick-base');
  const joystickKnob = document.getElementById('joystick-knob');

  const projVec = new Vector3();
  let lastStaminaRatio = -1;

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

  function updateStamina(staminaState) {
    if (!staminaFillEl || !staminaState) return;
    const ratio = Math.max(0, Math.min(1, staminaState.current / Math.max(1, staminaState.max)));
    if (Math.abs(ratio - lastStaminaRatio) > 0.002) {
      lastStaminaRatio = ratio;
      staminaFillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
      staminaFillEl.classList.toggle('is-low', ratio < 0.25);
    }
  }

  function spawnDamageNumbers(hits, camera) {
    if (!damageLayerEl || !hits || hits.length === 0) return;
    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const hit of hits) {
      projVec.set(hit.x, hit.y, hit.z).project(camera);
      if (projVec.z > 1) continue;

      const screenX = (projVec.x * 0.5 + 0.5) * w + (Math.random() * 18 - 9);
      const screenY = (-projVec.y * 0.5 + 0.5) * h - 10;

      const el = document.createElement('span');
      el.className = hit.kind === 'heavy' ? 'dmg-float is-heavy' : 'dmg-float';
      el.textContent = `-${hit.damage}`;
      el.style.setProperty('--dx', `${Math.round(screenX)}px`);
      el.style.setProperty('--dy', `${Math.round(screenY)}px`);
      el.addEventListener('animationend', () => el.remove(), { once: true });
      damageLayerEl.appendChild(el);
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
    updateStamina,
    spawnDamageNumbers,
    getFpsState,
  };
}

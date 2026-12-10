// Arayüz katmanı:
// - Sol üst: kamera açısı (56° / 64°), açılıp kapanabilir FPS göstergesi ve Stamina barı
// - Sol yarı: dokunulan yerde beliren sanal joystick
// - Sağ alt: Saldırı, Ağır, Yuvarlan dokunmatik butonları (çoklu dokunma uyumlu)
// - Dünya üstü katman: kukla can barları ve uçan hasar sayıları

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

export function createHud({
  config,
  initialAngleDeg,
  onToggleCameraAngle,
  onCombatAction,
  onUserGesture,
}) {
  const angleBtn = document.getElementById('btn-camera-angle');
  const angleValueEl = document.getElementById('camera-angle-value');
  const fpsBtn = document.getElementById('btn-fps-toggle');
  const fpsValueEl = document.getElementById('fps-value');

  const staminaWrap = document.getElementById('stamina-wrap');
  const staminaValueEl = document.getElementById('stamina-value');
  const staminaFillEl = document.getElementById('stamina-fill');
  const staminaTrailEl = document.getElementById('stamina-trail');

  const joystickLayer = document.getElementById('joystick-layer');
  const joystickBase = document.getElementById('joystick-base');
  const joystickKnob = document.getElementById('joystick-knob');

  const worldOverlay = document.getElementById('world-overlay');

  const lightBtn = document.getElementById('btn-attack-light');
  const heavyBtn = document.getElementById('btn-attack-heavy');
  const rollBtn = document.getElementById('btn-roll');

  joystickLayer.style.setProperty('--joy-radius', `${config.controls.joystickMaxRadius}px`);

  let fpsVisible = Boolean(config.hud.fpsVisibleByDefault);
  let frameCount = 0;
  let lastFpsSampleTime = performance.now();
  let lastDisplayedFps = null;
  let currentFps = 0;
  let lastJoyActive = false;

  let staminaTrailRatio = 1;
  let lastDisplayedStamina = null;

  const dummyBarPool = [];
  const damageFloatPool = [];

  function blockCanvasTouch(event) {
    event.stopPropagation();
  }

  for (const el of [angleBtn, fpsBtn]) {
    el.addEventListener('pointerdown', (e) => {
      blockCanvasTouch(e);
      onUserGesture?.();
    });
    el.addEventListener('touchstart', blockCanvasTouch, { passive: true });
  }

  function bindCombatButton(btn, actionType) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.blur();
      btn.classList.add('is-pressed');
      onUserGesture?.();
      onCombatAction?.(actionType);
    });

    btn.addEventListener('touchstart', (e) => {
      e.stopPropagation();
    }, { passive: true });

    const releasePressed = (e) => {
      e.stopPropagation();
      btn.classList.remove('is-pressed');
    };
    btn.addEventListener('pointerup', releasePressed);
    btn.addEventListener('pointercancel', releasePressed);
    btn.addEventListener('pointerleave', releasePressed);

    // Klavye/ekran okuyucu erişilebilirliği (yalnızca işaretçi tıklaması dışı)
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.blur();
      if (e.detail === 0) {
        onUserGesture?.();
        onCombatAction?.(actionType);
      }
    });
  }

  bindCombatButton(lightBtn, 'light');
  bindCombatButton(heavyBtn, 'heavy');
  bindCombatButton(rollBtn, 'roll');

  function setCameraAngle(angleDeg) {
    angleValueEl.textContent = `${Math.round(angleDeg)}°`;
  }

  function applyFpsVisibility() {
    fpsBtn.setAttribute('aria-pressed', fpsVisible ? 'true' : 'false');
    fpsBtn.classList.toggle('is-off', !fpsVisible);
    fpsValueEl.hidden = !fpsVisible;
  }

  angleBtn.addEventListener('click', () => {
    angleBtn.blur();
    const nextAngle = onToggleCameraAngle?.();
    if (typeof nextAngle === 'number') {
      setCameraAngle(nextAngle);
    }
  });

  fpsBtn.addEventListener('click', () => {
    fpsBtn.blur();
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

  function updateStamina(staminaState, combatState, cfg, rawDt) {
    const ratio = clamp(staminaState.current / Math.max(staminaState.max, 1), 0, 1);
    if (ratio < staminaTrailRatio) {
      staminaTrailRatio = Math.max(ratio, staminaTrailRatio - rawDt * 0.9);
    } else {
      staminaTrailRatio = ratio;
    }

    staminaFillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    staminaTrailEl.style.transform = `scaleX(${staminaTrailRatio.toFixed(4)})`;

    const intVal = Math.round(staminaState.current);
    if (intVal !== lastDisplayedStamina) {
      lastDisplayedStamina = intVal;
      staminaValueEl.textContent = String(intVal);
    }

    staminaWrap.classList.toggle('is-low-flash', staminaState.lowFlashTimer > 0);

    const isRolling = combatState.action.type === 'roll';
    lightBtn.classList.toggle('is-insufficient', staminaState.current < cfg.combat.light.staminaCost);
    heavyBtn.classList.toggle('is-insufficient', staminaState.current < cfg.combat.heavy.staminaCost);
    rollBtn.classList.toggle('is-insufficient', staminaState.current < cfg.combat.roll.staminaCost);

    lightBtn.classList.toggle('is-locked', isRolling);
    heavyBtn.classList.toggle('is-locked', isRolling);
    rollBtn.classList.toggle('is-locked', isRolling);
  }

  function ensureDummyBar(index) {
    if (dummyBarPool[index]) return dummyBarPool[index];

    const root = document.createElement('div');
    root.className = 'dummy-hp-bar';
    root.style.display = 'none';

    const lag = document.createElement('div');
    lag.className = 'dummy-hp-lag';
    const fill = document.createElement('div');
    fill.className = 'dummy-hp-fill';

    root.appendChild(lag);
    root.appendChild(fill);
    worldOverlay.appendChild(root);

    const entry = { root, lag, fill, lagRatio: 1 };
    dummyBarPool[index] = entry;
    return entry;
  }

  function spawnDamageNumber(worldX, worldY, worldZ, amount, isHeavy = false) {
    let item = damageFloatPool.find((f) => !f.active);
    if (!item) {
      const el = document.createElement('div');
      el.className = 'damage-float';
      worldOverlay.appendChild(el);
      item = {
        el,
        active: false,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        elapsed: 0,
        duration: 0.78,
        driftX: 0,
      };
      damageFloatPool.push(item);
    }

    item.active = true;
    item.worldX = worldX + (Math.random() - 0.5) * 2.4;
    item.worldY = worldY;
    item.worldZ = worldZ;
    item.elapsed = 0;
    item.duration = isHeavy ? 0.92 : 0.76;
    item.driftX = (Math.random() - 0.5) * 18;
    item.el.textContent = String(amount);
    item.el.classList.toggle('is-heavy', Boolean(isHeavy));
    item.el.style.display = 'block';
  }

  const _projOut = { x: 0, y: 0, visible: false };

  function updateWorldOverlay(dummies, projectFn, viewW, viewH, rawDt) {
    for (let i = 0; i < dummies.length; i++) {
      const d = dummies[i];
      const bar = ensureDummyBar(i);

      if (!d.alive) {
        bar.root.style.display = 'none';
        bar.lagRatio = 1;
        continue;
      }

      const hpRatio = clamp(d.hp / Math.max(d.maxHp, 1), 0, 1);
      if (hpRatio < bar.lagRatio) {
        bar.lagRatio = Math.max(hpRatio, bar.lagRatio - rawDt * 1.15);
      } else {
        bar.lagRatio = hpRatio;
      }

      projectFn(d.x, d.height + 3.8, d.z, _projOut);
      if (!_projOut.visible) {
        bar.root.style.display = 'none';
        continue;
      }

      bar.root.style.display = 'block';
      bar.root.style.transform = `translate3d(${_projOut.x.toFixed(1)}px, ${_projOut.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      bar.fill.style.transform = `scaleX(${hpRatio.toFixed(4)})`;
      bar.lag.style.transform = `scaleX(${bar.lagRatio.toFixed(4)})`;
    }

    for (let i = 0; i < damageFloatPool.length; i++) {
      const f = damageFloatPool[i];
      if (!f.active) continue;

      f.elapsed += rawDt;
      if (f.elapsed >= f.duration) {
        f.active = false;
        f.el.style.display = 'none';
        continue;
      }

      const t = f.elapsed / f.duration;
      const worldRiseY = f.worldY + t * 9.5;
      projectFn(f.worldX, worldRiseY, f.worldZ, _projOut);
      if (!_projOut.visible) {
        f.el.style.display = 'none';
        continue;
      }

      const screenX = _projOut.x + f.driftX * t;
      const screenY = _projOut.y - 26 * t;
      const pop = t < 0.14 ? 0.78 + (t / 0.14) * 0.42 : 1.2 - Math.min(t - 0.14, 0.2) * 1.0;
      const opacity = t > 0.6 ? Math.max(0, 1 - (t - 0.6) / 0.4) : 1;

      f.el.style.display = 'block';
      f.el.style.opacity = opacity.toFixed(3);
      f.el.style.transform = `translate3d(${screenX.toFixed(1)}px, ${screenY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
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
    spawnDamageNumber,
    updateWorldOverlay,
    getFpsState,
  };
}

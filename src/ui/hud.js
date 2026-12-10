import { BOSS_STATE_LABELS } from '../game/bossLogic.js';
import { ENEMY_STATE_LABELS } from '../game/enemyLogic.js';

// Arayüz katmanı:
// - Sol üst: kamera açısı (56° / 64° / 45°), FPS göstergesi, Hata Ayıklama (F1) butonu, Can ve Stamina barları
// - Sol yarı: sanal joystick
// - Sağ alt: Saldırı, Ağır, Yuvarlan dokunmatik butonları
// - Dünya üstü katman: kukla can barları, hasar almış düşman can barları, debug durum etiketleri ve uçan hasar sayıları

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

export function createHud({
  config,
  initialAngleDeg,
  initialDebugMode = false,
  initialMapVisible = false,
  onToggleCameraAngle,
  onToggleDebug,
  onToggleMap,
  onCombatAction,
  onInteract,
  onToggleLockOn,
  onSwitchLockTarget,
  onUserGesture,
}) {
  const angleBtn = document.getElementById('btn-camera-angle');
  const angleValueEl = document.getElementById('camera-angle-value');
  const fpsBtn = document.getElementById('btn-fps-toggle');
  const fpsValueEl = document.getElementById('fps-value');
  const debugBtn = document.getElementById('btn-debug-toggle');
  const mapBtn = document.getElementById('btn-map-toggle');

  const hpWrap = document.getElementById('hp-wrap');
  const hpValueEl = document.getElementById('hp-value');
  const hpFillEl = document.getElementById('hp-fill');
  const hpTrailEl = document.getElementById('hp-trail');

  const staminaWrap = document.getElementById('stamina-wrap');
  const staminaValueEl = document.getElementById('stamina-value');
  const staminaFillEl = document.getElementById('stamina-fill');
  const staminaTrailEl = document.getElementById('stamina-trail');

  const joystickLayer = document.getElementById('joystick-layer');
  const joystickBase = document.getElementById('joystick-base');
  const joystickKnob = document.getElementById('joystick-knob');

  const worldOverlay = document.getElementById('world-overlay');
  const damageVignette = document.getElementById('damage-vignette');
  const deathFade = document.getElementById('death-fade');

  const lightBtn = document.getElementById('btn-attack-light');
  const heavyBtn = document.getElementById('btn-attack-heavy');
  const rollBtn = document.getElementById('btn-roll');
  const interactBtn = document.getElementById('btn-interact');
  const lockBtn = document.getElementById('btn-lock-on');
  const switchBtn = document.getElementById('btn-lock-switch');

  const bossHpPanel = document.getElementById('boss-hp-panel');
  const bossNameEl = document.getElementById('boss-name-label');
  const bossGuardsBadgeEl = document.getElementById('boss-guards-badge');
  const bossHpValueEl = document.getElementById('boss-hp-value');
  const bossHpFillEl = document.getElementById('boss-hp-fill');
  const bossHpTrailEl = document.getElementById('boss-hp-trail');

  const lockReticle = document.createElement('div');
  lockReticle.className = 'lock-reticle';
  lockReticle.style.display = 'none';
  const lockDiamond = document.createElement('div');
  lockDiamond.className = 'lock-reticle-diamond';
  const lockTag = document.createElement('div');
  lockTag.className = 'lock-reticle-tag';
  lockReticle.appendChild(lockDiamond);
  lockReticle.appendChild(lockTag);
  worldOverlay.appendChild(lockReticle);

  const interactPrompt = document.createElement('div');
  interactPrompt.className = 'interact-prompt';
  interactPrompt.style.display = 'none';
  worldOverlay.appendChild(interactPrompt);

  const bossDebugLabel = document.createElement('div');
  bossDebugLabel.className = 'enemy-debug-label';
  bossDebugLabel.style.display = 'none';
  worldOverlay.appendChild(bossDebugLabel);

  joystickLayer.style.setProperty('--joy-radius', `${config.controls.joystickMaxRadius}px`);

  let fpsVisible = Boolean(config.hud.fpsVisibleByDefault);
  let frameCount = 0;
  let lastFpsSampleTime = performance.now();
  let lastDisplayedFps = null;
  let currentFps = 0;
  let lastJoyActive = false;

  const statusToast = document.getElementById('status-toast');
  const comboDots = [
    document.getElementById('combo-dot-1'),
    document.getElementById('combo-dot-2'),
    document.getElementById('combo-dot-3'),
  ];

  let lightButtonHeld = false;
  let toastTimer = 0;

  let hpTrailRatio = 1;
  let lastDisplayedHp = null;
  let staminaTrailRatio = 1;
  let lastDisplayedStamina = null;
  let bossTrailRatio = 1;
  let lastBossHpText = '';
  let bossPanelVisible = false;

  const dummyBarPool = [];
  const enemyBarPool = [];
  const enemyLabelPool = [];
  const damageFloatPool = [];

  function blockCanvasTouch(event) {
    event.stopPropagation();
  }

  for (const el of [angleBtn, fpsBtn, debugBtn, mapBtn]) {
    if (!el) continue;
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
      if (actionType === 'light') lightButtonHeld = true;
      onUserGesture?.();
      onCombatAction?.(actionType);
    });

    btn.addEventListener('touchstart', (e) => {
      e.stopPropagation();
    }, { passive: true });

    const releasePressed = (e) => {
      e.stopPropagation();
      btn.classList.remove('is-pressed');
      if (actionType === 'light') lightButtonHeld = false;
    };
    btn.addEventListener('pointerup', releasePressed);
    btn.addEventListener('pointercancel', releasePressed);
    btn.addEventListener('pointerleave', releasePressed);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.blur();
      if (e.detail === 0) {
        onUserGesture?.();
        onCombatAction?.(actionType);
      }
    });
  }

  function bindActionTapButton(btn, callback) {
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.blur();
      btn.classList.add('is-pressed');
      onUserGesture?.();
      callback?.();
    });

    btn.addEventListener('touchstart', (e) => {
      e.stopPropagation();
    }, { passive: true });

    const release = (e) => {
      e.stopPropagation();
      btn.classList.remove('is-pressed');
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.blur();
      if (e.detail === 0) {
        onUserGesture?.();
        callback?.();
      }
    });
  }

  window.addEventListener('blur', () => {
    lightButtonHeld = false;
  });

  bindCombatButton(lightBtn, 'light');
  bindCombatButton(heavyBtn, 'heavy');
  bindCombatButton(rollBtn, 'roll');
  bindActionTapButton(interactBtn, onInteract);
  bindActionTapButton(lockBtn, onToggleLockOn);
  bindActionTapButton(switchBtn, onSwitchLockTarget);

  function setCameraAngle(angleDeg) {
    angleValueEl.textContent = `${Math.round(angleDeg)}°`;
  }

  function setDebugMode(enabled) {
    const active = Boolean(enabled);
    debugBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    debugBtn.classList.toggle('is-active', active);
  }

  function setMapMode(enabled) {
    if (!mapBtn) return;
    const active = Boolean(enabled);
    mapBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    mapBtn.classList.toggle('is-active', active);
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

  debugBtn.addEventListener('click', () => {
    debugBtn.blur();
    const nextState = onToggleDebug?.();
    if (typeof nextState === 'boolean') {
      setDebugMode(nextState);
    }
  });

  if (mapBtn) {
    mapBtn.addEventListener('click', () => {
      mapBtn.blur();
      const nextState = onToggleMap?.();
      if (typeof nextState === 'boolean') {
        setMapMode(nextState);
      }
    });
  }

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

  function updatePlayerHealth(playerState, cfg, rawDt) {
    const ratio = clamp(playerState.hp / Math.max(playerState.maxHp, 1), 0, 1);
    if (ratio < hpTrailRatio) {
      hpTrailRatio = Math.max(ratio, hpTrailRatio - rawDt * 0.75);
    } else {
      hpTrailRatio = ratio;
    }

    hpFillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    hpTrailEl.style.transform = `scaleX(${hpTrailRatio.toFixed(4)})`;

    const intVal = Math.ceil(playerState.hp);
    if (intVal !== lastDisplayedHp) {
      lastDisplayedHp = intVal;
      hpValueEl.textContent = String(intVal);
    }

    hpWrap.classList.toggle('is-hurt-flash', playerState.hitFlashTimer > 0);

    // Kırmızı hasar vinyeti
    const flashMax = Math.max(cfg.combat.playerHealth.hitFlashDurationMs / 1000, 1e-4);
    const vigOpacity = clamp(playerState.hitFlashTimer / flashMax, 0, 1) * 0.9;
    damageVignette.style.opacity = vigOpacity.toFixed(3);

    // Ölümde 1 saniyede kararma, doğunca açılma
    if (playerState.dead) {
      const fadeDur = Math.max(cfg.combat.death.fadeDurationMs / 1000, 1e-4);
      const t = clamp(playerState.deathTimer / fadeDur, 0, 1);
      deathFade.style.opacity = t.toFixed(3);
    } else if (playerState.respawnFadeInTimer > 0) {
      const inDur = Math.max(cfg.combat.death.respawnFadeInMs / 1000, 1e-4);
      const t = clamp(playerState.respawnFadeInTimer / inDur, 0, 1);
      deathFade.style.opacity = t.toFixed(3);
    } else {
      deathFade.style.opacity = '0';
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
    const isDead = combatState.player.dead;
    const isUnarmed = !combatState.player.hasWeapon;
    if (isUnarmed) lightButtonHeld = false;

    lightBtn.classList.toggle('is-unarmed-hidden', isUnarmed);
    heavyBtn.classList.toggle('is-unarmed-hidden', isUnarmed);

    lightBtn.classList.toggle('is-insufficient', staminaState.current < cfg.combat.light.staminaCost);
    heavyBtn.classList.toggle('is-insufficient', staminaState.current < cfg.combat.heavy.staminaCost);
    rollBtn.classList.toggle('is-insufficient', staminaState.current < cfg.combat.roll.staminaCost);

    lightBtn.classList.toggle('is-locked', isRolling || isDead || isUnarmed);
    heavyBtn.classList.toggle('is-locked', isRolling || isDead || isUnarmed);
    rollBtn.classList.toggle('is-locked', isRolling || isDead);
  }

  function createHpBarElement(className) {
    const root = document.createElement('div');
    root.className = className;
    root.style.display = 'none';

    const lag = document.createElement('div');
    lag.className = 'dummy-hp-lag';
    const fill = document.createElement('div');
    fill.className = 'dummy-hp-fill';

    root.appendChild(lag);
    root.appendChild(fill);
    worldOverlay.appendChild(root);

    return { root, lag, fill, lagRatio: 1 };
  }

  function ensureDummyBar(index) {
    if (!dummyBarPool[index]) {
      dummyBarPool[index] = createHpBarElement('dummy-hp-bar');
    }
    return dummyBarPool[index];
  }

  function ensureEnemyBar(index) {
    if (!enemyBarPool[index]) {
      enemyBarPool[index] = createHpBarElement('enemy-hp-bar');
    }
    return enemyBarPool[index];
  }

  function ensureEnemyDebugLabel(index) {
    if (!enemyLabelPool[index]) {
      const el = document.createElement('div');
      el.className = 'enemy-debug-label';
      el.style.display = 'none';
      worldOverlay.appendChild(el);
      enemyLabelPool[index] = el;
    }
    return enemyLabelPool[index];
  }

  function spawnDamageNumber(worldX, worldY, worldZ, amount, variant = false) {
    const mode = typeof variant === 'string' ? variant : (variant ? 'heavy' : 'normal');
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
    item.duration = mode === 'heavy' || mode === 'shieldBreak' ? 0.92 : (mode === 'blocked' ? 0.62 : 0.76);
    item.driftX = (Math.random() - 0.5) * 18;
    item.el.textContent = mode === 'shieldBreak' ? `${amount}!` : String(amount);
    item.el.classList.toggle('is-heavy', mode === 'heavy');
    item.el.classList.toggle('is-blocked', mode === 'blocked');
    item.el.classList.toggle('is-shield-break', mode === 'shieldBreak');
    item.el.style.display = 'block';
  }

  const _projOut = { x: 0, y: 0, visible: false };

  function updateBossHealth(bossState, rawDt) {
    const boss = bossState?.boss;
    const arena = bossState?.arena;
    const shouldShow = Boolean(boss && boss.alive && (arena?.locked || boss.hasTakenDamage));

    if (bossHpPanel && shouldShow !== bossPanelVisible) {
      bossPanelVisible = shouldShow;
      bossHpPanel.classList.toggle('is-visible', shouldShow);
      bossHpPanel.setAttribute('aria-hidden', shouldShow ? 'false' : 'true');
    }

    if (!boss || !shouldShow) {
      if (boss && boss.alive && boss.hp >= boss.maxHp) bossTrailRatio = 1;
      return;
    }

    const ratio = clamp(boss.hp / Math.max(boss.maxHp, 1), 0, 1);
    if (ratio < bossTrailRatio) {
      bossTrailRatio = Math.max(ratio, bossTrailRatio - rawDt * 0.65);
    } else {
      bossTrailRatio = ratio;
    }

    if (bossNameEl) {
      const displayName = boss.name || 'Havari Lordu';
      if (bossNameEl.textContent !== displayName) bossNameEl.textContent = displayName;
    }
    if (bossGuardsBadgeEl) {
      const aliveG = boss.aliveGuardsCount ?? 0;
      const totalG = boss.totalGuardsCount ?? 0;
      if (totalG > 0) {
        bossGuardsBadgeEl.style.display = 'inline-block';
        const badgeText = aliveG > 0 ? `Asker: ${aliveG}/${totalG}` : 'Koruma Kalktı';
        if (bossGuardsBadgeEl.textContent !== badgeText) {
          bossGuardsBadgeEl.textContent = badgeText;
        }
        bossGuardsBadgeEl.classList.toggle('is-open', aliveG === 0);
      } else {
        bossGuardsBadgeEl.style.display = 'none';
      }
    }
    if (bossHpFillEl) bossHpFillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    if (bossHpTrailEl) bossHpTrailEl.style.transform = `scaleX(${bossTrailRatio.toFixed(4)})`;

    const hpText = `${Math.ceil(boss.hp)} / ${boss.maxHp}`;
    if (bossHpValueEl && hpText !== lastBossHpText) {
      lastBossHpText = hpText;
      bossHpValueEl.textContent = hpText;
    }
  }

  function updateWorldOverlay(
    dummies,
    enemies,
    debugMode,
    projectFn,
    viewW,
    viewH,
    rawDt,
    lockedEnemyId = null,
    interactables = [],
    nearestInteractableId = null,
    bossState = null
  ) {
    // 1. Test kuklaları can barları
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

    // 2. Düşman can barları, hata ayıklama etiketleri ve odaklanma hedef nişangâhı
    let lockedEnemy = null;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const bar = ensureEnemyBar(i);
      const dbgLabel = ensureEnemyDebugLabel(i);

      if (lockedEnemyId && e.id === lockedEnemyId && e.alive && !e.sleeping && e.state !== 'dormant') {
        lockedEnemy = e;
      }

      const showBar = !e.sleeping && e.alive && e.state !== 'dormant' && e.state !== 'emerging' && e.hasTakenDamage && e.hp < e.maxHp;
      const showDbg = Boolean(debugMode && (e.alive || e.state === 'dying') && e.state !== 'dormant');

      if (!showBar && !showDbg) {
        bar.root.style.display = 'none';
        if (!e.alive || !e.hasTakenDamage) bar.lagRatio = 1;
        dbgLabel.style.display = 'none';
        continue;
      }

      projectFn(e.x, (e.y || 0) + e.height + 3.6, e.z, _projOut);

      if (showBar && _projOut.visible) {
        const hpRatio = clamp(e.hp / Math.max(e.maxHp, 1), 0, 1);
        if (hpRatio < bar.lagRatio) {
          bar.lagRatio = Math.max(hpRatio, bar.lagRatio - rawDt * 1.15);
        } else {
          bar.lagRatio = hpRatio;
        }
        bar.root.style.display = 'block';
        bar.root.style.transform = `translate3d(${_projOut.x.toFixed(1)}px, ${_projOut.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        bar.fill.style.transform = `scaleX(${hpRatio.toFixed(4)})`;
        bar.lag.style.transform = `scaleX(${bar.lagRatio.toFixed(4)})`;
      } else {
        bar.root.style.display = 'none';
        if (!e.alive || !e.hasTakenDamage) bar.lagRatio = 1;
      }

      if (showDbg && _projOut.visible) {
        const yOffset = showBar ? -12 : -2;
        let labelText;
        if (e.sleeping) {
          labelText = `${e.name} · Uyuyor`;
        } else {
          const shieldTag = e.hasShield ? (e.shieldBroken ? ' [Kırık]' : ' [Kalkan]') : '';
          const slotTag = e.hasAttackToken ? ' ★' : '';
          const stateText = ENEMY_STATE_LABELS[e.state] || e.state;
          labelText = `${e.name}${shieldTag} · ${stateText}${slotTag}`;
        }
        if (dbgLabel.textContent !== labelText) {
          dbgLabel.textContent = labelText;
        }
        dbgLabel.style.display = 'block';
        dbgLabel.style.transform = `translate3d(${_projOut.x.toFixed(1)}px, ${(_projOut.y + yOffset).toFixed(1)}px, 0) translate(-50%, -100%)`;
      } else {
        dbgLabel.style.display = 'none';
      }
    }

    // Boss (Havari Lordu) odak kontrolü & F1 debug etiketi
    const boss = bossState?.boss || null;
    if (boss && boss.alive && lockedEnemyId && boss.id === lockedEnemyId) {
      lockedEnemy = boss;
    }
    if (boss && debugMode && (boss.alive || boss.state === 'dying')) {
      projectFn(boss.x, (boss.y || 0) + boss.height + 4.2, boss.z, _projOut);
      if (_projOut.visible) {
        const stateLabel = BOSS_STATE_LABELS[boss.state] || boss.state;
        const atkLabel = boss.currentAttackName || '-';
        const aliveG = boss.aliveGuardsCount ?? 0;
        const totalG = boss.totalGuardsCount ?? 0;
        const bText = `${boss.name} · ${stateLabel} · Saldırı: ${atkLabel} · Asker: ${aliveG}/${totalG} (${Math.ceil(boss.hp)}/${boss.maxHp})`;
        if (bossDebugLabel.textContent !== bText) bossDebugLabel.textContent = bText;
        bossDebugLabel.style.display = 'block';
        bossDebugLabel.style.transform = `translate3d(${_projOut.x.toFixed(1)}px, ${_projOut.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      } else {
        bossDebugLabel.style.display = 'none';
      }
    } else {
      bossDebugLabel.style.display = 'none';
    }

    // Odak butonu & hedef nişangâhı güncellemesi
    const hasLock = Boolean(lockedEnemy);
    if (lockBtn) {
      lockBtn.classList.toggle('is-locked-active', hasLock);
      lockBtn.setAttribute('aria-pressed', hasLock ? 'true' : 'false');
    }
    if (switchBtn) {
      switchBtn.classList.toggle('is-inactive', !hasLock);
    }

    if (lockedEnemy) {
      projectFn(lockedEnemy.x, (lockedEnemy.y || 0) + lockedEnemy.height * 0.56, lockedEnemy.z, _projOut);
      if (_projOut.visible) {
        const shieldNote = lockedEnemy.hasShield && !lockedEnemy.shieldBroken ? ' · Kalkanlı' : '';
        const tagText = `${lockedEnemy.name}${shieldNote}`;
        if (lockTag.textContent !== tagText) {
          lockTag.textContent = tagText;
        }
        lockReticle.style.display = 'flex';
        lockReticle.style.transform = `translate3d(${_projOut.x.toFixed(1)}px, ${_projOut.y.toFixed(1)}px, 0) translate(-50%, -12px)`;
      } else {
        lockReticle.style.display = 'none';
      }
    } else {
      lockReticle.style.display = 'none';
    }

    // Yakındaki etkileşim nesnesi: sağ alt Etkileşim butonu + nesne üstü ipucu
    let nearestItem = null;
    if (nearestInteractableId) {
      for (let i = 0; i < interactables.length; i++) {
        if (interactables[i].id === nearestInteractableId && !interactables[i].consumed) {
          nearestItem = interactables[i];
          break;
        }
      }
    }

    if (interactBtn) {
      interactBtn.classList.toggle('is-hidden', !nearestItem);
    }

    if (nearestItem) {
      projectFn(nearestItem.x, (nearestItem.y || 0) + nearestItem.promptY, nearestItem.z, _projOut);
      if (_projOut.visible) {
        const tip = `E · ${nearestItem.label}`;
        if (interactPrompt.textContent !== tip) {
          interactPrompt.textContent = tip;
        }
        interactPrompt.style.display = 'block';
        interactPrompt.style.transform = `translate3d(${_projOut.x.toFixed(1)}px, ${_projOut.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      } else {
        interactPrompt.style.display = 'none';
      }
    } else {
      interactPrompt.style.display = 'none';
    }

    // 3. Uçan hasar sayıları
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

  function showToast(text, variant = 'checkpoint', durationSec = 1.4) {
    if (!statusToast) return;
    statusToast.textContent = text;
    statusToast.classList.remove(
      'is-evade',
      'is-checkpoint',
      'is-shield-break',
      'is-lock',
      'is-pickup',
      'is-interact',
      'is-boss-victory'
    );
    if (variant) statusToast.classList.add(`is-${variant}`);
    statusToast.classList.add('is-visible');
    toastTimer = durationSec;
  }

  function updateComboDots(combatState, rawDt) {
    let lit = 0;
    if (combatState.action.type === 'light') {
      lit = combatState.action.comboIndex;
    } else if (combatState.comboWindowTimer > 0) {
      lit = combatState.comboNextIndex;
    }
    for (let i = 0; i < comboDots.length; i++) {
      comboDots[i]?.classList.toggle('is-lit', i < lit);
    }

    if (toastTimer > 0) {
      toastTimer = Math.max(0, toastTimer - rawDt);
      if (toastTimer === 0) {
        statusToast?.classList.remove('is-visible');
      }
    }
  }

  function isLightButtonHeld() {
    return lightButtonHeld;
  }

  function getFpsState() {
    return {
      visible: fpsVisible,
      fps: currentFps,
    };
  }

  setCameraAngle(initialAngleDeg);
  setDebugMode(initialDebugMode);
  setMapMode(initialMapVisible);
  applyFpsVisibility();

  return {
    setCameraAngle,
    setDebugMode,
    setMapMode,
    updateFps,
    updateJoystick,
    updatePlayerHealth,
    updateBossHealth,
    updateStamina,
    updateComboDots,
    showToast,
    isLightButtonHeld,
    spawnDamageNumber,
    updateWorldOverlay,
    getFpsState,
  };
}

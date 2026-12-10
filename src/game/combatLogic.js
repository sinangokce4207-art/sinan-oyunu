import {
  clampEntityToBounds,
  normalizeAngleDelta,
  resolveCircleAabbCollisions,
} from './worldLogic.js';

// Saf dövüş mantığı (DOM ve Three.js bağımlılığı içermez):
// - 3 vuruşluk hafif kombo + girdi tamponu
// - Ağır saldırı
// - 3 evreli saldırı (hazırlık / aktif / toparlanma), yay vuruş alanı, hedef başına tek vuruş
// - Hafif yardımcı nişan (25 birim, 60° koni)
// - Yuvarlanma (400 ms, 30 birim, ilk 250 ms dokunulmazlık, bitmeden saldırı yok)
// - Stamina (100 birim, 700 ms bekleme, 35/sn dolum)
// - 3 test kuklası (100 can, geri itilme, beyaz parlama, sallanma, 4 sn yeniden doğma)
// - Vuruş duraksaması (hit stop: hafif 50 ms, ağır 110 ms)

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function createDummies(config) {
  const { radius, height, maxHp, wobbleDurationMs, spawns } = config.combat.dummies;
  return spawns.map((sp) => ({
    id: sp.id,
    spawnX: sp.x,
    spawnZ: sp.z,
    x: sp.x,
    z: sp.z,
    radius,
    height,
    hp: maxHp,
    maxHp,
    alive: true,
    respawnTimer: 0,
    flashTimer: 0,
    wobbleTimer: 0,
    wobbleDuration: wobbleDurationMs / 1000,
    wobbleDirX: 0,
    wobbleDirZ: -1,
    wobbleIntensity: 1,
    kbVx: 0,
    kbVz: 0,
  }));
}

export function createCombatState(config) {
  return {
    stamina: {
      current: config.combat.stamina.max,
      max: config.combat.stamina.max,
      regenDelayTimer: 0,
      lowFlashTimer: 0,
    },
    action: {
      type: 'idle',          // 'idle' | 'light' | 'heavy' | 'roll'
      phase: 'none',         // 'none' | 'windup' | 'active' | 'recovery'
      phaseElapsed: 0,
      phaseDuration: 0,
      totalElapsed: 0,
      comboIndex: 0,         // 1 | 2 | 3
      swing: null,
      damage: 0,
      range: 0,
      arcAngleDeg: 0,
      knockback: 0,
      hitTargetIds: new Set(),
      aimTargetYaw: null,
      rollDirX: 0,
      rollDirZ: -1,
      isInvulnerable: false,
      invulnElapsed: 0,
    },
    comboNextIndex: 0,
    comboWindowTimer: 0,
    bufferedAction: null,    // { type, remainingSec }
    hitStopTimer: 0,
    trail: {
      active: false,
      isHeavy: false,
      startDeg: 0,
      endDeg: 0,
      tiltRad: 0,
      range: 14,
      progress: 0,
      fadeAlpha: 0,
      fadeTimer: 0,
      fadeDuration: 0.16,
    },
    dummies: createDummies(config),
  };
}

export function queueCombatAction(combatState, actionType, config) {
  if (actionType !== 'light' && actionType !== 'heavy' && actionType !== 'roll') {
    return false;
  }

  // Yuvarlanma bitmeden saldırı (veya yeni yuvarlanma) yapılamaz.
  if (combatState.action.type === 'roll') {
    return false;
  }

  combatState.bufferedAction = {
    type: actionType,
    remainingSec: config.combat.inputBufferMs / 1000,
  };
  return true;
}

function findAimAssistYaw(char, inputMove, dummies, config) {
  const hasInput = Math.hypot(inputMove.x || 0, inputMove.y || 0) > 0.15;
  let dirX = Math.sin(char.yaw);
  let dirZ = Math.cos(char.yaw);
  let baseYaw = char.yaw;

  if (hasInput) {
    const len = Math.hypot(inputMove.x, inputMove.y);
    dirX = inputMove.x / len;
    dirZ = -inputMove.y / len;
    baseYaw = Math.atan2(dirX, dirZ);
  }

  const maxRange = config.combat.aimAssist.range;
  const halfConeRad = (config.combat.aimAssist.coneAngleDeg * 0.5) * (Math.PI / 180);

  let bestDummy = null;
  let bestScore = Infinity;

  for (let i = 0; i < dummies.length; i++) {
    const d = dummies[i];
    if (!d.alive) continue;

    const dx = d.x - char.x;
    const dz = d.z - char.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange || dist < 1e-4) continue;

    const dot = clamp((dx * dirX + dz * dirZ) / dist, -1, 1);
    const angle = Math.acos(dot);
    if (angle > halfConeRad) continue;

    // Açıya öncelik veren hafif skor (yakın mesafe küçük eşitlik bozar)
    const score = angle + (dist / maxRange) * 0.15;
    if (score < bestScore) {
      bestScore = score;
      bestDummy = d;
    }
  }

  if (bestDummy) {
    const toTargetYaw = Math.atan2(bestDummy.x - char.x, bestDummy.z - char.z);
    const delta = normalizeAngleDelta(toTargetYaw - char.yaw);
    return char.yaw + delta * config.combat.aimAssist.turnStrength;
  }

  return hasInput ? baseYaw : null;
}

function getActionStaminaCost(type, config) {
  if (type === 'light') return config.combat.light.staminaCost;
  if (type === 'heavy') return config.combat.heavy.staminaCost;
  return config.combat.roll.staminaCost;
}

function tryStartAction(type, combatState, worldState, inputMove, config, events) {
  const cost = getActionStaminaCost(type, config);
  if (combatState.stamina.current < cost) {
    combatState.stamina.lowFlashTimer = 0.28;
    events.push({ type: 'staminaEmpty', action: type });
    return false;
  }

  combatState.stamina.current = Math.max(0, combatState.stamina.current - cost);
  combatState.stamina.regenDelayTimer = config.combat.stamina.regenDelayMs / 1000;

  const char = worldState.character;
  const act = combatState.action;

  if (type === 'roll') {
    const hasInput = Math.hypot(inputMove.x || 0, inputMove.y || 0) > 0.1;
    let dirX = Math.sin(char.yaw);
    let dirZ = Math.cos(char.yaw);
    if (hasInput) {
      const len = Math.hypot(inputMove.x, inputMove.y);
      dirX = inputMove.x / len;
      dirZ = -inputMove.y / len;
      char.yaw = Math.atan2(dirX, dirZ);
    }

    act.type = 'roll';
    act.phase = 'active';
    act.phaseElapsed = 0;
    act.phaseDuration = config.combat.roll.durationMs / 1000;
    act.totalElapsed = 0;
    act.comboIndex = 0;
    act.swing = null;
    act.hitTargetIds.clear();
    act.aimTargetYaw = null;
    act.rollDirX = dirX;
    act.rollDirZ = dirZ;
    act.isInvulnerable = true;
    act.invulnElapsed = 0;

    combatState.comboNextIndex = 0;
    combatState.comboWindowTimer = 0;

    events.push({ type: 'roll' });
    return true;
  }

  if (type === 'light') {
    const spec = config.combat.light;
    const idx = combatState.comboNextIndex % spec.comboCount;

    act.type = 'light';
    act.phase = 'windup';
    act.phaseElapsed = 0;
    act.phaseDuration = spec.windupMs / 1000;
    act.totalElapsed = 0;
    act.comboIndex = idx + 1;
    act.swing = spec.swings[idx];
    act.damage = spec.damage;
    act.range = spec.range;
    act.arcAngleDeg = spec.arcAngleDeg;
    act.knockback = spec.knockback;
    act.hitTargetIds.clear();
    act.aimTargetYaw = findAimAssistYaw(char, inputMove, combatState.dummies, config);
    act.isInvulnerable = false;
    act.invulnElapsed = 0;

    combatState.comboWindowTimer = 0;

    events.push({ type: 'windup', attackType: 'light', comboIndex: act.comboIndex });
    return true;
  }

  // heavy
  const spec = config.combat.heavy;
  act.type = 'heavy';
  act.phase = 'windup';
  act.phaseElapsed = 0;
  act.phaseDuration = spec.windupMs / 1000;
  act.totalElapsed = 0;
  act.comboIndex = 0;
  act.swing = spec.swing;
  act.damage = spec.damage;
  act.range = spec.range;
  act.arcAngleDeg = spec.arcAngleDeg;
  act.knockback = spec.knockback;
  act.hitTargetIds.clear();
  act.aimTargetYaw = findAimAssistYaw(char, inputMove, combatState.dummies, config);
  act.isInvulnerable = false;
  act.invulnElapsed = 0;

  combatState.comboNextIndex = 0;
  combatState.comboWindowTimer = 0;

  events.push({ type: 'windup', attackType: 'heavy', comboIndex: 0 });
  return true;
}

function beginTrail(combatState, act) {
  const t = combatState.trail;
  t.active = true;
  t.isHeavy = act.type === 'heavy';
  t.startDeg = act.swing.startDeg;
  t.endDeg = act.swing.endDeg;
  t.tiltRad = act.swing.tiltRad;
  t.range = act.range;
  t.progress = 0;
  t.fadeAlpha = 1;
  t.fadeTimer = t.fadeDuration;
}

function evaluateArcHits(combatState, worldState, config, events) {
  const act = combatState.action;
  const char = worldState.character;
  const dummies = combatState.dummies;

  const fx = Math.sin(char.yaw);
  const fz = Math.cos(char.yaw);
  const halfArcRad = (act.arcAngleDeg * 0.5) * (Math.PI / 180);

  for (let i = 0; i < dummies.length; i++) {
    const d = dummies[i];
    if (!d.alive || act.hitTargetIds.has(d.id)) continue;

    const dx = d.x - char.x;
    const dz = d.z - char.z;
    const dist = Math.hypot(dx, dz);

    if (dist > act.range + d.radius) continue;

    if (dist > 1e-4) {
      const dot = clamp((dx * fx + dz * fz) / dist, -1, 1);
      const angle = Math.acos(dot);
      const radiusAngPad = Math.asin(clamp((d.radius * 0.7) / Math.max(dist, d.radius), 0, 1));
      if (angle > halfArcRad + radiusAngPad) continue;
    }

    // Her savaş hareketi aynı hedefe en fazla bir kez vurur.
    act.hitTargetIds.add(d.id);
    d.hp = Math.max(0, d.hp - act.damage);

    const kx = dist > 1e-4 ? dx / dist : fx;
    const kz = dist > 1e-4 ? dz / dist : fz;

    const decay = config.combat.dummies.knockbackDecay;
    const initialSpeed = act.knockback * decay;
    d.kbVx += kx * initialSpeed;
    d.kbVz += kz * initialSpeed;

    d.flashTimer = config.combat.dummies.flashDurationMs / 1000;
    d.wobbleDuration = config.combat.dummies.wobbleDurationMs / 1000;
    d.wobbleTimer = d.wobbleDuration;
    d.wobbleDirX = kx;
    d.wobbleDirZ = kz;
    d.wobbleIntensity = act.type === 'heavy' ? 1.35 : 0.9;

    const isHeavy = act.type === 'heavy';
    const hitStopSec = (isHeavy ? config.combat.hitStop.heavyMs : config.combat.hitStop.lightMs) / 1000;
    combatState.hitStopTimer = Math.max(combatState.hitStopTimer, hitStopSec);

    events.push({
      type: 'hit',
      attackType: act.type,
      comboIndex: act.comboIndex,
      damage: act.damage,
      dummyId: d.id,
      x: d.x,
      y: d.height,
      z: d.z,
      dirX: kx,
      dirZ: kz,
      isHeavy,
    });

    if (d.hp <= 0) {
      d.alive = false;
      d.respawnTimer = config.combat.dummies.respawnDelayMs / 1000;
      d.kbVx = 0;
      d.kbVz = 0;
      events.push({ type: 'dummyDefeated', dummyId: d.id, x: d.x, z: d.z });
    }
  }
}

function updateDummies(dummies, worldState, simDt, config) {
  const decay = config.combat.dummies.knockbackDecay;

  for (let i = 0; i < dummies.length; i++) {
    const d = dummies[i];
    if (d.alive) {
      d.flashTimer = Math.max(0, d.flashTimer - simDt);
      d.wobbleTimer = Math.max(0, d.wobbleTimer - simDt);

      const kbSpeed = Math.hypot(d.kbVx, d.kbVz);
      if (kbSpeed > 0.05) {
        d.x += d.kbVx * simDt;
        d.z += d.kbVz * simDt;

        const damp = Math.exp(-decay * simDt);
        d.kbVx *= damp;
        d.kbVz *= damp;

        resolveCircleAabbCollisions(d, worldState.colliders);
        clampEntityToBounds(d, worldState);
      } else {
        d.kbVx = 0;
        d.kbVz = 0;
      }
    } else {
      d.respawnTimer = Math.max(0, d.respawnTimer - simDt);
      if (d.respawnTimer <= 0) {
        d.x = d.spawnX;
        d.z = d.spawnZ;
        d.hp = d.maxHp;
        d.alive = true;
        d.flashTimer = 0.08;
        d.wobbleTimer = 0;
        d.kbVx = 0;
        d.kbVz = 0;
      }
    }
  }
}

export function stepCombat(combatState, worldState, inputMove, rawDt, config) {
  const events = [];
  if (rawDt < 0) rawDt = 0;

  // Vuruş duraksaması (hit stop)
  let simDt = rawDt;
  if (combatState.hitStopTimer > 0) {
    combatState.hitStopTimer = Math.max(0, combatState.hitStopTimer - rawDt);
    simDt = rawDt * config.combat.hitStop.timeScale;
  }

  combatState.stamina.lowFlashTimer = Math.max(0, combatState.stamina.lowFlashTimer - rawDt);

  const act = combatState.action;

  // Tamponlanmış girdi boşta isek hemen başlatılır
  let consumedBufferThisStep = false;
  if (act.type === 'idle' && combatState.bufferedAction) {
    const req = combatState.bufferedAction;
    combatState.bufferedAction = null;
    consumedBufferThisStep = true;
    tryStartAction(req.type, combatState, worldState, inputMove, config, events);
  }

  // Stamina yenilenmesi (harcama sonrası 700 ms bekleme + 35/sn dolum)
  if (simDt > 0) {
    const stam = combatState.stamina;
    if (stam.regenDelayTimer > 0) {
      stam.regenDelayTimer = Math.max(0, stam.regenDelayTimer - simDt);
    } else if (stam.current < stam.max) {
      stam.current = Math.min(stam.max, stam.current + config.combat.stamina.regenPerSecond * simDt);
    }
  }

  let motionOptions = {
    speedMultiplier: 1,
    canTurn: true,
    overrideVelocity: null,
    overrideTargetYaw: null,
    activeDummies: combatState.dummies,
  };

  if (act.type === 'idle') {
    if (simDt > 0 && combatState.comboWindowTimer > 0) {
      combatState.comboWindowTimer = Math.max(0, combatState.comboWindowTimer - simDt);
      if (combatState.comboWindowTimer === 0) {
        combatState.comboNextIndex = 0;
      }
    }
  } else if (act.type === 'roll') {
    const dur = config.combat.roll.durationMs / 1000;
    const invulnDur = config.combat.roll.invulnerableMs / 1000;

    act.totalElapsed += simDt;
    act.phaseElapsed += simDt;
    act.invulnElapsed = act.phaseElapsed;
    act.isInvulnerable = act.phaseElapsed < invulnDur;

    const progress = clamp(act.phaseElapsed / Math.max(dur, 1e-4), 0, 1);
    const avgSpeed = config.combat.roll.distance / Math.max(dur, 1e-4);
    const speedNow = avgSpeed * (1.35 - 0.70 * progress);

    motionOptions = {
      speedMultiplier: 1,
      canTurn: false,
      overrideVelocity: {
        vx: act.rollDirX * speedNow,
        vz: act.rollDirZ * speedNow,
      },
      overrideTargetYaw: null,
      activeDummies: combatState.dummies,
    };

    if (act.phaseElapsed >= dur) {
      act.type = 'idle';
      act.phase = 'none';
      act.phaseElapsed = 0;
      act.phaseDuration = 0;
      act.isInvulnerable = false;
    }
  } else if (act.type === 'light' || act.type === 'heavy') {
    const spec = act.type === 'light' ? config.combat.light : config.combat.heavy;
    const windupSec = spec.windupMs / 1000;
    const activeSec = spec.activeMs / 1000;
    const recoverySec = spec.recoveryMs / 1000;

    act.totalElapsed += simDt;
    act.phaseElapsed += simDt;

    if (act.phase === 'windup' && act.phaseElapsed >= windupSec) {
      act.phaseElapsed -= windupSec;
      act.phase = 'active';
      act.phaseDuration = activeSec;
      beginTrail(combatState, act);
      events.push({ type: 'swing', attackType: act.type, comboIndex: act.comboIndex });
    }

    if (act.phase === 'active') {
      combatState.trail.progress = clamp(act.phaseElapsed / Math.max(activeSec, 1e-4), 0, 1);
      evaluateArcHits(combatState, worldState, config, events);

      if (act.phaseElapsed >= activeSec) {
        act.phaseElapsed -= activeSec;
        act.phase = 'recovery';
        act.phaseDuration = recoverySec;
        combatState.trail.progress = 1;
        combatState.trail.fadeTimer = combatState.trail.fadeDuration;
      }
    }

    if (act.phase === 'recovery' && act.phaseElapsed >= recoverySec) {
      if (act.type === 'light') {
        if (act.comboIndex < config.combat.light.comboCount) {
          combatState.comboNextIndex = act.comboIndex;
          combatState.comboWindowTimer = config.combat.comboWindowMs / 1000;
        } else {
          combatState.comboNextIndex = 0;
          combatState.comboWindowTimer = 0;
        }
      }

      act.type = 'idle';
      act.phase = 'none';
      act.phaseElapsed = 0;
      act.phaseDuration = 0;
      act.aimTargetYaw = null;

      // Toparlanmanın son kısmında tamponlanan sonraki kombo/eylemi beklemesiz başlat
      if (combatState.bufferedAction && combatState.bufferedAction.remainingSec > 0) {
        const req = combatState.bufferedAction;
        combatState.bufferedAction = null;
        consumedBufferThisStep = true;
        tryStartAction(req.type, combatState, worldState, inputMove, config, events);
      }
    }

    // Hâlâ saldırı evresindeysek hız %20'ye düşer; yalnızca hazırlık evresinde dönebilir
    if (act.type === 'light' || act.type === 'heavy') {
      motionOptions = {
        speedMultiplier: config.combat.attackMoveSpeedMultiplier,
        canTurn: act.phase === 'windup',
        overrideVelocity: null,
        overrideTargetYaw: act.phase === 'windup' ? act.aimTargetYaw : null,
        activeDummies: combatState.dummies,
      };
    }
  }

  // Kılıç izi sönümlemesi
  if (combatState.trail.active && act.phase !== 'active' && simDt > 0) {
    const tr = combatState.trail;
    tr.fadeTimer = Math.max(0, tr.fadeTimer - simDt);
    tr.fadeAlpha = tr.fadeTimer / Math.max(tr.fadeDuration, 1e-4);
    if (tr.fadeTimer <= 0) {
      tr.active = false;
      tr.fadeAlpha = 0;
    }
  }

  // Kuklaları güncelle
  if (simDt > 0) {
    updateDummies(combatState.dummies, worldState, simDt, config);
  }

  // Tüketilmemiş girdi tamponu süresini azalt
  if (!consumedBufferThisStep && combatState.bufferedAction && simDt > 0) {
    combatState.bufferedAction.remainingSec -= simDt;
    if (combatState.bufferedAction.remainingSec <= 0) {
      combatState.bufferedAction = null;
    }
  }

  return {
    simDt,
    motionOptions,
    events,
  };
}

import {
  createBossState,
  damageBoss,
  resetBossOnPlayerRespawn,
  stepBoss,
} from './bossLogic.js';
import {
  createEnemiesState,
  damageEnemy,
  resetEnemiesOnPlayerRespawn,
  stepEnemies,
  triggerDormantEnemies,
} from './enemyLogic.js';
import {
  createInteractablesState,
  findNearestInteractable,
  performInteraction,
} from './interactionLogic.js';
import { getGroundHeightAt } from './levelData.js';
import {
  clampEntityToBounds,
  normalizeAngleDelta,
  resolveCircleAabbCollisions,
} from './worldLogic.js';

// Saf dövüş, oyuncu canı, silah durumu, etkileşim, ölüm/doğma ve kontrol noktası mantığı (DOM / Three.js bağımsız).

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

function createCheckpoints(config) {
  const level = config.level || null;
  return config.checkpoints.points.map((cp) => ({
    id: cp.id,
    x: cp.x,
    y: getGroundHeightAt(cp.x, cp.z, level),
    z: cp.z,
    spawnX: cp.spawnX ?? cp.x,
    spawnZ: cp.spawnZ ?? cp.z,
    label: cp.label,
    activated: Boolean(cp.initialActive),
  }));
}

export function createCombatState(config) {
  const maxHp = config.combat.playerHealth.maxHp;
  const checkpoints = createCheckpoints(config);
  const initialCp = checkpoints.find((c) => c.activated);
  const activeCheckpoint = initialCp
    ? {
        id: initialCp.id,
        x: initialCp.spawnX,
        z: initialCp.spawnZ,
        label: initialCp.label,
      }
    : {
        id: 'origin',
        x: config.character.spawnX,
        z: config.character.spawnZ,
        label: 'Başlangıç',
      };

  return {
    player: {
      hp: maxHp,
      maxHp,
      hasWeapon: config.combat.playerStartsArmed !== false,
      hitFlashTimer: 0,
      kbVx: 0,
      kbVz: 0,
      dead: false,
      deathTimer: 0,
      respawnFadeInTimer: 0,
    },
    checkpoints,
    activeCheckpoint,
    interactables: createInteractablesState(config.level),
    nearestInteractableId: null,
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
      lungeVx: 0,
      lungeVz: 0,
      isInvulnerable: false,
      invulnElapsed: 0,
    },
    comboNextIndex: 0,
    comboWindowTimer: 0,
    bufferedAction: null,    // { type, remainingSec }
    hitStopTimer: 0,
    slowMoTimer: 0,
    slowMoScale: 1,
    lastGuardWarnAt: -10,
    trail: {
      active: false,
      isHeavy: false,
      isFinisher: false,
      startDeg: 0,
      endDeg: 0,
      tiltRad: 0,
      range: 14,
      progress: 0,
      fadeAlpha: 0,
      fadeTimer: 0,
      fadeDuration: 0.2,
    },
    lockOn: {
      targetId: null,
    },
    dummies: createDummies(config),
    enemies: createEnemiesState(config),
    bossState: createBossState(config),
  };
}

export function tryInteract(combatState, worldState, config) {
  return performInteraction(combatState, worldState, config, triggerDormantEnemies);
}

export function getLockedEnemy(combatState) {
  const id = combatState.lockOn?.targetId;
  if (!id) return null;
  const enemies = combatState.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.id === id) {
      return e.alive && !e.sleeping && e.state !== 'dormant' && e.state !== 'emerging' ? e : null;
    }
  }
  const boss = combatState.bossState?.boss;
  if (boss && boss.id === id && boss.alive) {
    return boss;
  }
  return null;
}

export function findBestLockTarget(
  char,
  enemies,
  config,
  excludeId = null,
  customMaxRange = null,
  boss = null,
  arena = null
) {
  const lockCfg = config.combat.lockOn;
  const arenaLocked = Boolean(arena?.locked);
  const baseRange = customMaxRange ?? lockCfg.maxRange;
  const maxRange = arenaLocked ? Math.max(baseRange, 520) : baseRange;
  const fx = Math.sin(char.yaw);
  const fz = Math.cos(char.yaw);

  let best = null;
  let bestScore = Infinity;

  const evaluateCandidate = (e) => {
    if (!e || !e.alive || e.sleeping || e.state === 'dormant' || e.state === 'emerging' || e.id === excludeId) return;
    if (arenaLocked && !e.isBoss && (e.z > arena.gateZ || e.x < arena.minX || e.x > arena.maxX || e.z < arena.minZ)) {
      return;
    }

    const dx = e.x - char.x;
    const dz = e.z - char.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange) return;

    const distNorm = dist / Math.max(maxRange, 1);
    let angleNorm = 0;
    if (dist > 1e-4) {
      const dot = clamp((dx * fx + dz * fz) / dist, -1, 1);
      angleNorm = Math.acos(dot) / Math.PI;
    }

    const isActiveThreat =
      e.state === 'alert' ||
      e.state === 'chase' ||
      e.state === 'wait' ||
      e.state === 'windup' ||
      e.state === 'attack' ||
      e.state === 'comboGap' ||
      e.state === 'reposition' ||
      e.state === 'approach' ||
      e.state === 'chooseAttack' ||
      e.state === 'active' ||
      e.state === 'hitGap' ||
      e.state === 'recovery' ||
      e.state === 'strafe' ||
      e.state === 'engaged';

    const score =
      distNorm * (1 - lockCfg.facingWeight) +
      angleNorm * lockCfg.facingWeight -
      (isActiveThreat ? lockCfg.threatBonus : 0);

    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  };

  for (let i = 0; i < enemies.length; i++) {
    evaluateCandidate(enemies[i]);
  }
  if (boss) {
    evaluateCandidate(boss);
  }

  return best;
}

export function toggleLockOn(combatState, worldState, config) {
  if (combatState.player.dead) {
    combatState.lockOn.targetId = null;
    return { action: 'cleared', target: null };
  }

  const current = getLockedEnemy(combatState);
  if (current) {
    combatState.lockOn.targetId = null;
    return { action: 'cleared', target: null };
  }

  const best = findBestLockTarget(
    worldState.character,
    combatState.enemies,
    config,
    null,
    null,
    combatState.bossState?.boss || null,
    combatState.bossState?.arena || null
  );
  if (best) {
    combatState.lockOn.targetId = best.id;
    return { action: 'locked', target: best };
  }

  combatState.lockOn.targetId = null;
  return { action: 'none', target: null };
}

export function switchLockTarget(combatState, worldState, config) {
  if (combatState.player.dead) {
    return { action: 'none', target: null };
  }

  const current = getLockedEnemy(combatState);
  if (!current) {
    return toggleLockOn(combatState, worldState, config);
  }

  const char = worldState.character;
  const arena = combatState.bossState?.arena || null;
  const arenaLocked = Boolean(arena?.locked);
  const maxRange = arenaLocked ? Math.max(config.combat.lockOn.breakRange, 620) : config.combat.lockOn.breakRange;
  const currAngle = Math.atan2(current.x - char.x, -(current.z - char.z));

  let bestNext = null;
  let bestDelta = Infinity;
  let bestDist = Infinity;

  const evaluateNext = (e) => {
    if (!e || !e.alive || e.sleeping || e.state === 'dormant' || e.state === 'emerging' || e.id === current.id) return;
    if (arenaLocked && !e.isBoss && (e.z > arena.gateZ || e.x < arena.minX || e.x > arena.maxX || e.z < arena.minZ)) {
      return;
    }

    const dx = e.x - char.x;
    const dz = e.z - char.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange) return;

    const ang = Math.atan2(dx, -dz);
    let delta = ang - currAngle;
    while (delta <= 1e-4) delta += Math.PI * 2;
    while (delta > Math.PI * 2 + 1e-4) delta -= Math.PI * 2;

    if (delta < bestDelta - 0.12 || (Math.abs(delta - bestDelta) <= 0.12 && dist < bestDist)) {
      bestDelta = delta;
      bestDist = dist;
      bestNext = e;
    }
  };

  const enemies = combatState.enemies;
  for (let i = 0; i < enemies.length; i++) {
    evaluateNext(enemies[i]);
  }
  const boss = combatState.bossState?.boss;
  if (boss) {
    evaluateNext(boss);
  }

  if (!bestNext) {
    return { action: 'unchanged', target: current };
  }

  combatState.lockOn.targetId = bestNext.id;
  return { action: 'switched', target: bestNext };
}

export function clearLockOn(combatState) {
  combatState.lockOn.targetId = null;
}

export function queueCombatAction(combatState, actionType, config) {
  if (actionType !== 'light' && actionType !== 'heavy' && actionType !== 'roll') {
    return false;
  }

  if (combatState.player.dead) {
    return false;
  }

  // Kılıç alınmadan saldırı ve ağır saldırı devre dışıdır (yuvarlanma her zaman çalışır)
  if ((actionType === 'light' || actionType === 'heavy') && !combatState.player.hasWeapon) {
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

function findAimAssistYaw(char, inputMove, dummies, enemies, config, lockedEnemy = null, boss = null) {
  if (lockedEnemy && lockedEnemy.alive && !lockedEnemy.sleeping) {
    return Math.atan2(lockedEnemy.x - char.x, lockedEnemy.z - char.z);
  }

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

  let bestTarget = null;
  let bestScore = Infinity;

  const scanCandidate = (target) => {
    if (!target || !target.alive || target.sleeping || target.state === 'dormant' || target.state === 'emerging') return;

    const dx = target.x - char.x;
    const dz = target.z - char.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange || dist < 1e-4) return;

    const dot = clamp((dx * dirX + dz * dirZ) / dist, -1, 1);
    const angle = Math.acos(dot);
    if (angle > halfConeRad) return;

    const score = angle + (dist / maxRange) * 0.15;
    if (score < bestScore) {
      bestScore = score;
      bestTarget = target;
    }
  };

  for (let i = 0; i < dummies.length; i++) scanCandidate(dummies[i]);
  for (let i = 0; i < enemies.length; i++) scanCandidate(enemies[i]);
  if (boss) scanCandidate(boss);

  if (bestTarget) {
    const toTargetYaw = Math.atan2(bestTarget.x - char.x, bestTarget.z - char.z);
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
  if (combatState.player.dead) return false;
  if ((type === 'light' || type === 'heavy') && !combatState.player.hasWeapon) return false;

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
    act.lungeVx = 0;
    act.lungeVz = 0;
    act.isInvulnerable = true;
    act.invulnElapsed = 0;

    combatState.comboNextIndex = 0;
    combatState.comboWindowTimer = 0;

    events.push({ type: 'roll', x: char.x, z: char.z, dirX, dirZ });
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
    act.aimTargetYaw = findAimAssistYaw(
      char,
      inputMove,
      combatState.dummies,
      combatState.enemies,
      config,
      getLockedEnemy(combatState),
      combatState.bossState?.boss || null
    );
    act.lungeVx = 0;
    act.lungeVz = 0;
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
  act.aimTargetYaw = findAimAssistYaw(
    char,
    inputMove,
    combatState.dummies,
    combatState.enemies,
    config,
    getLockedEnemy(combatState),
    combatState.bossState?.boss || null
  );
  act.lungeVx = 0;
  act.lungeVz = 0;
  act.isInvulnerable = false;
  act.invulnElapsed = 0;

  combatState.comboNextIndex = 0;
  combatState.comboWindowTimer = 0;

  events.push({ type: 'windup', attackType: 'heavy', comboIndex: 0 });
  return true;
}

function beginTrail(combatState, act, config) {
  const t = combatState.trail;
  t.active = true;
  t.isHeavy = act.type === 'heavy';
  t.isFinisher = act.type === 'light' && act.comboIndex === config.combat.light.comboCount;
  t.startDeg = act.swing.startDeg;
  t.endDeg = act.swing.endDeg;
  t.tiltRad = act.swing.tiltRad;
  t.range = act.range;
  t.progress = 0;
  t.fadeAlpha = 1;
  t.fadeDuration = t.isHeavy ? 0.27 : (t.isFinisher ? 0.22 : 0.19);
  t.fadeTimer = t.fadeDuration;
}

function isTargetInAttackArc(char, target, range, halfArcRad, fx, fz) {
  const dx = target.x - char.x;
  const dz = target.z - char.z;
  const dist = Math.hypot(dx, dz);

  if (dist > range + target.radius) return null;

  if (dist > 1e-4) {
    const dot = clamp((dx * fx + dz * fz) / dist, -1, 1);
    const angle = Math.acos(dot);
    const radiusAngPad = Math.asin(clamp((target.radius * 0.7) / Math.max(dist, target.radius), 0, 1));
    if (angle > halfArcRad + radiusAngPad) return null;
  }

  return {
    kx: dist > 1e-4 ? dx / dist : fx,
    kz: dist > 1e-4 ? dz / dist : fz,
  };
}

function evaluateArcHits(combatState, worldState, config, events) {
  const act = combatState.action;
  const char = worldState.character;
  const dummies = combatState.dummies;
  const enemies = combatState.enemies;

  const fx = Math.sin(char.yaw);
  const fz = Math.cos(char.yaw);
  const halfArcRad = (act.arcAngleDeg * 0.5) * (Math.PI / 180);
  const isHeavy = act.type === 'heavy';
  const isFinisher = act.type === 'light' && act.comboIndex === config.combat.light.comboCount;
  const hitStopSec = (
    isHeavy
      ? config.combat.hitStop.heavyMs
      : (isFinisher ? config.combat.hitStop.lightFinisherMs : config.combat.hitStop.lightMs)
  ) / 1000;

  for (let i = 0; i < dummies.length; i++) {
    const d = dummies[i];
    if (!d.alive || act.hitTargetIds.has(d.id)) continue;

    const hitVec = isTargetInAttackArc(char, d, act.range, halfArcRad, fx, fz);
    if (!hitVec) continue;

    act.hitTargetIds.add(d.id);
    d.hp = Math.max(0, d.hp - act.damage);

    const decay = config.combat.dummies.knockbackDecay;
    const initialSpeed = act.knockback * decay;
    d.kbVx += hitVec.kx * initialSpeed;
    d.kbVz += hitVec.kz * initialSpeed;

    d.flashTimer = config.combat.dummies.flashDurationMs / 1000;
    d.wobbleDuration = config.combat.dummies.wobbleDurationMs / 1000;
    d.wobbleTimer = d.wobbleDuration;
    d.wobbleDirX = hitVec.kx;
    d.wobbleDirZ = hitVec.kz;
    d.wobbleIntensity = isHeavy ? 1.4 : (isFinisher ? 1.15 : 0.9);

    combatState.hitStopTimer = Math.max(combatState.hitStopTimer, hitStopSec);

    events.push({
      type: 'hit',
      targetKind: 'dummy',
      attackType: act.type,
      comboIndex: act.comboIndex,
      damage: act.damage,
      dummyId: d.id,
      x: d.x,
      y: d.height,
      z: d.z,
      dirX: hitVec.kx,
      dirZ: hitVec.kz,
      isHeavy,
      isFinisher,
    });

    if (d.hp <= 0) {
      d.alive = false;
      d.respawnTimer = config.combat.dummies.respawnDelayMs / 1000;
      d.kbVx = 0;
      d.kbVz = 0;
      events.push({ type: 'dummyDefeated', dummyId: d.id, x: d.x, y: d.height * 0.5, z: d.z });
    }
  }

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.alive || e.sleeping || e.state === 'dormant' || e.state === 'emerging' || act.hitTargetIds.has(e.id)) continue;

    const hitVec = isTargetInAttackArc(char, e, act.range, halfArcRad, fx, fz);
    if (!hitVec) continue;

    act.hitTargetIds.add(e.id);
    const dmgRes = damageEnemy(e, {
      damage: act.damage,
      attackType: act.type,
      dirX: hitVec.kx,
      dirZ: hitVec.kz,
      config,
    });

    const appliedHitStop = dmgRes.shieldBroken
      ? Math.max(hitStopSec, 0.135)
      : (dmgRes.blocked ? Math.min(hitStopSec, 0.025) : hitStopSec);
    combatState.hitStopTimer = Math.max(combatState.hitStopTimer, appliedHitStop);

    const baseY = e.y || 0;
    events.push({
      type: 'hit',
      targetKind: 'enemy',
      attackType: act.type,
      comboIndex: act.comboIndex,
      damage: dmgRes.actualDamage,
      enemyId: e.id,
      x: e.x,
      y: baseY + e.height,
      z: e.z,
      dirX: hitVec.kx,
      dirZ: hitVec.kz,
      isHeavy,
      isFinisher,
      blocked: Boolean(dmgRes.blocked),
      shieldBroken: Boolean(dmgRes.shieldBroken),
      backstab: Boolean(dmgRes.backstab),
    });

    if (dmgRes.shieldBroken) {
      events.push({
        type: 'enemyShieldBroken',
        enemyId: e.id,
        x: e.x,
        y: baseY + e.height * 0.55,
        z: e.z,
        dirX: hitVec.kx,
        dirZ: hitVec.kz,
      });
    }
    if (dmgRes.interrupted) {
      events.push({ type: 'enemyInterrupted', enemyId: e.id });
    }
    if (dmgRes.defeated) {
      events.push({ type: 'enemyDefeated', enemyId: e.id, x: e.x, y: baseY + e.height * 0.5, z: e.z });
    }
  }

  // Boss vuruş değerlendirmesi (ayrı bossLogic modülü üzerinden)
  const boss = combatState.bossState?.boss;
  if (boss && boss.alive && !act.hitTargetIds.has(boss.id)) {
    const hitVec = isTargetInAttackArc(char, boss, act.range, halfArcRad, fx, fz);
    if (hitVec) {
      act.hitTargetIds.add(boss.id);
      const dmgRes = damageBoss(combatState.bossState, worldState, {
        damage: act.damage,
        attackType: act.type,
        dirX: hitVec.kx,
        dirZ: hitVec.kz,
        config,
        enemies: combatState.enemies,
      });

      if (dmgRes.defeated) {
        const finalHitStopSec = (config.boss?.finalBlowHitStopMs ?? 200) / 1000;
        combatState.hitStopTimer = Math.max(combatState.hitStopTimer, finalHitStopSec);
        combatState.slowMoTimer = (config.boss?.deathSlowMoMs ?? 650) / 1000;
        combatState.slowMoScale = config.boss?.deathSlowMoScale ?? 0.28;
      } else {
        combatState.hitStopTimer = Math.max(combatState.hitStopTimer, hitStopSec);
      }

      const baseY = boss.y || 0;
      events.push({
        type: 'hit',
        targetKind: 'boss',
        attackType: act.type,
        comboIndex: act.comboIndex,
        damage: dmgRes.actualDamage,
        bossId: boss.id,
        x: boss.x,
        y: baseY + boss.height * 0.72,
        z: boss.z,
        dirX: hitVec.kx,
        dirZ: hitVec.kz,
        isHeavy,
        isFinisher,
        blocked: false,
        shieldBroken: false,
        backstab: false,
      });

      if (dmgRes.guardedAtOne && dmgRes.actualDamage === 0 && (combatState.lastGuardWarnAt || 0) <= 0) {
        combatState.lastGuardWarnAt = 1.8;
        events.push({
          type: 'bossGuardedBySoldiers',
          bossId: boss.id,
          aliveGuards: dmgRes.aliveGuards,
        });
      }

      if (dmgRes.defeated) {
        events.push({
          type: 'bossDefeated',
          bossId: boss.id,
          name: boss.name,
          message: boss.defeatMessage || config.boss?.defeatMessage || '1. Aşama bitti (test)',
          x: boss.x,
          y: baseY + boss.height * 0.45,
          z: boss.z,
        });
      }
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

export function applyDamageToPlayer(combatState, { damage, dirX = 0, dirZ = 1 }, config, events) {
  const p = combatState.player;
  if (p.dead || combatState.action.isInvulnerable || damage <= 0) {
    return false;
  }

  const phCfg = config.combat.playerHealth;
  p.hp = Math.max(0, p.hp - damage);
  p.hitFlashTimer = phCfg.hitFlashDurationMs / 1000;

  const kbSpeed = phCfg.hitKnockback * phCfg.knockbackDecay;
  p.kbVx += dirX * kbSpeed;
  p.kbVz += dirZ * kbSpeed;

  combatState.hitStopTimer = Math.max(combatState.hitStopTimer, phCfg.hitStopMs / 1000);

  events.push({
    type: 'playerHit',
    damage,
    dirX,
    dirZ,
    hp: p.hp,
  });

  if (p.hp <= 0) {
    p.dead = true;
    p.deathTimer = 0;
    combatState.bufferedAction = null;
    combatState.comboNextIndex = 0;
    combatState.comboWindowTimer = 0;
    combatState.trail.active = false;
    combatState.action.type = 'idle';
    combatState.action.phase = 'none';
    combatState.action.isInvulnerable = false;
    combatState.lockOn.targetId = null;
    events.push({ type: 'playerDied' });
  }

  return true;
}

function checkCheckpoints(combatState, worldState, config, events) {
  const char = worldState.character;
  const actRad = config.checkpoints.activationRadius;

  for (let i = 0; i < combatState.checkpoints.length; i++) {
    const cp = combatState.checkpoints[i];
    const dist = Math.hypot(char.x - cp.x, char.z - cp.z);
    if (dist <= actRad && combatState.activeCheckpoint.id !== cp.id) {
      for (let j = 0; j < combatState.checkpoints.length; j++) {
        combatState.checkpoints[j].activated = combatState.checkpoints[j].id === cp.id;
      }
      combatState.activeCheckpoint = {
        id: cp.id,
        x: cp.spawnX ?? cp.x,
        z: cp.spawnZ ?? cp.z,
        label: cp.label,
      };
      events.push({ type: 'checkpointActivated', checkpointId: cp.id, label: cp.label });
    }
  }
}

function refreshLockOnTarget(combatState, worldState, config, events) {
  const id = combatState.lockOn?.targetId;
  if (!id) return;

  const enemies = combatState.enemies;
  const boss = combatState.bossState?.boss || null;
  let target = null;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].id === id) {
      target = enemies[i];
      break;
    }
  }
  if (!target && boss && boss.id === id) {
    target = boss;
  }

  const char = worldState.character;
  const lockCfg = config.combat.lockOn;
  const arena = combatState.bossState?.arena || null;
  const arenaLocked = Boolean(arena?.locked);
  const breakRange = arenaLocked ? Math.max(lockCfg.breakRange, 620) : lockCfg.breakRange;

  if (!target) {
    combatState.lockOn.targetId = null;
    events.push({ type: 'lockCleared' });
    return;
  }

  if (!target.alive) {
    if (lockCfg.autoSwitchOnKill) {
      const replacement = findBestLockTarget(
        char,
        enemies,
        config,
        target.id,
        arenaLocked ? Math.max(lockCfg.autoSwitchRange, 520) : lockCfg.autoSwitchRange,
        boss,
        arena
      );
      if (replacement) {
        combatState.lockOn.targetId = replacement.id;
        events.push({ type: 'lockSwitched', enemyId: replacement.id, name: replacement.name });
        return;
      }
    }
    combatState.lockOn.targetId = null;
    events.push({ type: 'lockCleared' });
    return;
  }

  const dist = Math.hypot(target.x - char.x, target.z - char.z);
  if (target.sleeping || dist > breakRange) {
    combatState.lockOn.targetId = null;
    events.push({ type: 'lockCleared' });
  }
}

export function stepCombat(combatState, worldState, inputMove, rawDt, config) {
  const events = [];
  if (rawDt < 0) rawDt = 0;

  const p = combatState.player;
  const boss = combatState.bossState?.boss || null;
  p.hitFlashTimer = Math.max(0, p.hitFlashTimer - rawDt);
  p.respawnFadeInTimer = Math.max(0, p.respawnFadeInTimer - rawDt);
  combatState.stamina.lowFlashTimer = Math.max(0, combatState.stamina.lowFlashTimer - rawDt);
  combatState.lastGuardWarnAt = Math.max(0, (combatState.lastGuardWarnAt || 0) - rawDt);

  // Etkileşim nesneleri (sandık açılma animasyonu ve yakındaki etkileşim kontrolü)
  for (let i = 0; i < combatState.interactables.length; i++) {
    const it = combatState.interactables[i];
    if (it.opened && it.openProgress < 1) {
      it.openProgress = Math.min(1, it.openProgress + rawDt * 4.5);
    }
  }
  combatState.nearestInteractableId = p.dead
    ? null
    : (findNearestInteractable(worldState.character, combatState.interactables)?.id ?? null);

  // Vuruş duraksaması (hit stop) ve boss son vuruş yavaşlaması
  let simDt = rawDt;
  if (combatState.hitStopTimer > 0) {
    combatState.hitStopTimer = Math.max(0, combatState.hitStopTimer - rawDt);
    simDt = rawDt * config.combat.hitStop.timeScale;
  } else if (combatState.slowMoTimer > 0) {
    combatState.slowMoTimer = Math.max(0, combatState.slowMoTimer - rawDt);
    simDt = rawDt * (combatState.slowMoScale || 1);
    if (combatState.slowMoTimer <= 0) {
      combatState.slowMoScale = 1;
    }
  }

  // Oyuncu ölü ise yere yıkılma + 1 sn kararma + kontrol noktasında yeniden doğma
  if (p.dead) {
    combatState.nearestInteractableId = null;
    p.deathTimer += rawDt;

    if (simDt > 0) {
      const damp = Math.exp(-config.combat.playerHealth.knockbackDecay * simDt);
      p.kbVx *= damp;
      p.kbVz *= damp;
      updateDummies(combatState.dummies, worldState, simDt, config);
      stepEnemies(combatState.enemies, worldState, combatState, simDt, config);
      stepBoss(combatState.bossState, worldState, combatState, simDt, config);
    }

    const fadeDur = config.combat.death.fadeDurationMs / 1000;
    if (p.deathTimer >= fadeDur) {
      const cp = combatState.activeCheckpoint;
      const level = worldState.levelRef || config.level;
      worldState.character.x = cp.x;
      worldState.character.z = cp.z;
      worldState.character.y = getGroundHeightAt(cp.x, cp.z, level);
      worldState.character.vx = 0;
      worldState.character.vz = 0;
      worldState.character.yaw = config.character.initialYaw;

      p.hp = p.maxHp;
      p.dead = false;
      p.deathTimer = 0;
      p.hitFlashTimer = 0;
      p.kbVx = 0;
      p.kbVz = 0;
      p.respawnFadeInTimer = config.combat.death.respawnFadeInMs / 1000;

      combatState.stamina.current = combatState.stamina.max;
      combatState.stamina.regenDelayTimer = 0;
      combatState.lockOn.targetId = null;
      combatState.slowMoTimer = 0;
      combatState.slowMoScale = 1;
      combatState.lastGuardWarnAt = 0;

      resetEnemiesOnPlayerRespawn(combatState.enemies, config, combatState.bossState);
      resetBossOnPlayerRespawn(combatState.bossState, worldState, combatState.enemies);
      events.push({ type: 'playerRespawned', x: cp.x, y: worldState.character.y, z: cp.z });
    }

    return {
      simDt,
      motionOptions: {
        speedMultiplier: 0,
        canTurn: false,
        overrideVelocity: null,
        overrideTargetYaw: null,
        extraVelocity: { vx: p.kbVx, vz: p.kbVz },
        activeDummies: combatState.dummies,
        activeEnemies: combatState.enemies,
        activeBoss: boss,
      },
      events,
    };
  }

  // Hayattayken kontrol noktası kontrolü
  checkCheckpoints(combatState, worldState, config, events);

  const act = combatState.action;

  // Tamponlanmış girdi boşta isek hemen başlatılır
  let consumedBufferThisStep = false;
  if (act.type === 'idle' && combatState.bufferedAction) {
    const req = combatState.bufferedAction;
    combatState.bufferedAction = null;
    consumedBufferThisStep = true;
    tryStartAction(req.type, combatState, worldState, inputMove, config, events);
  }

  // Stamina yenilenmesi
  if (simDt > 0) {
    const stam = combatState.stamina;
    if (stam.regenDelayTimer > 0) {
      stam.regenDelayTimer = Math.max(0, stam.regenDelayTimer - simDt);
    } else if (stam.current < stam.max) {
      stam.current = Math.min(stam.max, stam.current + config.combat.stamina.regenPerSecond * simDt);
    }
  }

  // Oyuncu geri itilme sönümlemesi
  if (simDt > 0) {
    if (Math.hypot(p.kbVx, p.kbVz) > 0.05) {
      const damp = Math.exp(-config.combat.playerHealth.knockbackDecay * simDt);
      p.kbVx *= damp;
      p.kbVz *= damp;
    } else {
      p.kbVx = 0;
      p.kbVz = 0;
    }
  }

  let motionOptions = {
    speedMultiplier: 1,
    canTurn: true,
    overrideVelocity: null,
    overrideTargetYaw: null,
    extraVelocity: { vx: p.kbVx, vz: p.kbVz },
    activeDummies: combatState.dummies,
    activeEnemies: combatState.enemies,
    activeBoss: boss,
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
      extraVelocity: { vx: p.kbVx, vz: p.kbVz },
      activeDummies: combatState.dummies,
      activeEnemies: combatState.enemies,
      activeBoss: boss,
    };

    if (act.phaseElapsed >= dur) {
      act.type = 'idle';
      act.phase = 'none';
      act.phaseElapsed = 0;
      act.phaseDuration = 0;
      act.lungeVx = 0;
      act.lungeVz = 0;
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

      // Vuruş anında öne adım / hamle ivmesi
      const char = worldState.character;
      const fx = Math.sin(char.yaw);
      const fz = Math.cos(char.yaw);
      const lungeSpd =
        act.type === 'heavy'
          ? (spec.lungeSpeed || 0)
          : (spec.lungeSpeeds?.[(act.comboIndex - 1) % spec.comboCount] || 0);
      act.lungeVx = fx * lungeSpd;
      act.lungeVz = fz * lungeSpd;

      beginTrail(combatState, act, config);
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

    if (simDt > 0 && (Math.abs(act.lungeVx) > 0.05 || Math.abs(act.lungeVz) > 0.05)) {
      const lungeDamp = Math.exp(-18 * simDt);
      act.lungeVx *= lungeDamp;
      act.lungeVz *= lungeDamp;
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
      act.lungeVx = 0;
      act.lungeVz = 0;
      act.aimTargetYaw = null;

      if (combatState.bufferedAction && combatState.bufferedAction.remainingSec > 0) {
        const req = combatState.bufferedAction;
        combatState.bufferedAction = null;
        consumedBufferThisStep = true;
        tryStartAction(req.type, combatState, worldState, inputMove, config, events);
      }
    }

    if (act.type === 'light' || act.type === 'heavy') {
      motionOptions = {
        speedMultiplier: config.combat.attackMoveSpeedMultiplier,
        canTurn: act.phase === 'windup',
        overrideVelocity: null,
        overrideTargetYaw: act.phase === 'windup' ? act.aimTargetYaw : null,
        extraVelocity: { vx: p.kbVx + act.lungeVx, vz: p.kbVz + act.lungeVz },
        activeDummies: combatState.dummies,
        activeEnemies: combatState.enemies,
        activeBoss: boss,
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

  // Kuklaları, bossu ve düşmanları güncelle
  const bossEvents = stepBoss(combatState.bossState, worldState, combatState, simDt, config);
  for (let i = 0; i < bossEvents.length; i++) {
    const ev = bossEvents[i];
    if (ev.type === 'bossHitPlayer') {
      applyDamageToPlayer(combatState, ev, config, events);
    } else {
      events.push(ev);
    }
  }

  if (simDt > 0) {
    updateDummies(combatState.dummies, worldState, simDt, config);
    const enemyEvents = stepEnemies(combatState.enemies, worldState, combatState, simDt, config);
    for (let i = 0; i < enemyEvents.length; i++) {
      const ev = enemyEvents[i];
      if (ev.type === 'enemyHitPlayer') {
        applyDamageToPlayer(combatState, ev, config, events);
      } else {
        events.push(ev);
      }
    }
  }

  // Odaklanan hedef geçerliliği (ölünce otomatik yakın hedefe geç veya menzil dışında bırak)
  refreshLockOnTarget(combatState, worldState, config, events);

  // Odaklanma aktifken ve karakter boşta/yürüyorken odaklanan düşmana dönük kal
  if (act.type === 'idle' && config.combat.lockOn.strafeFaceTarget) {
    const locked = getLockedEnemy(combatState);
    if (locked) {
      const char = worldState.character;
      motionOptions.overrideTargetYaw = Math.atan2(locked.x - char.x, locked.z - char.z);
    }
  }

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

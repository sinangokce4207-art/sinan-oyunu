import { getGroundHeightAt } from './levelData.js';
import {
  clampEntityToBounds,
  normalizeAngleDelta,
  resolveCircleAabbCollisions,
  resolveCircleSeparationPair,
} from './worldLogic.js';

// Saf düşman yapay zekası (DOM ve Three.js bağımlılığı içermez):
// Durumlar:
//   idle / patrol -> alert -> chase / wait -> windup -> attack (-> comboGap -> attack) -> recovery -> retreat -> chase
//   Darbeyle bozulma / kalkan kırılması -> stagger -> chase
//   Takip sınırı aşılırsa veya oyuncu ölürse -> return (can + kalkan yenilenip başa / devriyeye döner)
//   Can 0 olunca -> dying (1 sn yıkılıp kaybolma) -> dead

export const ENEMY_STATE_LABELS = Object.freeze({
  dormant: 'Gizli',
  emerging: 'Yerden çıkıyor',
  idle: 'Bekleme',
  patrol: 'Devriye',
  alert: 'Fark etme',
  chase: 'Kovalama',
  wait: 'Sıra bekliyor',
  windup: 'Saldırı hazırlığı',
  attack: 'Saldırı',
  comboGap: 'Kombo arası',
  recovery: 'Toparlanma',
  stagger: 'Sendeleme',
  retreat: 'Geri çekilme',
  return: 'Yerine dönüyor',
  dying: 'Ölüyor',
  dead: 'Öldü',
});

// Sıfır bellek tahsisli yardımcı diziler (30+ düşmanda 60 FPS için)
const _awakeAliveList = [];
const _tokenCandidates = [];

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function turnToward(entity, targetYaw, turnSpeed, dt) {
  const delta = normalizeAngleDelta(targetYaw - entity.yaw);
  const alpha = 1 - Math.exp(-turnSpeed * dt);
  entity.yaw += delta * alpha;
}

function distanceToSegmentXZ(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return Math.hypot(px - cx, pz - cz);
}

export function createEnemiesState(config) {
  const types = config.enemies.types;
  const level = config.level || null;

  return config.enemies.spawns.map((spawn, idx) => {
    const spec = types[spawn.type];
    if (!spec) {
      throw new Error(`Bilinmeyen düşman tipi: ${spawn.type}`);
    }
    const startDormant = Boolean(spawn.startDormant);
    const patrolPoints =
      Array.isArray(spawn.patrolPoints) && spawn.patrolPoints.length >= 2
        ? spawn.patrolPoints.map((pt) => ({ x: pt.x, z: pt.z }))
        : null;

    let initialState = 'idle';
    if (startDormant) initialState = 'dormant';
    else if (patrolPoints) initialState = 'patrol';

    return {
      id: spawn.id,
      typeId: spec.id,
      name: spec.name,
      spec,
      isBossGuard: Boolean(spawn.isBossGuard),
      spawnX: spawn.x,
      spawnZ: spawn.z,
      x: spawn.x,
      y: getGroundHeightAt(spawn.x, spawn.z, level),
      z: spawn.z,
      yaw: patrolPoints
        ? Math.atan2(patrolPoints[1].x - spawn.x, patrolPoints[1].z - spawn.z)
        : spawn.isBossGuard
        ? 0
        : Math.PI * 0.02 * ((idx % 3) - 1),
      radius: spec.radius,
      height: spec.height,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      hasTakenDamage: false,
      alive: !startDormant,
      visible: !startDormant,
      sleeping: false,
      startDormant,
      triggered: !startDormant,
      triggerGroup: spawn.triggerGroup || null,
      emergeProgress: startDormant ? 0 : 1,
      patrolPoints,
      patrolIndex: patrolPoints ? 1 : 0,
      patrolPauseTimer: 0,
      state: initialState,
      stateTimer: 0,
      stateDuration: 0,
      strafeDir: idx % 2 === 0 ? 1 : -1,
      strafeFlipTimer: 2.0 + (idx % 4) * 0.45,
      preferredOrbitFrac: ((idx * 37 + 13) % 100) / 100,
      waitTimer: 0,
      hasAttackToken: false,
      comboHitIndex: 0,
      comboGapProgress: 0,
      hasHitPlayer: false,
      hasShield: Boolean(spec.hasShield),
      shieldBroken: false,
      shieldBlockFlashTimer: 0,
      flashTimer: 0,
      wobbleTimer: 0,
      wobbleDuration: 0.3,
      wobbleDirX: 0,
      wobbleDirZ: 1,
      kbVx: 0,
      kbVz: 0,
      deathTimer: 0,
      deathFadeDuration: spec.deathFadeMs / 1000,
      windupProgress: 0,
      attackProgress: 0,
      moveSpeedNow: 0,
      _priorityTmp: 0,
    };
  });
}

export function triggerDormantEnemies(enemies, groupId, config) {
  const emergeDurSec = (config.enemies.emergeDurationMs ?? 1000) / 1000;
  const level = config.level || null;
  const awakened = [];

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.state !== 'dormant') continue;
    if (groupId && e.triggerGroup !== groupId) continue;

    e.x = e.spawnX;
    e.z = e.spawnZ;
    e.y = getGroundHeightAt(e.x, e.z, level);
    e.hp = e.maxHp;
    e.hasTakenDamage = false;
    e.alive = true;
    e.visible = true;
    e.sleeping = false;
    e.triggered = true;
    e.hasAttackToken = false;
    e.state = 'emerging';
    e.stateTimer = 0;
    e.stateDuration = emergeDurSec;
    e.emergeProgress = 0;
    e.kbVx = 0;
    e.kbVz = 0;
    e.moveSpeedNow = 0;
    awakened.push(e);
  }

  return awakened;
}

export function resetEnemiesOnPlayerRespawn(enemies, config, bossState = null) {
  const respawnDead = config.combat.death.respawnEnemiesOnPlayerDeath;
  const bossDefeated = Boolean(bossState?.arena?.defeated);
  const level = config.level || null;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.isBossGuard && bossDefeated) {
      e.alive = false;
      e.visible = false;
      e.sleeping = false;
      e.hasAttackToken = false;
      e.state = 'dead';
      e.kbVx = 0;
      e.kbVz = 0;
      continue;
    }

    if (e.startDormant && !e.triggered) {
      e.alive = false;
      e.visible = false;
      e.sleeping = false;
      e.hasAttackToken = false;
      e.emergeProgress = 0;
      e.state = 'dormant';
      e.kbVx = 0;
      e.kbVz = 0;
      continue;
    }

    const wasDeadOrDying = !e.alive || e.state === 'dying' || e.state === 'dead';

    if (wasDeadOrDying && !respawnDead && !e.isBossGuard) {
      e.alive = false;
      e.visible = false;
      e.sleeping = false;
      e.hasAttackToken = false;
      e.state = 'dead';
      e.kbVx = 0;
      e.kbVz = 0;
      continue;
    }

    e.x = e.spawnX;
    e.z = e.spawnZ;
    e.y = getGroundHeightAt(e.x, e.z, level);
    e.yaw = e.patrolPoints
      ? Math.atan2(e.patrolPoints[1].x - e.spawnX, e.patrolPoints[1].z - e.spawnZ)
      : e.isBossGuard
      ? 0
      : Math.PI * 0.02 * ((i % 3) - 1);
    e.hp = e.maxHp;
    e.hasTakenDamage = false;
    e.alive = true;
    e.visible = true;
    e.sleeping = false;
    e.emergeProgress = 1;
    e.patrolIndex = e.patrolPoints ? 1 : 0;
    e.patrolPauseTimer = 0;
    e.state = e.patrolPoints ? 'patrol' : 'idle';
    e.stateTimer = 0;
    e.stateDuration = 0;
    e.waitTimer = 0;
    e.hasAttackToken = false;
    e.comboHitIndex = 0;
    e.comboGapProgress = 0;
    e.hasHitPlayer = false;
    e.shieldBroken = false;
    e.shieldBlockFlashTimer = 0;
    e.flashTimer = 0;
    e.wobbleTimer = 0;
    e.kbVx = 0;
    e.kbVz = 0;
    e.deathTimer = 0;
    e.windupProgress = 0;
    e.attackProgress = 0;
    e.moveSpeedNow = 0;
  }
}

export function damageEnemy(enemy, { damage, attackType, dirX, dirZ, config }) {
  if (!enemy.alive || enemy.state === 'dormant' || enemy.state === 'emerging') {
    return {
      actualDamage: 0,
      defeated: false,
      interrupted: false,
      blocked: false,
      shieldBroken: false,
      backstab: false,
    };
  }

  const spec = enemy.spec;
  const fx = Math.sin(enemy.yaw);
  const fz = Math.cos(enemy.yaw);

  // Kalkan açısı kontrolü: düşmandan saldıran oyuncuya doğru yön = (-dirX, -dirZ)
  let isFrontShieldHit = false;
  let isRearHit = false;
  if (enemy.hasShield && !enemy.shieldBroken) {
    const frontDot = clamp((-dirX) * fx + (-dirZ) * fz, -1, 1);
    const angleFromFront = Math.acos(frontDot);
    const halfShieldRad = (spec.shieldArcDeg * 0.5) * (Math.PI / 180);
    // Sendeleme (stagger) halindeyken kalkan guard açık kalmaz
    if (enemy.state !== 'stagger' && angleFromFront <= halfShieldRad) {
      isFrontShieldHit = true;
    } else if (angleFromFront > halfShieldRad) {
      isRearHit = true;
    }
  }

  // 1) Kalkan önden HAFİF saldırıyı karşılar (%70 hasar azaltma, sendelemez)
  if (isFrontShieldHit && attackType === 'light') {
    const mult = spec.shieldLightDamageMultiplier ?? 0.3;
    const actualDamage = Math.max(1, Math.round(damage * mult));
    enemy.hp = Math.max(0, enemy.hp - actualDamage);
    enemy.hasTakenDamage = true;

    const kbSpeed = spec.knockbackLight * 0.25 * spec.knockbackDecay;
    enemy.kbVx += dirX * kbSpeed;
    enemy.kbVz += dirZ * kbSpeed;

    enemy.shieldBlockFlashTimer = 0.20;
    enemy.wobbleDuration = 0.14;
    enemy.wobbleTimer = enemy.wobbleDuration;
    enemy.wobbleDirX = dirX;
    enemy.wobbleDirZ = dirZ;

    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.hasAttackToken = false;
      enemy.state = 'dying';
      enemy.deathTimer = 0;
      enemy.windupProgress = 0;
      enemy.attackProgress = 0;
      enemy.comboGapProgress = 0;
      enemy.moveSpeedNow = 0;
      return {
        actualDamage,
        defeated: true,
        interrupted: false,
        blocked: true,
        shieldBroken: false,
        backstab: false,
      };
    }

    return {
      actualDamage,
      defeated: false,
      interrupted: false,
      blocked: true,
      shieldBroken: false,
      backstab: false,
    };
  }

  // 2) Kalkana önden AĞIR saldırı gelirse kalkan kırılır ve düşman sendeler
  if (isFrontShieldHit && attackType === 'heavy') {
    enemy.shieldBroken = true;
    const actualDamage = damage;
    enemy.hp = Math.max(0, enemy.hp - actualDamage);
    enemy.hasTakenDamage = true;

    const kbDist = spec.knockbackHeavy * (spec.shieldBreakKnockbackMultiplier ?? 1.15);
    const initialSpeed = kbDist * spec.knockbackDecay;
    enemy.kbVx += dirX * initialSpeed;
    enemy.kbVz += dirZ * initialSpeed;

    enemy.flashTimer = (spec.flashDurationMs / 1000) * 1.25;
    enemy.wobbleDuration = 0.36;
    enemy.wobbleTimer = enemy.wobbleDuration;
    enemy.wobbleDirX = dirX;
    enemy.wobbleDirZ = dirZ;

    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.hasAttackToken = false;
      enemy.state = 'dying';
      enemy.deathTimer = 0;
      enemy.windupProgress = 0;
      enemy.attackProgress = 0;
      enemy.comboGapProgress = 0;
      enemy.moveSpeedNow = 0;
      enemy.kbVx *= 0.35;
      enemy.kbVz *= 0.35;
      return {
        actualDamage,
        defeated: true,
        interrupted: true,
        blocked: false,
        shieldBroken: true,
        backstab: false,
      };
    }

    enemy.hasAttackToken = false;
    enemy.state = 'stagger';
    enemy.stateTimer = 0;
    enemy.stateDuration = (spec.shieldBreakStaggerMs || 950) / 1000;
    enemy.windupProgress = 0;
    enemy.attackProgress = 0;
    enemy.comboGapProgress = 0;

    return {
      actualDamage,
      defeated: false,
      interrupted: true,
      blocked: false,
      shieldBroken: true,
      backstab: false,
    };
  }

  // 3) Normal darbe (kalkansız düşman, kırık kalkanlı asker veya askere arkadan vuruş)
  const actualDamage = damage;
  enemy.hp = Math.max(0, enemy.hp - actualDamage);
  enemy.hasTakenDamage = true;

  const kbDist = attackType === 'heavy' ? spec.knockbackHeavy : spec.knockbackLight;
  const initialSpeed = kbDist * spec.knockbackDecay;
  enemy.kbVx += dirX * initialSpeed;
  enemy.kbVz += dirZ * initialSpeed;

  enemy.flashTimer = spec.flashDurationMs / 1000;
  enemy.wobbleDuration = 0.3;
  enemy.wobbleTimer = enemy.wobbleDuration;
  enemy.wobbleDirX = dirX;
  enemy.wobbleDirZ = dirZ;

  let interrupted = false;
  if ((enemy.state === 'windup' || enemy.state === 'comboGap') && enemy.hp > 0) {
    const allowLight =
      config.enemies.interruptWindupOnLightHit &&
      spec.interruptibleByLight !== false &&
      spec.interruptibleDuringWindup !== false;
    const allowHeavy = spec.interruptibleByHeavy !== false;

    const canInterrupt =
      (attackType === 'heavy' && allowHeavy) ||
      (attackType === 'light' && allowLight);

    if (canInterrupt) {
      interrupted = true;
      enemy.hasAttackToken = false;
      enemy.state = 'stagger';
      enemy.stateTimer = 0;
      enemy.stateDuration = (spec.staggerDurationMs || 280) / 1000;
      enemy.windupProgress = 0;
      enemy.comboGapProgress = 0;
    }
  }

  if (enemy.hp <= 0) {
    enemy.alive = false;
    enemy.hasAttackToken = false;
    enemy.state = 'dying';
    enemy.deathTimer = 0;
    enemy.windupProgress = 0;
    enemy.attackProgress = 0;
    enemy.comboGapProgress = 0;
    enemy.moveSpeedNow = 0;
    enemy.kbVx *= 0.35;
    enemy.kbVz *= 0.35;
    return {
      actualDamage,
      defeated: true,
      interrupted,
      blocked: false,
      shieldBroken: false,
      backstab: isRearHit,
    };
  }

  return {
    actualDamage,
    defeated: false,
    interrupted,
    blocked: false,
    shieldBroken: false,
    backstab: isRearHit,
  };
}

function enterState(e, nextState, durationSec = 0) {
  e.state = nextState;
  e.stateTimer = 0;
  e.stateDuration = durationSec;
  e.windupProgress = 0;
  e.attackProgress = 0;
  e.comboGapProgress = 0;
  if (nextState !== 'attack') {
    e.hasHitPlayer = false;
  }
}

export function stepEnemies(enemies, worldState, combatState, simDt, config) {
  const events = [];
  if (simDt <= 0) return events;

  const char = worldState.character;
  const playerAlive = !combatState.player.dead;

  const sleepDist = config.enemies.sleepDistance ?? 1500;
  const sleepDistSq = sleepDist * sleepDist;
  const maxAttackers = Math.max(1, config.enemies.maxSimultaneousAttackers ?? 2);
  const waitMin = config.enemies.waitOrbitMinDist ?? 30;
  const waitMax = config.enemies.waitOrbitMaxDist ?? 50;
  const bossArenaLocked = Boolean(combatState.bossState?.arena?.locked);

  // 1) Uyku mesafesi kontrolü + saldırı sırası (en fazla 2 eşzamanlı saldırgan) dağıtımı
  _awakeAliveList.length = 0;
  _tokenCandidates.length = 0;
  let committedTokenCount = 0;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.state === 'dead' || e.state === 'dormant') continue;

    const dxP = char.x - e.x;
    const dzP = char.z - e.z;
    const distSq = dxP * dxP + dzP * dzP;

    if (e.state !== 'dying' && e.state !== 'emerging' && distSq > sleepDistSq) {
      if (!e.sleeping) {
        e.sleeping = true;
        e.hasAttackToken = false;
        e.moveSpeedNow = 0;
        e.kbVx = 0;
        e.kbVz = 0;
        if (e.state === 'windup' || e.state === 'attack' || e.state === 'comboGap') {
          enterState(e, e.patrolPoints ? 'patrol' : 'idle', 0);
        }
      }
      continue;
    }

    e.sleeping = false;
    if (!e.alive) continue;

    _awakeAliveList.push(e);

    if (!playerAlive || e.state === 'emerging' || (e.isBossGuard && !bossArenaLocked)) {
      e.hasAttackToken = false;
      continue;
    }

    const isCommittedAttack = e.state === 'windup' || e.state === 'attack' || e.state === 'comboGap';
    if (isCommittedAttack) {
      e.hasAttackToken = true;
      committedTokenCount += 1;
    } else if (e.state === 'chase' || e.state === 'wait') {
      const dist = Math.sqrt(distSq);
      const waitBonus = Math.min(e.waitTimer * 16, 36);
      const chaseHysteresis = e.hasAttackToken ? 8 : 0;
      e._priorityTmp = dist - waitBonus - chaseHysteresis;
      e.hasAttackToken = false;
      _tokenCandidates.push(e);
    } else {
      e.hasAttackToken = false;
    }
  }

  let availableSlots = Math.max(0, maxAttackers - committedTokenCount);
  while (availableSlots > 0 && _tokenCandidates.length > 0) {
    let bestIdx = 0;
    let bestScore = _tokenCandidates[0]._priorityTmp;
    for (let k = 1; k < _tokenCandidates.length; k++) {
      if (_tokenCandidates[k]._priorityTmp < bestScore) {
        bestScore = _tokenCandidates[k]._priorityTmp;
        bestIdx = k;
      }
    }
    const chosen = _tokenCandidates[bestIdx];
    chosen.hasAttackToken = true;
    chosen.waitTimer = 0;
    availableSlots -= 1;
    _tokenCandidates.splice(bestIdx, 1);
  }

  const level = worldState.levelRef || config.level;
  const patrolSpeedRatio = config.enemies.patrolSpeedRatio ?? 0.58;
  const patrolWaitSec = (config.enemies.patrolWaitMs ?? 650) / 1000;

  // 2) Uyanık düşmanların yapay zekası
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.state === 'dead' || e.state === 'dormant' || e.sleeping) continue;

    const spec = e.spec;

    if (e.state === 'dying') {
      e.deathTimer += simDt;
      e.flashTimer = Math.max(0, e.flashTimer - simDt);
      e.shieldBlockFlashTimer = Math.max(0, e.shieldBlockFlashTimer - simDt);

      const kbSpeed = Math.hypot(e.kbVx, e.kbVz);
      if (kbSpeed > 0.05) {
        e.x += e.kbVx * simDt;
        e.z += e.kbVz * simDt;
        const damp = Math.exp(-spec.knockbackDecay * simDt);
        e.kbVx *= damp;
        e.kbVz *= damp;
        resolveCircleAabbCollisions(e, worldState.colliders);
        clampEntityToBounds(e, worldState);
        e.y = getGroundHeightAt(e.x, e.z, level);
      }

      if (e.deathTimer >= e.deathFadeDuration) {
        e.state = 'dead';
        e.visible = false;
      }
      continue;
    }

    e.flashTimer = Math.max(0, e.flashTimer - simDt);
    e.shieldBlockFlashTimer = Math.max(0, e.shieldBlockFlashTimer - simDt);
    e.wobbleTimer = Math.max(0, e.wobbleTimer - simDt);
    e.moveSpeedNow = 0;

    // Geri itilme integrasyonu
    const kbSpeed = Math.hypot(e.kbVx, e.kbVz);
    if (kbSpeed > 0.05) {
      e.x += e.kbVx * simDt;
      e.z += e.kbVz * simDt;
      const damp = Math.exp(-spec.knockbackDecay * simDt);
      e.kbVx *= damp;
      e.kbVz *= damp;
    } else {
      e.kbVx = 0;
      e.kbVz = 0;
    }

    const dxP = char.x - e.x;
    const dzP = char.z - e.z;
    const distToPlayer = Math.hypot(dxP, dzP);
    const toPlayerYaw = distToPlayer > 1e-4 ? Math.atan2(dxP, dzP) : e.yaw;

    const distFromHome = e.patrolPoints
      ? distanceToSegmentXZ(
          e.x,
          e.z,
          e.patrolPoints[0].x,
          e.patrolPoints[0].z,
          e.patrolPoints[1].x,
          e.patrolPoints[1].z
        )
      : Math.hypot(e.spawnX - e.x, e.spawnZ - e.z);

    const guardActiveInArena = e.isBossGuard && bossArenaLocked;
    const outOfLeash = guardActiveInArena
      ? !playerAlive
      : !playerAlive || distFromHome > spec.leashRange || distToPlayer > spec.leashRange;

    if (e.state === 'emerging') {
      e.hasAttackToken = false;
      e.stateTimer += simDt;
      e.emergeProgress = clamp(e.stateTimer / Math.max(e.stateDuration, 1e-4), 0, 1);
      turnToward(e, toPlayerYaw, 6, simDt);
      if (e.stateTimer >= e.stateDuration) {
        e.emergeProgress = 1;
        enterState(e, 'alert', 0.2);
      }
    } else if (e.state === 'idle') {
      if (e.isBossGuard) {
        if (bossArenaLocked && playerAlive) {
          enterState(e, 'alert', 0.12);
        }
      } else if (playerAlive && distToPlayer <= spec.detectRange && distFromHome <= spec.leashRange) {
        enterState(e, 'alert', spec.alertDurationMs / 1000);
      }
    } else if (e.state === 'patrol') {
      if (playerAlive && distToPlayer <= spec.detectRange && distFromHome <= spec.leashRange) {
        enterState(e, 'alert', spec.alertDurationMs / 1000);
      } else if (e.patrolPoints && e.patrolPoints.length >= 2) {
        const pt = e.patrolPoints[e.patrolIndex];
        const dxW = pt.x - e.x;
        const dzW = pt.z - e.z;
        const distW = Math.hypot(dxW, dzW);

        if (e.patrolPauseTimer > 0) {
          e.patrolPauseTimer = Math.max(0, e.patrolPauseTimer - simDt);
          if (distW > 1e-3) {
            turnToward(e, Math.atan2(dxW, dzW), 6, simDt);
          }
        } else if (distW <= 3.0) {
          e.x = pt.x;
          e.z = pt.z;
          e.patrolIndex = (e.patrolIndex + 1) % e.patrolPoints.length;
          e.patrolPauseTimer = patrolWaitSec;
        } else {
          const targetYaw = Math.atan2(dxW, dzW);
          turnToward(e, targetYaw, 7.5, simDt);
          const spd = spec.moveSpeed * patrolSpeedRatio;
          e.x += (dxW / distW) * spd * simDt;
          e.z += (dzW / distW) * spd * simDt;
          e.moveSpeedNow = spd;
        }
      }
    } else if (e.state === 'alert') {
      turnToward(e, toPlayerYaw, 10, simDt);
      e.stateTimer += simDt;
      if (outOfLeash) {
        enterState(e, 'return', 0);
      } else if (e.stateTimer >= e.stateDuration) {
        enterState(e, 'chase', 0);
      }
    } else if (e.state === 'chase') {
      if (outOfLeash) {
        e.hasAttackToken = false;
        enterState(e, 'return', 0);
      } else if (!e.hasAttackToken) {
        enterState(e, 'wait', 0);
      } else if (distToPlayer <= spec.attackRange + char.radius * 0.55) {
        e.comboHitIndex = 1;
        enterState(e, 'windup', spec.windupMs / 1000);
      } else {
        turnToward(e, toPlayerYaw, 11, simDt);
        const nx = dxP / Math.max(distToPlayer, 1e-4);
        const nz = dzP / Math.max(distToPlayer, 1e-4);
        e.x += nx * spec.moveSpeed * simDt;
        e.z += nz * spec.moveSpeed * simDt;
        e.moveSpeedNow = spec.moveSpeed;
      }
    } else if (e.state === 'wait') {
      if (outOfLeash) {
        e.hasAttackToken = false;
        enterState(e, 'return', 0);
      } else if (e.hasAttackToken) {
        enterState(e, 'chase', 0);
      } else {
        e.waitTimer += simDt;
        e.strafeFlipTimer -= simDt;
        if (e.strafeFlipTimer <= 0) {
          e.strafeDir = -e.strafeDir;
          e.strafeFlipTimer = 2.1 + e.preferredOrbitFrac * 1.4;
        }

        turnToward(e, toPlayerYaw, 10, simDt);

        const toX = dxP / Math.max(distToPlayer, 1e-4);
        const toZ = dzP / Math.max(distToPlayer, 1e-4);
        const sideX = -toZ * e.strafeDir;
        const sideZ = toX * e.strafeDir;

        const targetOrbit = waitMin + (waitMax - waitMin) * (0.2 + 0.6 * e.preferredOrbitFrac);
        let radial = 0;
        let tangent = 0.92;
        let spdRatio = spec.strafeSpeedRatio;

        if (distToPlayer > waitMax) {
          radial = 0.86;
          tangent = 0.45;
          spdRatio = 0.92;
        } else if (distToPlayer < waitMin) {
          radial = -0.85;
          tangent = 0.55;
          spdRatio = 0.82;
        } else {
          radial = clamp((distToPlayer - targetOrbit) / 14, -0.38, 0.38);
          tangent = 0.94;
          spdRatio = spec.strafeSpeedRatio;
        }

        let mx = sideX * tangent + toX * radial;
        let mz = sideZ * tangent + toZ * radial;
        const mLen = Math.hypot(mx, mz) || 1;
        mx /= mLen;
        mz /= mLen;

        const moveSpd = spec.moveSpeed * spdRatio;
        e.x += mx * moveSpd * simDt;
        e.z += mz * moveSpd * simDt;
        e.moveSpeedNow = moveSpd;
      }
    } else if (e.state === 'windup') {
      e.stateTimer += simDt;
      e.windupProgress = clamp(e.stateTimer / Math.max(e.stateDuration, 1e-4), 0, 1);

      // Hazırlığın ilk %45'inde hafif takip; son evrede yön kilitlenir ki oyuncu yuvarlanarak kaçabilsin
      if (e.windupProgress < 0.45) {
        turnToward(e, toPlayerYaw, 9, simDt);
      }

      if (e.stateTimer >= e.stateDuration) {
        enterState(e, 'attack', spec.activeMs / 1000);
        events.push({ type: 'enemySwing', enemyId: e.id, comboHitIndex: e.comboHitIndex || 1 });
      }
    } else if (e.state === 'attack') {
      e.stateTimer += simDt;
      e.attackProgress = clamp(e.stateTimer / Math.max(e.stateDuration, 1e-4), 0, 1);

      if (!e.hasHitPlayer && playerAlive) {
        const fx = Math.sin(e.yaw);
        const fz = Math.cos(e.yaw);
        const halfArcRad = (spec.attackArcDeg * 0.5) * (Math.PI / 180);

        if (distToPlayer <= spec.attackRange + char.radius) {
          let insideArc = true;
          if (distToPlayer > 1e-4) {
            const dot = clamp((dxP * fx + dzP * fz) / distToPlayer, -1, 1);
            const ang = Math.acos(dot);
            const radPad = Math.asin(clamp((char.radius * 0.7) / Math.max(distToPlayer, char.radius), 0, 1));
            insideArc = ang <= halfArcRad + radPad;
          }

          if (insideArc) {
            e.hasHitPlayer = true;
            if (combatState.action.isInvulnerable) {
              events.push({ type: 'enemyEvaded', enemyId: e.id });
            } else {
              const hitDirX = distToPlayer > 1e-4 ? dxP / distToPlayer : fx;
              const hitDirZ = distToPlayer > 1e-4 ? dzP / distToPlayer : fz;
              events.push({
                type: 'enemyHitPlayer',
                enemyId: e.id,
                damage: spec.damage,
                dirX: hitDirX,
                dirZ: hitDirZ,
              });
            }
          }
        }
      }

      if (e.stateTimer >= e.stateDuration) {
        const totalCombo = spec.comboHits || 1;
        if (e.comboHitIndex < totalCombo && playerAlive && !outOfLeash) {
          enterState(e, 'comboGap', (spec.comboGapMs || 250) / 1000);
        } else {
          e.hasAttackToken = false;
          enterState(e, 'recovery', spec.recoveryMs / 1000);
        }
      }
    } else if (e.state === 'comboGap') {
      e.stateTimer += simDt;
      e.comboGapProgress = clamp(e.stateTimer / Math.max(e.stateDuration, 1e-4), 0, 1);

      if (e.comboGapProgress < 0.7) {
        turnToward(e, toPlayerYaw, 10, simDt);
      }

      if (distToPlayer > spec.attackRange * 0.72 && distToPlayer > 1e-4) {
        const stepSpd = spec.moveSpeed * 0.75;
        e.x += (dxP / distToPlayer) * stepSpd * simDt;
        e.z += (dzP / distToPlayer) * stepSpd * simDt;
        e.moveSpeedNow = stepSpd;
      }

      if (!playerAlive || outOfLeash) {
        e.hasAttackToken = false;
        enterState(e, 'return', 0);
      } else if (e.stateTimer >= e.stateDuration) {
        e.comboHitIndex += 1;
        enterState(e, 'attack', spec.activeMs / 1000);
        events.push({ type: 'enemySwing', enemyId: e.id, comboHitIndex: e.comboHitIndex });
      }
    } else if (e.state === 'recovery') {
      e.hasAttackToken = false;
      e.stateTimer += simDt;
      if (e.stateTimer >= e.stateDuration) {
        if (outOfLeash) {
          enterState(e, 'return', 0);
        } else {
          e.strafeDir = -e.strafeDir;
          enterState(e, 'retreat', spec.retreatDurationMs / 1000);
        }
      }
    } else if (e.state === 'stagger') {
      e.hasAttackToken = false;
      e.stateTimer += simDt;
      if (e.stateTimer >= e.stateDuration) {
        if (outOfLeash) {
          enterState(e, 'return', 0);
        } else {
          enterState(e, 'chase', 0);
        }
      }
    } else if (e.state === 'retreat') {
      e.hasAttackToken = false;
      e.stateTimer += simDt;
      if (outOfLeash) {
        enterState(e, 'return', 0);
      } else {
        turnToward(e, toPlayerYaw, 10, simDt);
        const toX = dxP / Math.max(distToPlayer, 1e-4);
        const toZ = dzP / Math.max(distToPlayer, 1e-4);
        const sideX = -toZ * e.strafeDir;
        const sideZ = toX * e.strafeDir;

        const backBias = distToPlayer < spec.attackRange * 1.65 ? -0.48 : 0.08;
        let mx = sideX * 0.88 + toX * backBias;
        let mz = sideZ * 0.88 + toZ * backBias;
        const mLen = Math.hypot(mx, mz) || 1;
        mx /= mLen;
        mz /= mLen;

        const moveSpd = spec.moveSpeed * spec.strafeSpeedRatio;
        e.x += mx * moveSpd * simDt;
        e.z += mz * moveSpd * simDt;
        e.moveSpeedNow = moveSpd;

        if (e.stateTimer >= e.stateDuration) {
          enterState(e, 'chase', 0);
        }
      }
    } else if (e.state === 'return') {
      e.hasAttackToken = false;
      const returnSpd = spec.moveSpeed * 1.1;
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.8 * simDt);

      const retX = e.patrolPoints ? e.patrolPoints[0].x : e.spawnX;
      const retZ = e.patrolPoints ? e.patrolPoints[0].z : e.spawnZ;
      const dxRet = retX - e.x;
      const dzRet = retZ - e.z;
      const distRet = Math.hypot(dxRet, dzRet);

      if (distRet <= 3.5) {
        e.x = retX;
        e.z = retZ;
        e.hp = e.maxHp;
        e.hasTakenDamage = false;
        e.shieldBroken = false;
        if (e.patrolPoints) {
          e.patrolIndex = 1;
          e.patrolPauseTimer = 0.25;
          enterState(e, 'patrol', 0);
        } else {
          enterState(e, 'idle', 0);
        }
      } else {
        const homeYaw = Math.atan2(dxRet, dzRet);
        turnToward(e, homeYaw, 9, simDt);
        const nx = dxRet / distRet;
        const nz = dzRet / distRet;
        e.x += nx * returnSpd * simDt;
        e.z += nz * returnSpd * simDt;
        e.moveSpeedNow = returnSpd;
      }
    }
  }

  // 3) Basit itme / ayırma: yalnızca uyanık (awake) düşmanlar üzerinden çalışır
  const dummies = combatState.dummies;
  const activeBoss = combatState.bossState?.boss?.alive ? combatState.bossState.boss : null;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < _awakeAliveList.length; i++) {
      const a = _awakeAliveList[i];

      for (let j = i + 1; j < _awakeAliveList.length; j++) {
        resolveCircleSeparationPair(a, _awakeAliveList[j], 0.5, 0.5);
      }

      for (let d = 0; d < dummies.length; d++) {
        if (!dummies[d].alive) continue;
        resolveCircleSeparationPair(a, dummies[d], 1, 0);
      }

      if (activeBoss) {
        resolveCircleSeparationPair(a, activeBoss, 1, 0);
      }

      if (playerAlive) {
        resolveCircleSeparationPair(a, char, 0.65, 0.35);
      }

      resolveCircleAabbCollisions(a, worldState.colliders);
      clampEntityToBounds(a, worldState);
    }

    if (playerAlive) {
      resolveCircleAabbCollisions(char, worldState.colliders);
      clampEntityToBounds(char, worldState);
    }
  }

  for (let i = 0; i < _awakeAliveList.length; i++) {
    const a = _awakeAliveList[i];
    a.y = getGroundHeightAt(a.x, a.z, level);
  }
  if (playerAlive) {
    char.y = getGroundHeightAt(char.x, char.z, level);
  }

  return events;
}

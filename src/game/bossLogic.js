import { BOSS_STATE_LABELS, HAVARI_BOSS_DATA } from './bossData.js';
import { getGroundHeightAt } from './levelData.js';
import {
  clampEntityToBounds,
  normalizeAngleDelta,
  resolveCircleAabbCollisions,
  resolveCircleSeparationPair,
  setColliderEnabled,
} from './worldLogic.js';

// Aşama 5A Boss Çerçevesi ve 1. Aşama ("Havari Lordu"):
// - Faz sistemi + tablo tabanlı saldırılar ('cone' | 'circle' | 'line')
// - Durum makinesi: Geride duruyor (reposition), Yaklaşma (approach), Saldırı seçme (chooseAttack),
//   Uyarı (windup), Aktif (active), Kombo arası (hitGap), Toparlanma (recovery), Yan yürüme (strafe)
// - Aynı saldırı üst üste 3 kez seçilmez; hafif vuruşlarla sendelemez.
// - Arenadaki 4 askerle koordinasyon: <= 2 asker kalana ya da hasar alana kadar geride durur;
//   hayatta asker varken canı 1'in altına inmez.

export { BOSS_STATE_LABELS };

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function turnToward(entity, targetYaw, speed, dt) {
  const delta = normalizeAngleDelta(targetYaw - entity.yaw);
  const alpha = 1 - Math.exp(-speed * dt);
  entity.yaw = normalizeAngleDelta(entity.yaw + delta * alpha);
}

function pointToSegmentDistanceXZ(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-6) {
    return Math.hypot(wx, wz);
  }
  const t = clamp((wx * vx + wz * vz) / lenSq, 0, 1);
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return Math.hypot(px - cx, pz - cz);
}

export function countAliveBossGuards(enemies) {
  if (!Array.isArray(enemies)) return 0;
  let count = 0;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e && e.isBossGuard && e.alive) {
      count += 1;
    }
  }
  return count;
}

export function countTotalBossGuards(enemies) {
  if (!Array.isArray(enemies)) return 0;
  let count = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i]?.isBossGuard) count += 1;
  }
  return count;
}

export function selectNextBossAttack(attacks, recentIds = [], maxConsecutive = 2, rng = Math.random) {
  if (!Array.isArray(attacks) || attacks.length === 0) return null;
  if (attacks.length === 1) return attacks[0];

  const limit = Math.max(1, maxConsecutive | 0);
  let blockedId = null;
  if (recentIds.length >= limit) {
    const lastId = recentIds[recentIds.length - 1];
    let streak = true;
    for (let i = 1; i < limit; i++) {
      if (recentIds[recentIds.length - 1 - i] !== lastId) {
        streak = false;
        break;
      }
    }
    if (streak) blockedId = lastId;
  }

  let pool = blockedId ? attacks.filter((a) => a.id !== blockedId) : attacks;
  if (pool.length === 0) pool = attacks;

  let totalWeight = 0;
  for (let i = 0; i < pool.length; i++) {
    totalWeight += Math.max(0.01, pool[i].weight ?? 1);
  }

  let roll = rng() * totalWeight;
  for (let i = 0; i < pool.length; i++) {
    roll -= Math.max(0.01, pool[i].weight ?? 1);
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function isPlayerInBossAttackShape(boss, char, attack, sweepOrigin = null) {
  if (!boss || !char || !attack) return false;

  const fx = Math.sin(boss.yaw);
  const fz = Math.cos(boss.yaw);
  const dx = char.x - boss.x;
  const dz = char.z - boss.z;
  const dist = Math.hypot(dx, dz);

  if (attack.shape === 'circle') {
    return dist <= attack.range + char.radius * 0.85;
  }

  if (attack.shape === 'line') {
    const halfW = (attack.lineWidth || 8) * 0.5 + char.radius * 0.65;
    if (sweepOrigin) {
      const tipDist = Math.max(10, Math.min(attack.range, (attack.range - (attack.moveDistance || 0)) + 4));
      const d = pointToSegmentDistanceXZ(
        char.x,
        char.z,
        sweepOrigin.x,
        sweepOrigin.z,
        boss.x + fx * tipDist,
        boss.z + fz * tipDist
      );
      return d <= halfW;
    }
    const endX = boss.x + fx * attack.range;
    const endZ = boss.z + fz * attack.range;
    return pointToSegmentDistanceXZ(char.x, char.z, boss.x, boss.z, endX, endZ) <= halfW;
  }

  // Varsayılan: 'cone'
  if (dist > attack.range + char.radius * 0.85) return false;
  if (dist <= boss.radius + char.radius * 0.6) return true;
  const halfRad = ((attack.arcAngleDeg || 90) * 0.5) * (Math.PI / 180);
  const dot = clamp((dx * fx + dz * fz) / dist, -1, 1);
  const ang = Math.acos(dot);
  const radPad = Math.asin(clamp((char.radius * 0.7) / Math.max(dist, char.radius), 0, 1));
  return ang <= halfRad + radPad;
}

function clampBossInsideArena(boss, arena, worldState) {
  const margin = boss.radius + 6;
  const southMargin = arena.locked ? boss.radius + 10 : margin;
  const minX = arena.minX + margin;
  const maxX = arena.maxX - margin;
  const minZ = arena.minZ + margin;
  const maxZ = Math.min(arena.maxZ - margin, (arena.gateZ ?? arena.maxZ) - southMargin);

  if (boss.x < minX) boss.x = minX;
  else if (boss.x > maxX) boss.x = maxX;
  if (boss.z < minZ) boss.z = minZ;
  else if (boss.z > maxZ) boss.z = maxZ;

  resolveCircleAabbCollisions(boss, worldState.colliders);
  clampEntityToBounds(boss, worldState);
}

function enterBossState(boss, nextState, durationSec = 0) {
  boss.state = nextState;
  boss.stateTimer = 0;
  boss.stateDuration = Math.max(0, durationSec);
  boss.approachElapsed = 0;
  if (nextState !== 'windup') boss.windupProgress = 0;
  if (nextState !== 'active') boss.attackProgress = 0;
  if (nextState !== 'windup' && nextState !== 'active' && nextState !== 'hitGap') {
    boss.telegraph.active = false;
  }
}

export function createBossState(config) {
  const def = config.level?.boss;
  if (!def) return null;

  const bossCfg = config.boss || {};
  const data = bossCfg.data || HAVARI_BOSS_DATA;
  const phaseOrder = data.phaseOrder || ['phase1_lord'];
  const firstPhaseId = phaseOrder[0];
  const firstPhase = data.phases?.[firstPhaseId] || Object.values(data.phases || {})[0];
  const maxHp = def.maxHp ?? firstPhase?.maxHp ?? 120;

  return {
    data,
    boss: {
      id: def.id,
      name: def.name || firstPhase?.name || 'Havari Lordu',
      isBoss: true,
      phaseIndex: 0,
      phaseId: firstPhase?.id || firstPhaseId,
      phase: firstPhase,
      spawnX: def.x,
      spawnY: def.y ?? 24,
      spawnZ: def.z,
      x: def.x,
      y: def.y ?? 24,
      z: def.z,
      yaw: 0, // Güneye (+Z / kapıya) bakar
      radius: def.radius ?? firstPhase?.radius ?? 4.1,
      height: def.height ?? firstPhase?.height ?? 22,
      hp: maxHp,
      maxHp,
      alive: true,
      visible: true,
      sleeping: false,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 0,
      approachElapsed: 0,
      combatEngaged: false,
      hasTakenDamage: false,
      hasShield: false,
      shieldBroken: false,
      strafeDir: 1,
      recentAttackIds: [],
      currentAttack: null,
      currentAttackId: null,
      currentAttackName: null,
      comboHitIndex: 0,
      hasHitPlayerThisSwing: false,
      windupProgress: 0,
      attackProgress: 0,
      moveSpeedNow: 0,
      telegraph: {
        active: false,
        shape: 'cone',
        range: 16,
        arcAngleDeg: 90,
        lineWidth: 0,
        progress: 0,
        originX: def.x,
        originZ: def.z,
        lockedYaw: 0,
      },
      flashTimer: 0,
      wobbleTimer: 0,
      wobbleDuration: 0.18,
      wobbleDirX: 0,
      wobbleDirZ: 1,
      deathTimer: 0,
      deathFadeDuration: (bossCfg.deathFadeMs ?? 1350) / 1000,
      defeatMessage: def.defeatMessage || firstPhase?.phaseCompleteMessage || bossCfg.defeatMessage || '1. Aşama bitti (test)',
    },
    arena: {
      minX: def.arena.minX,
      maxX: def.arena.maxX,
      minZ: def.arena.minZ,
      maxZ: def.arena.maxZ,
      gateZ: def.arena.gateZ,
      triggerZ: def.arena.triggerZ,
      gateWidth: def.arena.gateWidth,
      gateHeight: def.arena.gateHeight,
      floorY: def.arena.floorY ?? (def.y ?? 24),
      gateColliderId: def.arena.gateColliderId || 'boss-fog-gate',
      locked: false,
      fogVisible: true,
      defeated: false,
      cameraZoomActive: false,
    },
  };
}

export function damageBoss(bossState, worldState, { damage, attackType, dirX, dirZ, config, enemies = null }) {
  const boss = bossState?.boss;
  if (!boss || !boss.alive) {
    return {
      actualDamage: 0,
      defeated: false,
      interrupted: false,
      guardedAtOne: false,
      aliveGuards: countAliveBossGuards(enemies),
    };
  }

  const arena = bossState.arena;
  const phase = boss.phase || HAVARI_BOSS_DATA.phases.phase1_lord;
  const flashMs = config.boss?.flashDurationMs ?? 120;
  const aliveGuards = countAliveBossGuards(enemies);
  const rawDamage = Math.max(0, damage);

  // Hayatta muhafız asker varken lordun canı 1'in altına inemez
  const protectedByGuards = Boolean(phase.protectMinHpWithGuards) && aliveGuards > 0;
  const minAllowedHp = protectedByGuards ? 1 : 0;

  const prevHp = boss.hp;
  const nextHp = Math.max(minAllowedHp, prevHp - rawDamage);
  const actualDamage = Math.max(0, prevHp - nextHp);
  const guardedAtOne = protectedByGuards && (prevHp - rawDamage) < 1;

  boss.hp = nextHp;
  boss.hasTakenDamage = true;
  if (!boss.combatEngaged && arena.locked) {
    boss.combatEngaged = true;
  }

  boss.flashTimer = flashMs / 1000;
  // Hafif veya ağır vuruşlarda sendelemez; sadece kısa görsel darbe tepkisi gösterir
  boss.wobbleDuration = attackType === 'heavy' ? 0.2 : 0.14;
  boss.wobbleTimer = boss.wobbleDuration;
  boss.wobbleDirX = dirX || 0;
  boss.wobbleDirZ = dirZ || 1;

  if (boss.hp <= 0) {
    boss.alive = false;
    boss.state = 'dying';
    boss.stateTimer = 0;
    boss.deathTimer = 0;
    boss.telegraph.active = false;
    boss.currentAttack = null;
    boss.moveSpeedNow = 0;

    arena.locked = false;
    arena.fogVisible = false;
    arena.defeated = true;
    arena.cameraZoomActive = false;
    setColliderEnabled(worldState, arena.gateColliderId, false);

    return {
      actualDamage,
      defeated: true,
      interrupted: false,
      guardedAtOne: false,
      aliveGuards,
    };
  }

  return {
    actualDamage,
    defeated: false,
    interrupted: false,
    guardedAtOne,
    aliveGuards,
  };
}

export function stepBoss(bossState, worldState, combatState, simDt, config = null, rng = Math.random) {
  const events = [];
  if (!bossState) return events;

  const boss = bossState.boss;
  const arena = bossState.arena;
  const phase = boss.phase || HAVARI_BOSS_DATA.phases.phase1_lord;
  const char = worldState.character;
  const playerAlive = !combatState.player.dead;
  const level = worldState.levelRef || config?.level;

  const enemies = combatState.enemies || [];
  const aliveGuards = countAliveBossGuards(enemies);
  boss.aliveGuardsCount = aliveGuards;
  boss.totalGuardsCount = countTotalBossGuards(enemies);

  if (simDt > 0) {
    boss.flashTimer = Math.max(0, boss.flashTimer - simDt);
    boss.wobbleTimer = Math.max(0, boss.wobbleTimer - simDt);

    if (boss.state === 'dying') {
      boss.deathTimer += simDt;
      if (boss.deathTimer >= boss.deathFadeDuration) {
        boss.state = 'dead';
        boss.visible = false;
      }
      return events;
    }
  }

  if (!boss.alive) return events;

  // Sis kapısı tetikleme: oyuncu arenaya geçince arkası kapanır ve dövüş başlar
  const insideTrigger =
    playerAlive &&
    !arena.defeated &&
    char.x >= arena.minX &&
    char.x <= arena.maxX &&
    char.z <= arena.triggerZ &&
    char.z >= arena.minZ;

  if (insideTrigger && !arena.locked) {
    arena.locked = true;
    arena.fogVisible = true;
    arena.cameraZoomActive = true;
    setColliderEnabled(worldState, arena.gateColliderId, true);

    boss.combatEngaged =
      aliveGuards <= (phase.engageGuardThreshold ?? 2) || boss.hasTakenDamage;
    enterBossState(boss, boss.combatEngaged ? 'chooseAttack' : 'reposition', boss.combatEngaged ? 0.06 : 0);

    events.push({
      type: 'bossArenaEntered',
      bossId: boss.id,
      name: boss.name,
      aliveGuards,
    });
  }

  if (simDt <= 0 || !arena.locked) {
    boss.moveSpeedNow = 0;
    return events;
  }

  if (!playerAlive) {
    boss.moveSpeedNow = 0;
    boss.telegraph.active = false;
    return events;
  }

  const dxP = char.x - boss.x;
  const dzP = char.z - boss.z;
  const distToPlayer = Math.hypot(dxP, dzP);
  const toPlayerYaw = distToPlayer > 1e-4 ? Math.atan2(dxP, dzP) : boss.yaw;
  const toX = distToPlayer > 1e-4 ? dxP / distToPlayer : Math.sin(boss.yaw);
  const toZ = distToPlayer > 1e-4 ? dzP / distToPlayer : Math.cos(boss.yaw);

  boss.moveSpeedNow = 0;

  // Askerler <= 2 olunca veya lord hasar alınca doğrudan dövüşe geçer
  if (!boss.combatEngaged && (aliveGuards <= (phase.engageGuardThreshold ?? 2) || boss.hasTakenDamage)) {
    boss.combatEngaged = true;
    enterBossState(boss, 'chooseAttack', 0.06);
  }

  if (boss.state === 'reposition') {
    turnToward(boss, toPlayerYaw, 8, simDt);
    boss.stateTimer += simDt;

    const minDist = phase.repositionMinDist ?? 125;
    const maxDist = phase.repositionMaxDist ?? 185;
    const midDist = (minDist + maxDist) * 0.5;
    const sideX = -toZ * boss.strafeDir;
    const sideZ = toX * boss.strafeDir;

    if (boss.stateTimer > 2.2) {
      boss.stateTimer = 0;
      boss.strafeDir = -boss.strafeDir;
    }

    // Duvarlara sıkışmasını önlemek için arena kuzey merkezine doğru hafif çekim ekle
    const homeBiasX = clamp((boss.spawnX - boss.x) / 140, -0.35, 0.35);
    const homeBiasZ = clamp((boss.spawnZ - boss.z) / 140, -0.35, 0.35);

    let radial = 0;
    if (distToPlayer < minDist) {
      radial = -0.92;
    } else if (distToPlayer > maxDist) {
      radial = 0.85;
    } else {
      radial = clamp((distToPlayer - midDist) / 45, -0.25, 0.25);
    }

    let mx = toX * radial + sideX * 0.72 + homeBiasX * 0.35;
    let mz = toZ * radial + sideZ * 0.72 + homeBiasZ * 0.35;
    const mLen = Math.hypot(mx, mz);
    if (mLen > 1e-3) {
      const spd = (phase.moveSpeed ?? 42) * 0.74;
      boss.x += (mx / mLen) * spd * simDt;
      boss.z += (mz / mLen) * spd * simDt;
      boss.moveSpeedNow = spd;
    }
  } else if (boss.state === 'chooseAttack') {
    if (!boss.currentAttack) {
      const chosen = selectNextBossAttack(
        phase.attacks,
        boss.recentAttackIds,
        phase.maxConsecutiveSameAttack ?? 2,
        rng
      );
      if (chosen) {
        boss.currentAttack = chosen;
        boss.currentAttackId = chosen.id;
        boss.currentAttackName = chosen.name;
        boss.recentAttackIds.push(chosen.id);
        if (boss.recentAttackIds.length > 6) {
          boss.recentAttackIds.shift();
        }
      }
    }

    turnToward(boss, toPlayerYaw, 11, simDt);
    boss.stateTimer += simDt;

    if (boss.stateTimer >= boss.stateDuration && boss.currentAttack) {
      const atk = boss.currentAttack;
      const startRange = atk.engageRange ?? atk.range;
      if (distToPlayer <= startRange) {
        boss.comboHitIndex = 1;
        boss.hasHitPlayerThisSwing = false;
        enterBossState(boss, 'windup', atk.windupMs / 1000);
        boss.telegraph.active = true;
        boss.telegraph.shape = atk.shape;
        boss.telegraph.range = atk.range;
        boss.telegraph.arcAngleDeg = atk.arcAngleDeg || 0;
        boss.telegraph.lineWidth = atk.lineWidth || 0;
        boss.telegraph.progress = 0;
        boss.telegraph.originX = boss.x;
        boss.telegraph.originZ = boss.z;
        boss.telegraph.lockedYaw = boss.yaw;
        events.push({
          type: 'bossTelegraph',
          bossId: boss.id,
          attackId: atk.id,
          attackName: atk.name,
          shape: atk.shape,
          x: boss.x,
          y: boss.y,
          z: boss.z,
        });
      } else {
        enterBossState(boss, 'approach', 0);
      }
    }
  } else if (boss.state === 'approach') {
    const atk = boss.currentAttack;
    if (!atk) {
      enterBossState(boss, 'chooseAttack', 0.05);
    } else {
      boss.approachElapsed += simDt;
      turnToward(boss, toPlayerYaw, 10, simDt);
      const startRange = atk.engageRange ?? atk.range;

      if (distToPlayer <= startRange) {
        boss.comboHitIndex = 1;
        boss.hasHitPlayerThisSwing = false;
        enterBossState(boss, 'windup', atk.windupMs / 1000);
        boss.telegraph.active = true;
        boss.telegraph.shape = atk.shape;
        boss.telegraph.range = atk.range;
        boss.telegraph.arcAngleDeg = atk.arcAngleDeg || 0;
        boss.telegraph.lineWidth = atk.lineWidth || 0;
        boss.telegraph.progress = 0;
        boss.telegraph.originX = boss.x;
        boss.telegraph.originZ = boss.z;
        boss.telegraph.lockedYaw = boss.yaw;
        events.push({
          type: 'bossTelegraph',
          bossId: boss.id,
          attackId: atk.id,
          attackName: atk.name,
          shape: atk.shape,
          x: boss.x,
          y: boss.y,
          z: boss.z,
        });
      } else {
        const spd = phase.moveSpeed ?? 42;
        boss.x += toX * spd * simDt;
        boss.z += toZ * spd * simDt;
        boss.moveSpeedNow = spd;
      }
    }
  } else if (boss.state === 'windup') {
    const atk = boss.currentAttack;
    if (!atk) {
      enterBossState(boss, 'chooseAttack', 0.05);
    } else {
      boss.stateTimer += simDt;
      boss.windupProgress = clamp(boss.stateTimer / Math.max(boss.stateDuration, 1e-4), 0, 1);

      const trackCutoff = atk.trackRatio ?? 0.5;
      if (boss.windupProgress < trackCutoff) {
        turnToward(boss, toPlayerYaw, 10, simDt);
      }

      boss.telegraph.active = true;
      boss.telegraph.shape = atk.shape;
      boss.telegraph.range = atk.range;
      boss.telegraph.arcAngleDeg = atk.arcAngleDeg || 0;
      boss.telegraph.lineWidth = atk.lineWidth || 0;
      boss.telegraph.progress = boss.windupProgress;
      boss.telegraph.originX = boss.x;
      boss.telegraph.originZ = boss.z;
      boss.telegraph.lockedYaw = boss.yaw;

      if (boss.stateTimer >= boss.stateDuration) {
        boss.hasHitPlayerThisSwing = false;
        enterBossState(boss, 'active', atk.activeMs / 1000);
        events.push({
          type: 'bossAttackStart',
          bossId: boss.id,
          attackId: atk.id,
          attackName: atk.name,
          comboHitIndex: boss.comboHitIndex,
          shape: atk.shape,
          x: boss.x,
          y: boss.y,
          z: boss.z,
        });
      }
    }
  } else if (boss.state === 'active') {
    const atk = boss.currentAttack;
    if (!atk) {
      enterBossState(boss, 'recovery', 0.6);
    } else {
      boss.stateTimer += simDt;
      boss.attackProgress = clamp(boss.stateTimer / Math.max(boss.stateDuration, 1e-4), 0, 1);

      const prevX = boss.x;
      const prevZ = boss.z;
      const fx = Math.sin(boss.yaw);
      const fz = Math.cos(boss.yaw);

      if ((atk.moveDistance || 0) > 0) {
        const lungeSpeed = atk.moveDistance / Math.max(boss.stateDuration, 1e-4);
        boss.x += fx * lungeSpeed * simDt;
        boss.z += fz * lungeSpeed * simDt;
        boss.moveSpeedNow = lungeSpeed;
        clampBossInsideArena(boss, arena, worldState);
      }

      boss.telegraph.active = true;
      boss.telegraph.progress = 1;
      if (atk.shape !== 'line' || (atk.moveDistance || 0) <= 0) {
        boss.telegraph.originX = boss.x;
        boss.telegraph.originZ = boss.z;
        boss.telegraph.lockedYaw = boss.yaw;
      }

      if (!boss.hasHitPlayerThisSwing) {
        const sweepOrigin = (atk.moveDistance || 0) > 0 ? { x: prevX, z: prevZ } : null;
        if (isPlayerInBossAttackShape(boss, char, atk, sweepOrigin)) {
          boss.hasHitPlayerThisSwing = true;
          if (combatState.action.isInvulnerable) {
            events.push({ type: 'bossEvaded', bossId: boss.id, attackId: atk.id });
          } else {
            const hitDirX = distToPlayer > 1e-4 ? (char.x - prevX) / Math.max(Math.hypot(char.x - prevX, char.z - prevZ), 1e-4) : fx;
            const hitDirZ = distToPlayer > 1e-4 ? (char.z - prevZ) / Math.max(Math.hypot(char.x - prevX, char.z - prevZ), 1e-4) : fz;
            events.push({
              type: 'bossHitPlayer',
              bossId: boss.id,
              attackId: atk.id,
              attackName: atk.name,
              damage: atk.damage,
              dirX: hitDirX,
              dirZ: hitDirZ,
              isHeavy: atk.damage >= 16,
            });
          }
        }
      }

      if (boss.stateTimer >= boss.stateDuration) {
        const totalHits = atk.hits || 1;
        if (boss.comboHitIndex < totalHits) {
          enterBossState(boss, 'hitGap', (atk.hitGapMs || 200) / 1000);
          boss.telegraph.active = true;
          boss.telegraph.progress = 0.72;
        } else {
          boss.telegraph.active = false;
          enterBossState(boss, 'recovery', atk.recoveryMs / 1000);
        }
      }
    }
  } else if (boss.state === 'hitGap') {
    const atk = boss.currentAttack;
    if (!atk) {
      enterBossState(boss, 'recovery', 0.6);
    } else {
      boss.stateTimer += simDt;
      const gapProg = clamp(boss.stateTimer / Math.max(boss.stateDuration, 1e-4), 0, 1);

      if (gapProg < 0.65) {
        turnToward(boss, toPlayerYaw, 9.5, simDt);
      }

      // Kombonun ikinci vuruşundan önce oyuncu hafifçe açıldıysa küçük bir adım atar
      if (distToPlayer > atk.range * 0.65) {
        const stepSpd = (phase.moveSpeed ?? 42) * 0.55;
        boss.x += toX * stepSpd * simDt;
        boss.z += toZ * stepSpd * simDt;
        boss.moveSpeedNow = stepSpd;
      }

      boss.telegraph.active = true;
      boss.telegraph.progress = 0.55 + gapProg * 0.45;
      boss.telegraph.originX = boss.x;
      boss.telegraph.originZ = boss.z;
      boss.telegraph.lockedYaw = boss.yaw;

      if (boss.stateTimer >= boss.stateDuration) {
        boss.comboHitIndex += 1;
        boss.hasHitPlayerThisSwing = false;
        enterBossState(boss, 'active', atk.activeMs / 1000);
        events.push({
          type: 'bossAttackStart',
          bossId: boss.id,
          attackId: atk.id,
          attackName: atk.name,
          comboHitIndex: boss.comboHitIndex,
          shape: atk.shape,
          x: boss.x,
          y: boss.y,
          z: boss.z,
        });
      }
    }
  } else if (boss.state === 'recovery') {
    boss.telegraph.active = false;
    boss.stateTimer += simDt;
    if (boss.stateTimer >= boss.stateDuration) {
      boss.currentAttack = null;
      boss.strafeDir = -boss.strafeDir;
      const minS = (phase.strafeMinMs ?? 520) / 1000;
      const maxS = (phase.strafeMaxMs ?? 880) / 1000;
      const strafeDur = minS + rng() * Math.max(0.05, maxS - minS);
      enterBossState(boss, 'strafe', strafeDur);
    }
  } else if (boss.state === 'strafe') {
    boss.stateTimer += simDt;
    turnToward(boss, toPlayerYaw, 9, simDt);

    const sideX = -toZ * boss.strafeDir;
    const sideZ = toX * boss.strafeDir;
    let radial = 0;
    if (distToPlayer > 52) radial = 0.65;
    else if (distToPlayer < 26) radial = -0.55;

    let mx = sideX * 0.92 + toX * radial;
    let mz = sideZ * 0.92 + toZ * radial;
    const mLen = Math.hypot(mx, mz) || 1;
    const spd = phase.strafeSpeed ?? 28;
    boss.x += (mx / mLen) * spd * simDt;
    boss.z += (mz / mLen) * spd * simDt;
    boss.moveSpeedNow = spd;

    if (boss.stateTimer >= boss.stateDuration) {
      enterBossState(boss, 'chooseAttack', 0.06);
    }
  } else {
    enterBossState(boss, boss.combatEngaged ? 'chooseAttack' : 'reposition', 0.06);
  }

  clampBossInsideArena(boss, arena, worldState);
  resolveCircleSeparationPair(char, boss, 0.85, 0.15);
  resolveCircleAabbCollisions(char, worldState.colliders);
  clampEntityToBounds(char, worldState);

  boss.y = getGroundHeightAt(boss.x, boss.z, level);
  char.y = getGroundHeightAt(char.x, char.z, level);

  return events;
}

export function resetBossOnPlayerRespawn(bossState, worldState, enemies = null) {
  if (!bossState) return;
  const { boss, arena } = bossState;

  if (arena.defeated) {
    arena.locked = false;
    arena.fogVisible = false;
    arena.cameraZoomActive = false;
    setColliderEnabled(worldState, arena.gateColliderId, false);
    return;
  }

  boss.x = boss.spawnX;
  boss.y = boss.spawnY;
  boss.z = boss.spawnZ;
  boss.yaw = 0;
  boss.hp = boss.maxHp;
  boss.alive = true;
  boss.visible = true;
  boss.state = 'idle';
  boss.stateTimer = 0;
  boss.stateDuration = 0;
  boss.approachElapsed = 0;
  boss.combatEngaged = false;
  boss.hasTakenDamage = false;
  boss.strafeDir = 1;
  boss.recentAttackIds.length = 0;
  boss.currentAttack = null;
  boss.currentAttackId = null;
  boss.currentAttackName = null;
  boss.comboHitIndex = 0;
  boss.hasHitPlayerThisSwing = false;
  boss.windupProgress = 0;
  boss.attackProgress = 0;
  boss.moveSpeedNow = 0;
  boss.telegraph.active = false;
  boss.telegraph.progress = 0;
  boss.flashTimer = 0;
  boss.wobbleTimer = 0;
  boss.deathTimer = 0;
  boss.aliveGuardsCount = countAliveBossGuards(enemies);
  boss.totalGuardsCount = countTotalBossGuards(enemies);

  arena.locked = false;
  arena.fogVisible = true;
  arena.cameraZoomActive = false;
  setColliderEnabled(worldState, arena.gateColliderId, false);
}

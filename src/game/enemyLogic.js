import {
  clampEntityToBounds,
  normalizeAngleDelta,
  resolveCircleAabbCollisions,
  resolveCircleSeparationPair,
} from './worldLogic.js';

// Saf düşman yapay zekası (DOM ve Three.js bağımlılığı içermez):
// Durumlar:
//   idle -> alert -> chase -> windup -> attack -> recovery -> retreat -> chase
//   Herhangi aktif durumdan takip sınırı aşılırsa veya oyuncu ölürse -> return (can doldurup başa döner)
//   Can 0 olunca -> dying (1 sn yıkılıp kaybolma) -> dead

export const ENEMY_STATE_LABELS = Object.freeze({
  idle: 'Bekleme',
  alert: 'Fark etme',
  chase: 'Kovalama',
  windup: 'Saldırı hazırlığı',
  attack: 'Saldırı',
  recovery: 'Toparlanma',
  retreat: 'Geri çekilme',
  return: 'Yerine dönüyor',
  dying: 'Ölüyor',
  dead: 'Öldü',
});

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function turnToward(entity, targetYaw, turnSpeed, dt) {
  const delta = normalizeAngleDelta(targetYaw - entity.yaw);
  const alpha = 1 - Math.exp(-turnSpeed * dt);
  entity.yaw += delta * alpha;
}

export function createEnemiesState(config) {
  const types = config.enemies.types;
  return config.enemies.spawns.map((spawn, idx) => {
    const spec = types[spawn.type];
    if (!spec) {
      throw new Error(`Bilinmeyen düşman tipi: ${spawn.type}`);
    }
    return {
      id: spawn.id,
      typeId: spec.id,
      name: spec.name,
      spec,
      spawnX: spawn.x,
      spawnZ: spawn.z,
      x: spawn.x,
      z: spawn.z,
      yaw: Math.PI * 0.02 * ((idx % 3) - 1), // Başlangıçta hafifçe güneye (+Z) bakar
      radius: spec.radius,
      height: spec.height,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      hasTakenDamage: false,
      alive: true,
      visible: true,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 0,
      strafeDir: idx % 2 === 0 ? 1 : -1,
      hasHitPlayer: false,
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
    };
  });
}

export function resetEnemiesOnPlayerRespawn(enemies, config) {
  const respawnDead = config.combat.death.respawnEnemiesOnPlayerDeath;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const wasDeadOrDying = !e.alive || e.state === 'dying' || e.state === 'dead';

    if (wasDeadOrDying && !respawnDead) {
      e.alive = false;
      e.visible = false;
      e.state = 'dead';
      e.kbVx = 0;
      e.kbVz = 0;
      continue;
    }

    e.x = e.spawnX;
    e.z = e.spawnZ;
    e.yaw = 0;
    e.hp = e.maxHp;
    e.hasTakenDamage = false;
    e.alive = true;
    e.visible = true;
    e.state = 'idle';
    e.stateTimer = 0;
    e.stateDuration = 0;
    e.hasHitPlayer = false;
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
  if (!enemy.alive) return { defeated: false, interrupted: false };

  const spec = enemy.spec;
  enemy.hp = Math.max(0, enemy.hp - damage);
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
  if (enemy.state === 'windup' && enemy.hp > 0) {
    const canInterrupt =
      attackType === 'heavy' ||
      (attackType === 'light' && config.enemies.interruptWindupOnLightHit && spec.interruptibleDuringWindup);
    if (canInterrupt) {
      interrupted = true;
      enemy.state = 'recovery';
      enemy.stateTimer = 0;
      enemy.stateDuration = spec.staggerDurationMs / 1000;
      enemy.windupProgress = 0;
    }
  }

  if (enemy.hp <= 0) {
    enemy.alive = false;
    enemy.state = 'dying';
    enemy.deathTimer = 0;
    enemy.windupProgress = 0;
    enemy.attackProgress = 0;
    enemy.moveSpeedNow = 0;
    enemy.kbVx *= 0.35;
    enemy.kbVz *= 0.35;
    return { defeated: true, interrupted };
  }

  return { defeated: false, interrupted };
}

function enterState(e, nextState, durationSec = 0) {
  e.state = nextState;
  e.stateTimer = 0;
  e.stateDuration = durationSec;
  e.windupProgress = 0;
  e.attackProgress = 0;
  if (nextState !== 'attack') {
    e.hasHitPlayer = false;
  }
}

export function stepEnemies(enemies, worldState, combatState, simDt, config) {
  const events = [];
  if (simDt <= 0) return events;

  const char = worldState.character;
  const playerAlive = !combatState.player.dead;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const spec = e.spec;

    if (e.state === 'dead') continue;

    if (e.state === 'dying') {
      e.deathTimer += simDt;
      e.flashTimer = Math.max(0, e.flashTimer - simDt);

      const kbSpeed = Math.hypot(e.kbVx, e.kbVz);
      if (kbSpeed > 0.05) {
        e.x += e.kbVx * simDt;
        e.z += e.kbVz * simDt;
        const damp = Math.exp(-spec.knockbackDecay * simDt);
        e.kbVx *= damp;
        e.kbVz *= damp;
        resolveCircleAabbCollisions(e, worldState.colliders);
        clampEntityToBounds(e, worldState);
      }

      if (e.deathTimer >= e.deathFadeDuration) {
        e.state = 'dead';
        e.visible = false;
      }
      continue;
    }

    e.flashTimer = Math.max(0, e.flashTimer - simDt);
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

    const dxHome = e.spawnX - e.x;
    const dzHome = e.spawnZ - e.z;
    const distFromHome = Math.hypot(dxHome, dzHome);

    const outOfLeash = !playerAlive || distFromHome > spec.leashRange || distToPlayer > spec.leashRange;

    if (e.state === 'idle') {
      if (playerAlive && distToPlayer <= spec.detectRange && distFromHome <= spec.leashRange) {
        enterState(e, 'alert', spec.alertDurationMs / 1000);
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
        enterState(e, 'return', 0);
      } else if (distToPlayer <= spec.attackRange + char.radius * 0.55) {
        enterState(e, 'windup', spec.windupMs / 1000);
      } else {
        turnToward(e, toPlayerYaw, 11, simDt);
        const nx = dxP / Math.max(distToPlayer, 1e-4);
        const nz = dzP / Math.max(distToPlayer, 1e-4);
        e.x += nx * spec.moveSpeed * simDt;
        e.z += nz * spec.moveSpeed * simDt;
        e.moveSpeedNow = spec.moveSpeed;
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
        events.push({ type: 'enemySwing', enemyId: e.id });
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
        enterState(e, 'recovery', spec.recoveryMs / 1000);
      }
    } else if (e.state === 'recovery') {
      e.stateTimer += simDt;
      if (e.stateTimer >= e.stateDuration) {
        if (outOfLeash) {
          enterState(e, 'return', 0);
        } else {
          e.strafeDir = -e.strafeDir;
          enterState(e, 'retreat', spec.retreatDurationMs / 1000);
        }
      }
    } else if (e.state === 'retreat') {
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
      const returnSpd = spec.moveSpeed * 1.1;
      // Yerine dönerken canını doldurur
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.8 * simDt);

      if (distFromHome <= 3.5) {
        e.x = e.spawnX;
        e.z = e.spawnZ;
        e.hp = e.maxHp;
        e.hasTakenDamage = false;
        enterState(e, 'idle', 0);
      } else {
        const homeYaw = Math.atan2(dxHome, dzHome);
        turnToward(e, homeYaw, 9, simDt);
        const nx = dxHome / distFromHome;
        const nz = dzHome / distFromHome;
        e.x += nx * returnSpd * simDt;
        e.z += nz * returnSpd * simDt;
        e.moveSpeedNow = returnSpd;
      }
    }
  }

  // Basit itme / ayırma: düşman-düşman, düşman-kukla, düşman-oyuncu ve engel çarpışmaları
  const dummies = combatState.dummies;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      if (!a.alive) continue;

      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        if (!b.alive) continue;
        resolveCircleSeparationPair(a, b, 0.5, 0.5);
      }

      for (let d = 0; d < dummies.length; d++) {
        if (!dummies[d].alive) continue;
        resolveCircleSeparationPair(a, dummies[d], 1, 0);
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

  return events;
}

import { normalizeAngleDelta, setColliderEnabled } from './worldLogic.js';

// Aşama 4B Boss Modülü (mevcut enemyLogic yapısından ayrı; Aşama 5'te saldırılarla genişletilecek).
// - Yer tutucu Boss ("Havari"): 300 can, durur, saldırmaz.
// - Sis Kapısı: Oyuncu arenaya girince arkadan kapanır ve kamera uzaklaşır;
//   oyuncu ölürse veya boss ölürse kapı açılır.

export function createBossState(config) {
  const def = config.level?.boss;
  if (!def) return null;

  const bossCfg = config.boss || {};
  return {
    boss: {
      id: def.id,
      name: def.name || 'Havari',
      isBoss: true,
      spawnX: def.x,
      spawnY: def.y ?? 24,
      spawnZ: def.z,
      x: def.x,
      y: def.y ?? 24,
      z: def.z,
      yaw: 0, // Güneye (+Z / girişe) bakar
      radius: def.radius ?? 7.5,
      height: def.height ?? 38,
      hp: def.maxHp ?? 300,
      maxHp: def.maxHp ?? 300,
      alive: true,
      visible: true,
      sleeping: false,
      state: 'idle', // 'idle' | 'engaged' | 'dying' | 'dead'
      hasTakenDamage: false,
      hasShield: false,
      shieldBroken: false,
      flashTimer: 0,
      wobbleTimer: 0,
      wobbleDuration: 0.24,
      wobbleDirX: 0,
      wobbleDirZ: 1,
      deathTimer: 0,
      deathFadeDuration: (bossCfg.deathFadeMs ?? 1200) / 1000,
      defeatMessage: def.defeatMessage || bossCfg.defeatMessage || 'Havari yenildi (test)',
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

export function damageBoss(bossState, worldState, { damage, attackType, dirX, dirZ, config }) {
  const boss = bossState?.boss;
  if (!boss || !boss.alive) {
    return { actualDamage: 0, defeated: false };
  }

  const arena = bossState.arena;
  const flashMs = config.boss?.flashDurationMs ?? 120;
  const actualDamage = Math.max(0, damage);

  boss.hp = Math.max(0, boss.hp - actualDamage);
  boss.hasTakenDamage = true;
  boss.flashTimer = flashMs / 1000;
  boss.wobbleDuration = attackType === 'heavy' ? 0.28 : 0.20;
  boss.wobbleTimer = boss.wobbleDuration;
  boss.wobbleDirX = dirX || 0;
  boss.wobbleDirZ = dirZ || 1;

  if (boss.hp <= 0) {
    boss.alive = false;
    boss.state = 'dying';
    boss.deathTimer = 0;

    arena.locked = false;
    arena.fogVisible = false;
    arena.defeated = true;
    arena.cameraZoomActive = false;
    setColliderEnabled(worldState, arena.gateColliderId, false);

    return {
      actualDamage,
      defeated: true,
    };
  }

  return {
    actualDamage,
    defeated: false,
  };
}

export function stepBoss(bossState, worldState, combatState, simDt) {
  const events = [];
  if (!bossState) return events;

  const boss = bossState.boss;
  const arena = bossState.arena;
  const char = worldState.character;
  const playerAlive = !combatState.player.dead;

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

  // Sis kapısı tetikleme: oyuncu arenaya geçince arkası kapanır ve kamera uzaklaşır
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
    boss.state = 'engaged';
    setColliderEnabled(worldState, arena.gateColliderId, true);
    events.push({
      type: 'bossArenaEntered',
      bossId: boss.id,
      name: boss.name,
    });
  }

  // Yer tutucu boss durur ve saldırmaz; arenadayken sadece yüzünü oyuncuya hafifçe döner
  if (simDt > 0 && arena.locked && playerAlive) {
    const dx = char.x - boss.x;
    const dz = char.z - boss.z;
    if (Math.hypot(dx, dz) > 1e-3) {
      const targetYaw = Math.atan2(dx, dz);
      const delta = normalizeAngleDelta(targetYaw - boss.yaw);
      boss.yaw += delta * (1 - Math.exp(-3.5 * simDt));
    }
  }

  return events;
}

export function resetBossOnPlayerRespawn(bossState, worldState) {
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
  boss.hasTakenDamage = false;
  boss.flashTimer = 0;
  boss.wobbleTimer = 0;
  boss.deathTimer = 0;

  arena.locked = false;
  arena.fogVisible = true;
  arena.cameraZoomActive = false;
  setColliderEnabled(worldState, arena.gateColliderId, false);
}

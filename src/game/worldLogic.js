import { getGroundHeightAt } from './levelData.js';

// Saf oyun mantığı (DOM ve Three.js bağımlılığı içermez).
// Koordinat düzeni:
//   +X = ekran sağı, -X = ekran solu
//   -Z = ekran yukarısı (kameranın baktığı ileri yön), +Z = ekran aşağısı

function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

export function normalizeAngleDelta(angle) {
  let diff = angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function makeBoxCollider({ id, x, z, width, height, depth, kind, color, label, enabled = true, dynamicDoor = false }) {
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  return {
    id: id || '',
    x,
    z,
    width,
    height,
    depth,
    minX: x - halfW,
    maxX: x + halfW,
    minZ: z - halfD,
    maxZ: z + halfD,
    kind,
    color,
    label: label || '',
    enabled: enabled !== false,
    dynamicDoor: Boolean(dynamicDoor),
  };
}

export function createWorldState(config) {
  const colliders = [];

  if (config.level?.colliders) {
    for (const box of config.level.colliders) {
      if (box.collidable === false) continue;
      colliders.push(
        makeBoxCollider({
          id: box.id,
          x: box.x,
          z: box.z,
          width: box.width,
          height: box.height,
          depth: box.depth,
          kind: box.kind || 'obstacle',
          color: box.color ?? config.renderer.obstacleColor,
          enabled: box.enabled !== false,
          dynamicDoor: Boolean(box.dynamicDoor),
        })
      );
    }
  }

  for (const obs of config.obstacles || []) {
    colliders.push(
      makeBoxCollider({
        x: obs.x,
        z: obs.z,
        width: obs.width,
        height: obs.height,
        depth: obs.depth,
        kind: 'obstacle',
        color: config.renderer.obstacleColor,
      })
    );
  }

  for (const tier of config.landmarks || []) {
    const [width, height, depth] = tier.size;
    for (const [dx, dz] of tier.directions) {
      colliders.push(
        makeBoxCollider({
          x: dx * tier.distance,
          z: dz * tier.distance,
          width,
          height,
          depth,
          kind: 'landmark',
          color: tier.color,
          label: tier.label,
        })
      );
    }
  }

  const radius = config.character.radius;
  const worldHalfW = config.world.width * 0.5;
  const worldHalfD = config.world.depth * 0.5;
  const pb = config.world.playableBounds || {
    minX: -worldHalfW,
    maxX: worldHalfW,
    minZ: -worldHalfD,
    maxZ: worldHalfD,
  };

  const bounds = {
    minX: pb.minX + radius,
    maxX: pb.maxX - radius,
    minZ: pb.minZ + radius,
    maxZ: pb.maxZ - radius,
  };

  const spawnX = config.character.spawnX;
  const spawnZ = config.character.spawnZ;

  return {
    worldHalfW,
    worldHalfD,
    playableBounds: pb,
    bounds,
    levelRef: config.level || null,
    colliders,
    character: {
      x: spawnX,
      y: getGroundHeightAt(spawnX, spawnZ, config.level),
      z: spawnZ,
      vx: 0,
      vz: 0,
      yaw: config.character.initialYaw,
      radius,
      height: config.character.height,
      speed: config.character.moveSpeed,
      moveMagnitude: 0,
    },
  };
}

export function getColliderById(worldState, id) {
  if (!worldState?.colliders || !id) return null;
  for (let i = 0; i < worldState.colliders.length; i++) {
    if (worldState.colliders[i].id === id) return worldState.colliders[i];
  }
  return null;
}

export function setColliderEnabled(worldState, id, enabled) {
  const box = getColliderById(worldState, id);
  if (!box) return false;
  box.enabled = Boolean(enabled);
  return true;
}

export function clampEntityToBounds(entity, worldState) {
  const r = entity.radius || 0;
  const pb = worldState.playableBounds;
  const minX = (pb ? pb.minX : -worldState.worldHalfW) + r;
  const maxX = (pb ? pb.maxX : worldState.worldHalfW) - r;
  const minZ = (pb ? pb.minZ : -worldState.worldHalfD) + r;
  const maxZ = (pb ? pb.maxZ : worldState.worldHalfD) - r;
  entity.x = clamp(entity.x, minX, maxX);
  entity.z = clamp(entity.z, minZ, maxZ);
}

export function resolveCircleAabbCollisions(entity, colliders) {
  const r = entity.radius;
  const rSq = r * r;

  for (let pass = 0; pass < 3; pass++) {
    let collided = false;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.enabled === false) continue;
      const ex = entity.x;
      const ez = entity.z;
      if (ex + r <= box.minX || ex - r >= box.maxX || ez + r <= box.minZ || ez - r >= box.maxZ) {
        continue;
      }

      const closestX = clamp(ex, box.minX, box.maxX);
      const closestZ = clamp(ez, box.minZ, box.maxZ);
      const dx = ex - closestX;
      const dz = ez - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq >= rSq) continue;
      collided = true;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = r - dist;
        entity.x += (dx / dist) * push;
        entity.z += (dz / dist) * push;
      } else {
        // Merkez kutunun içinde kaldıysa en yakın kenardan dışarı it.
        const toLeft = Math.abs(ex - box.minX);
        const toRight = Math.abs(box.maxX - ex);
        const toTop = Math.abs(ez - box.minZ);
        const toBottom = Math.abs(box.maxZ - ez);
        const minPen = Math.min(toLeft, toRight, toTop, toBottom);

        if (minPen === toLeft) entity.x = box.minX - r;
        else if (minPen === toRight) entity.x = box.maxX + r;
        else if (minPen === toTop) entity.z = box.minZ - r;
        else entity.z = box.maxZ + r;
      }
    }
    if (!collided) break;
  }
}

export function resolveCircleSeparationPair(a, b, weightA = 0.5, weightB = 0.5) {
  const minDist = a.radius + b.radius;
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return false;

  let nx = 0;
  let nz = 1;
  let push = minDist;
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    nz = dz / dist;
    push = minDist - dist;
  }

  a.x += nx * push * weightA;
  a.z += nz * push * weightA;
  b.x -= nx * push * weightB;
  b.z -= nz * push * weightB;
  return true;
}

export function resolveCircleCircleCollisions(entity, circleTargets) {
  if (!circleTargets || circleTargets.length === 0) return;

  for (let i = 0; i < circleTargets.length; i++) {
    const other = circleTargets[i];
    if (other.alive === false || other.sleeping === true) continue;
    resolveCircleSeparationPair(entity, other, 1, 0);
  }
}

export function stepWorld(worldState, inputMove, dt, config, motionOptions = null) {
  const char = worldState.character;
  const level = worldState.levelRef || config.level;
  if (dt <= 0) {
    char.y = getGroundHeightAt(char.x, char.z, level);
    return;
  }

  const speedMultiplier = motionOptions?.speedMultiplier ?? 1;
  const canTurn = motionOptions?.canTurn ?? true;
  const overrideVelocity = motionOptions?.overrideVelocity ?? null;
  const overrideTargetYaw = motionOptions?.overrideTargetYaw ?? null;
  const extraVelocity = motionOptions?.extraVelocity ?? null;
  const activeDummies = motionOptions?.activeDummies ?? null;
  const activeEnemies = motionOptions?.activeEnemies ?? null;
  const activeBoss = motionOptions?.activeBoss ?? null;

  let mx = inputMove.x || 0;
  let my = inputMove.y || 0;

  const rawMag = Math.hypot(mx, my);
  if (rawMag > 1) {
    mx /= rawMag;
    my /= rawMag;
  }

  const moveMag = Math.min(rawMag, 1);

  if (overrideVelocity) {
    char.vx = overrideVelocity.vx;
    char.vz = overrideVelocity.vz;
    char.moveMagnitude = Math.hypot(char.vx, char.vz) > 1e-4 ? 1 : 0;
  } else {
    char.moveMagnitude = speedMultiplier > 0 ? moveMag : 0;
    // Ekran yukarı (my > 0) => dünya -Z yönü (kameranın baktığı yön).
    const speed = config.character.moveSpeed * speedMultiplier;
    char.vx = mx * speed;
    char.vz = -my * speed;
  }

  const totalVx = char.vx + (extraVelocity?.vx || 0);
  const totalVz = char.vz + (extraVelocity?.vz || 0);
  const velMag = Math.hypot(totalVx, totalVz);

  if (velMag > 1e-4) {
    const stepDistance = velMag * dt;
    const maxStep = Math.max(char.radius * 0.45, 0.5);
    const substeps = Math.max(1, Math.ceil(stepDistance / maxStep));
    const subDt = dt / substeps;

    for (let s = 0; s < substeps; s++) {
      char.x += totalVx * subDt;
      char.z += totalVz * subDt;

      resolveCircleAabbCollisions(char, worldState.colliders);
      resolveCircleCircleCollisions(char, activeDummies);
      resolveCircleCircleCollisions(char, activeEnemies);
      if (activeBoss && activeBoss.alive) {
        resolveCircleSeparationPair(char, activeBoss, 1, 0);
      }
      clampEntityToBounds(char, worldState);
    }
  } else {
    resolveCircleAabbCollisions(char, worldState.colliders);
    resolveCircleCircleCollisions(char, activeDummies);
    resolveCircleCircleCollisions(char, activeEnemies);
    if (activeBoss && activeBoss.alive) {
      resolveCircleSeparationPair(char, activeBoss, 1, 0);
    }
    clampEntityToBounds(char, worldState);
  }

  char.y = getGroundHeightAt(char.x, char.z, level);

  if (canTurn) {
    if (overrideTargetYaw !== null && overrideTargetYaw !== undefined) {
      const deltaYaw = normalizeAngleDelta(overrideTargetYaw - char.yaw);
      const turnAlpha = 1 - Math.exp(-config.character.turnSpeed * 1.4 * dt);
      char.yaw += deltaYaw * turnAlpha;
    } else if (!overrideVelocity && moveMag > 1e-4) {
      // Karakter lokal +Z yönü ön işaretini taşır: atan2(vx, vz) bu ekseni hareket yönüne hizalar.
      const targetYaw = Math.atan2(char.vx, char.vz);
      const deltaYaw = normalizeAngleDelta(targetYaw - char.yaw);
      const turnAlpha = 1 - Math.exp(-config.character.turnSpeed * dt);
      char.yaw += deltaYaw * turnAlpha;
    }
  }
}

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

function makeBoxCollider({ x, z, width, height, depth, kind, color, label }) {
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  return {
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
  };
}

export function createWorldState(config) {
  const colliders = [];

  for (const obs of config.obstacles) {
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

  for (const tier of config.landmarks) {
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
  const bounds = {
    minX: -worldHalfW + radius,
    maxX: worldHalfW - radius,
    minZ: -worldHalfD + radius,
    maxZ: worldHalfD - radius,
  };

  return {
    worldHalfW,
    worldHalfD,
    bounds,
    colliders,
    character: {
      x: config.character.spawnX,
      z: config.character.spawnZ,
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

export function clampEntityToBounds(entity, worldState) {
  const r = entity.radius || 0;
  const minX = -worldState.worldHalfW + r;
  const maxX = worldState.worldHalfW - r;
  const minZ = -worldState.worldHalfD + r;
  const maxZ = worldState.worldHalfD - r;
  entity.x = clamp(entity.x, minX, maxX);
  entity.z = clamp(entity.z, minZ, maxZ);
}

export function resolveCircleAabbCollisions(entity, colliders) {
  const r = entity.radius;
  const rSq = r * r;

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      const closestX = clamp(entity.x, box.minX, box.maxX);
      const closestZ = clamp(entity.z, box.minZ, box.maxZ);
      const dx = entity.x - closestX;
      const dz = entity.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq >= rSq) continue;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = r - dist;
        entity.x += (dx / dist) * push;
        entity.z += (dz / dist) * push;
      } else {
        // Merkez kutunun içinde kaldıysa en yakın kenardan dışarı it.
        const toLeft = Math.abs(entity.x - box.minX);
        const toRight = Math.abs(box.maxX - entity.x);
        const toTop = Math.abs(entity.z - box.minZ);
        const toBottom = Math.abs(box.maxZ - entity.z);
        const minPen = Math.min(toLeft, toRight, toTop, toBottom);

        if (minPen === toLeft) entity.x = box.minX - r;
        else if (minPen === toRight) entity.x = box.maxX + r;
        else if (minPen === toTop) entity.z = box.minZ - r;
        else entity.z = box.maxZ + r;
      }
    }
  }
}

export function resolveCircleCircleCollisions(entity, circleTargets) {
  if (!circleTargets || circleTargets.length === 0) return;

  for (let i = 0; i < circleTargets.length; i++) {
    const other = circleTargets[i];
    if (other.alive === false) continue;

    const minDist = entity.radius + other.radius;
    const dx = entity.x - other.x;
    const dz = entity.z - other.z;
    const distSq = dx * dx + dz * dz;
    if (distSq >= minDist * minDist) continue;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const push = minDist - dist;
      entity.x += (dx / dist) * push;
      entity.z += (dz / dist) * push;
    } else {
      entity.z += minDist;
    }
  }
}

export function stepWorld(worldState, inputMove, dt, config, motionOptions = null) {
  if (dt <= 0) return;

  const char = worldState.character;
  const speedMultiplier = motionOptions?.speedMultiplier ?? 1;
  const canTurn = motionOptions?.canTurn ?? true;
  const overrideVelocity = motionOptions?.overrideVelocity ?? null;
  const overrideTargetYaw = motionOptions?.overrideTargetYaw ?? null;
  const activeDummies = motionOptions?.activeDummies ?? null;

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
    char.moveMagnitude = moveMag;
    // Ekran yukarı (my > 0) => dünya -Z yönü (kameranın baktığı yön).
    const speed = config.character.moveSpeed * speedMultiplier;
    char.vx = mx * speed;
    char.vz = -my * speed;
  }

  const velMag = Math.hypot(char.vx, char.vz);
  if (velMag > 1e-4) {
    const stepDistance = velMag * dt;
    const maxStep = Math.max(char.radius * 0.45, 0.5);
    const substeps = Math.max(1, Math.ceil(stepDistance / maxStep));
    const subDt = dt / substeps;

    for (let s = 0; s < substeps; s++) {
      char.x += char.vx * subDt;
      char.z += char.vz * subDt;

      resolveCircleAabbCollisions(char, worldState.colliders);
      resolveCircleCircleCollisions(char, activeDummies);
      clampEntityToBounds(char, worldState);
    }
  } else {
    resolveCircleAabbCollisions(char, worldState.colliders);
    resolveCircleCircleCollisions(char, activeDummies);
    clampEntityToBounds(char, worldState);
  }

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

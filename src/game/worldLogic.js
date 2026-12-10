// Saf oyun mantığı (DOM ve Three.js bağımlılığı içermez).
// Koordinat düzeni:
//   +X = ekran sağı, -X = ekran solu
//   -Z = ekran yukarısı (kameranın baktığı ileri yön), +Z = ekran aşağısı

function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

function normalizeAngleDelta(angle) {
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
  const bounds = {
    minX: -config.world.width * 0.5 + radius,
    maxX: config.world.width * 0.5 - radius,
    minZ: -config.world.depth * 0.5 + radius,
    maxZ: config.world.depth * 0.5 - radius,
  };

  return {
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

function resolveCircleAabbCollisions(character, colliders) {
  const r = character.radius;
  const rSq = r * r;

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      const closestX = clamp(character.x, box.minX, box.maxX);
      const closestZ = clamp(character.z, box.minZ, box.maxZ);
      const dx = character.x - closestX;
      const dz = character.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq >= rSq) continue;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = r - dist;
        character.x += (dx / dist) * push;
        character.z += (dz / dist) * push;
      } else {
        // Merkez kutunun içinde kaldıysa en yakın kenardan dışarı it.
        const toLeft = Math.abs(character.x - box.minX);
        const toRight = Math.abs(box.maxX - character.x);
        const toTop = Math.abs(character.z - box.minZ);
        const toBottom = Math.abs(box.maxZ - character.z);
        const minPen = Math.min(toLeft, toRight, toTop, toBottom);

        if (minPen === toLeft) character.x = box.minX - r;
        else if (minPen === toRight) character.x = box.maxX + r;
        else if (minPen === toTop) character.z = box.minZ - r;
        else character.z = box.maxZ + r;
      }
    }
  }
}

export function stepWorld(worldState, inputMove, dt, config, combatState = null) {
  if (dt <= 0) return;

  const char = worldState.character;
  let mx = inputMove.x || 0;
  let my = inputMove.y || 0;

  const rawMag = Math.hypot(mx, my);
  if (rawMag > 1) {
    mx /= rawMag;
    my /= rawMag;
  }

  const moveMag = Math.min(rawMag, 1);
  char.moveMagnitude = moveMag;

  const isDodging = Boolean(combatState && combatState.dodge.active);
  const atkPhase = combatState ? combatState.attack.phase : 'idle';
  const isAttacking = atkPhase !== 'idle';

  if (isDodging) {
    const dodgeSpeed = config.dodge.distance / (config.dodge.durationMs / 1000);
    char.vx = combatState.dodge.dirX * dodgeSpeed;
    char.vz = combatState.dodge.dirZ * dodgeSpeed;
  } else {
    const speedScale = isAttacking ? config.combat.attackMoveSpeedRatio : 1;
    const speed = config.character.moveSpeed * speedScale;
    // Ekran yukarı (my > 0) => dünya -Z yönü (kameranın baktığı yön).
    char.vx = mx * speed;
    char.vz = -my * speed;
  }

  const activeColliders = combatState
    ? worldState.colliders.concat(
        combatState.dummies
          .filter((d) => d.alive)
          .map((d) => ({
            minX: d.x - d.radius,
            maxX: d.x + d.radius,
            minZ: d.z - d.radius,
            maxZ: d.z + d.radius,
          }))
      )
    : worldState.colliders;

  if (isDodging || moveMag > 1e-4) {
    const stepDistance = Math.hypot(char.vx * dt, char.vz * dt);
    const maxStep = Math.max(char.radius * 0.45, 0.5);
    const substeps = Math.max(1, Math.ceil(stepDistance / maxStep));
    const subDt = dt / substeps;

    for (let s = 0; s < substeps; s++) {
      char.x += char.vx * subDt;
      char.z += char.vz * subDt;

      resolveCircleAabbCollisions(char, activeColliders);

      char.x = clamp(char.x, worldState.bounds.minX, worldState.bounds.maxX);
      char.z = clamp(char.z, worldState.bounds.minZ, worldState.bounds.maxZ);
    }

    // Saldırı sırasında sadece hazırlık (windup) evresinde dönebilir; yuvarlanmada dönemez.
    const canTurn = !isDodging && (!isAttacking || atkPhase === 'windup');
    if (canTurn && moveMag > 1e-4) {
      const targetYaw = Math.atan2(char.vx, char.vz);
      const deltaYaw = normalizeAngleDelta(targetYaw - char.yaw);
      const turnAlpha = 1 - Math.exp(-config.character.turnSpeed * dt);
      char.yaw += deltaYaw * turnAlpha;
    }
  } else {
    resolveCircleAabbCollisions(char, activeColliders);
    char.x = clamp(char.x, worldState.bounds.minX, worldState.bounds.maxX);
    char.z = clamp(char.z, worldState.bounds.minZ, worldState.bounds.maxZ);
  }
}

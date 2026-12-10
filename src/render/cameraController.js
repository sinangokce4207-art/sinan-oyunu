import * as THREE from '../../vendor/three/three.module.js';
import { getGroundHeightAt } from '../game/levelData.js';

// 2.5D Sabit yönelimli (dönmeyen) perspektif kamera denetleyicisi:
// - Yükseklik açıları: 56° / 64° / 30° / 45° (0° = yatay, 90° = tam tepeden)
// - Yumuşak karakter takibi (yokuş/rampa yüksekliği dahil), yumuşak açı geçişi,
//   boss arenası otomatik uzaklaşması ve hızlı sönen kamera sarsıntısı.

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

export function createCameraController(config, aspect) {
  const camera = new THREE.PerspectiveCamera(
    config.camera.fov,
    Math.max(0.1, aspect),
    config.camera.near,
    config.camera.far
  );

  let angleIndex = config.camera.defaultAngleIndex;
  let currentAngleDeg = config.camera.anglesDeg[angleIndex];
  let targetAngleDeg = currentAngleDeg;

  let userTargetDistance = config.camera.zoom.defaultDistance;
  let currentDistance = userTargetDistance;
  let bossArenaZoomActive = false;

  let followX = config.character.spawnX;
  let followY = getGroundHeightAt(config.character.spawnX, config.character.spawnZ, config.level);
  let followZ = config.character.spawnZ;
  const lookY = config.character.height * 0.5;

  // Kamera sarsıntısı durumu
  let shakeIntensity = 0;
  let shakeDuration = 0.001;
  let shakeRemaining = 0;
  let shakeTime = 0;
  let shakeDirX = 0;
  let shakeDirZ = 0;

  function getEffectiveTargetDistance() {
    if (!bossArenaZoomActive) return userTargetDistance;
    const arenaDist = config.boss?.arenaCameraDistance ?? 245;
    return clamp(
      Math.max(userTargetDistance, arenaDist),
      config.camera.zoom.minDistance,
      config.camera.zoom.maxDistance
    );
  }

  function applyTransform(shakeOffsetX = 0, shakeOffsetY = 0, shakeOffsetZ = 0) {
    const rad = THREE.MathUtils.degToRad(currentAngleDeg);
    const offsetY = currentDistance * Math.sin(rad);
    const offsetZ = currentDistance * Math.cos(rad);

    const lookAtX = followX + shakeOffsetX;
    const lookAtY = followY + lookY + shakeOffsetY;
    const lookAtZ = followZ + shakeOffsetZ;

    camera.position.set(lookAtX, lookAtY + offsetY, lookAtZ + offsetZ);
    camera.lookAt(lookAtX, lookAtY, lookAtZ);
  }

  function addShake(intensity, durationMs, dirX = 0, dirZ = 0) {
    const durSec = Math.max(durationMs / 1000, 0.01);
    const currentPower = shakeRemaining > 0 ? shakeIntensity * (shakeRemaining / shakeDuration) : 0;

    if (intensity >= currentPower) {
      shakeIntensity = intensity;
      shakeDuration = durSec;
      shakeRemaining = durSec;
      shakeTime = 0;
      shakeDirX = dirX;
      shakeDirZ = dirZ;
    } else {
      shakeRemaining = Math.max(shakeRemaining, durSec * 0.65);
    }
  }

  function toggleAngle() {
    angleIndex = (angleIndex + 1) % config.camera.anglesDeg.length;
    targetAngleDeg = config.camera.anglesDeg[angleIndex];
    return targetAngleDeg;
  }

  function adjustZoom(deltaDistance) {
    userTargetDistance = clamp(
      userTargetDistance + deltaDistance,
      config.camera.zoom.minDistance,
      config.camera.zoom.maxDistance
    );
  }

  function setBossArenaZoom(active) {
    bossArenaZoomActive = Boolean(active);
  }

  function snapTo(x, z, y = 0) {
    followX = x;
    followY = y;
    followZ = z;
    shakeRemaining = 0;
    applyTransform(0, 0, 0);
  }

  function resize(width, height) {
    camera.aspect = Math.max(1, width) / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  function update(targetX, targetZ, dt, rawDt = dt, targetY = 0) {
    const effectiveTargetDist = getEffectiveTargetDistance();
    const zoomDt = rawDt > 0 ? rawDt : dt;

    if (dt > 0) {
      const followAlpha = 1 - Math.exp(-config.camera.followSmoothness * dt);
      const angleAlpha = 1 - Math.exp(-config.camera.angleSmoothness * dt);

      followX += (targetX - followX) * followAlpha;
      followY += (targetY - followY) * followAlpha;
      followZ += (targetZ - followZ) * followAlpha;
      currentAngleDeg += (targetAngleDeg - currentAngleDeg) * angleAlpha;
    }

    if (zoomDt > 0) {
      const zoomAlpha = 1 - Math.exp(-config.camera.zoom.smoothness * zoomDt);
      currentDistance += (effectiveTargetDist - currentDistance) * zoomAlpha;
    }

    let shakeOffsetX = 0;
    let shakeOffsetY = 0;
    let shakeOffsetZ = 0;

    if (shakeRemaining > 0 && rawDt > 0) {
      shakeRemaining = Math.max(0, shakeRemaining - rawDt);
      shakeTime += rawDt;

      const tNorm = shakeRemaining / shakeDuration;
      const decay = tNorm * tNorm;
      const freq = config.combat.cameraShake.frequencyHz * Math.PI * 2;
      const amp = shakeIntensity * decay;

      const kick = Math.sin((1 - tNorm) * Math.PI) * 0.55;
      shakeOffsetX = (Math.sin(shakeTime * freq) * 0.78 + shakeDirX * kick) * amp;
      shakeOffsetY = Math.cos(shakeTime * freq * 1.29) * 0.48 * amp;
      shakeOffsetZ = (Math.sin(shakeTime * freq * 1.47) * 0.65 + shakeDirZ * kick) * amp;
    }

    applyTransform(shakeOffsetX, shakeOffsetY, shakeOffsetZ);
  }

  function getState() {
    return {
      angleIndex,
      currentAngleDeg,
      targetAngleDeg,
      currentDistance,
      targetDistance: getEffectiveTargetDistance(),
      userTargetDistance,
      bossArenaZoomActive,
      shakeRemaining,
    };
  }

  applyTransform();

  return {
    camera,
    addShake,
    snapTo,
    toggleAngle,
    adjustZoom,
    setBossArenaZoom,
    resize,
    update,
    getState,
  };
}

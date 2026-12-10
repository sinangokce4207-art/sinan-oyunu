import * as THREE from '../../vendor/three/three.module.js';

// 2.5D Sabit yönelimli (dönmeyen) perspektif kamera denetleyicisi:
// - Yükseklik açıları: 56° ve 64° (0° = yatay, 90° = tam tepeden)
// - Yumuşak karakter takibi, yumuşak açı geçişi ve sınırlı yumuşak yakınlaştırma.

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

  let currentDistance = config.camera.zoom.defaultDistance;
  let targetDistance = currentDistance;

  let followX = config.character.spawnX;
  let followZ = config.character.spawnZ;
  const lookY = config.character.height * 0.5;

  let shakeIntensity = 0;
  let shakeOffsetX = 0;
  let shakeOffsetY = 0;

  function applyTransform() {
    const rad = THREE.MathUtils.degToRad(currentAngleDeg);
    const offsetY = currentDistance * Math.sin(rad);
    const offsetZ = currentDistance * Math.cos(rad);

    camera.position.set(
      followX + shakeOffsetX,
      lookY + offsetY + shakeOffsetY,
      followZ + offsetZ
    );
    camera.lookAt(followX + shakeOffsetX, lookY + shakeOffsetY * 0.5, followZ);
  }

  function addShake(intensity) {
    shakeIntensity = Math.max(shakeIntensity, intensity);
  }

  function toggleAngle() {
    angleIndex = (angleIndex + 1) % config.camera.anglesDeg.length;
    targetAngleDeg = config.camera.anglesDeg[angleIndex];
    return targetAngleDeg;
  }

  function adjustZoom(deltaDistance) {
    targetDistance = clamp(
      targetDistance + deltaDistance,
      config.camera.zoom.minDistance,
      config.camera.zoom.maxDistance
    );
  }

  function resize(width, height) {
    camera.aspect = Math.max(1, width) / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  function update(targetX, targetZ, dt) {
    if (dt > 0) {
      const followAlpha = 1 - Math.exp(-config.camera.followSmoothness * dt);
      const angleAlpha = 1 - Math.exp(-config.camera.angleSmoothness * dt);
      const zoomAlpha = 1 - Math.exp(-config.camera.zoom.smoothness * dt);

      followX += (targetX - followX) * followAlpha;
      followZ += (targetZ - followZ) * followAlpha;
      currentAngleDeg += (targetAngleDeg - currentAngleDeg) * angleAlpha;
      currentDistance += (targetDistance - currentDistance) * zoomAlpha;

      if (shakeIntensity > 0.01) {
        shakeOffsetX = (Math.random() * 2 - 1) * shakeIntensity;
        shakeOffsetY = (Math.random() * 2 - 1) * shakeIntensity * 0.7;
        shakeIntensity *= Math.exp(-config.combat.cameraShake.decayRate * dt);
      } else {
        shakeIntensity = 0;
        shakeOffsetX = 0;
        shakeOffsetY = 0;
      }
    }

    applyTransform();
  }

  function getState() {
    return {
      angleIndex,
      currentAngleDeg,
      targetAngleDeg,
      currentDistance,
      targetDistance,
    };
  }

  applyTransform();

  return {
    camera,
    addShake,
    toggleAngle,
    adjustZoom,
    resize,
    update,
    getState,
  };
}

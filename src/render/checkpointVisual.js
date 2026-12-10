import * as THREE from '../../vendor/three/three.module.js';

// Sahnede parlayan küçük küp kontrol noktaları (aktivasyon menzili: 15 birim).

export function createCheckpointVisuals(config, checkpoints) {
  const group = new THREE.Group();
  group.name = 'CheckpointsRoot';

  const idleColor = config.renderer.checkpointIdleColor;
  const activeColor = config.renderer.checkpointActiveColor;

  const cubeGeo = new THREE.BoxGeometry(4.8, 4.8, 4.8);
  const ringGeo = new THREE.RingGeometry(5.2, 6.4, 28);

  const entries = checkpoints.map((cp) => {
    const root = new THREE.Group();
    root.position.set(cp.x, cp.y || 0, cp.z);
    group.add(root);

    const cubeMat = new THREE.MeshStandardMaterial({
      color: idleColor,
      emissive: idleColor,
      emissiveIntensity: 0.7,
      roughness: 0.25,
      metalness: 0.4,
    });
    const cube = new THREE.Mesh(cubeGeo, cubeMat);
    cube.position.y = 7.2;
    cube.rotation.set(0.45, 0.6, 0.3);
    cube.castShadow = true;
    root.add(cube);

    const ringMat = new THREE.MeshBasicMaterial({
      color: idleColor,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.1;
    root.add(ring);

    return {
      id: cp.id,
      cube,
      cubeMat,
      ringMat,
    };
  });

  let elapsedSec = 0;

  function sync(currentCheckpoints, activeCheckpointId, dt = 0.016) {
    elapsedSec += dt;

    for (let i = 0; i < currentCheckpoints.length; i++) {
      const cp = currentCheckpoints[i];
      const entry = entries[i];
      if (!entry) continue;

      const isActive = cp.id === activeCheckpointId || cp.activated;
      const targetColor = isActive ? activeColor : idleColor;

      entry.cube.position.y = 7.2 + Math.sin(elapsedSec * 2.3 + i * 1.4) * 1.05;
      entry.cube.rotation.y += dt * (isActive ? 1.5 : 0.7);
      entry.cubeMat.color.setHex(targetColor);
      entry.cubeMat.emissive.setHex(targetColor);
      entry.cubeMat.emissiveIntensity = isActive ? 1.55 : 0.72;

      entry.ringMat.color.setHex(targetColor);
      entry.ringMat.opacity = isActive ? 0.68 : 0.32;
    }
  }

  function dispose() {
    cubeGeo.dispose();
    ringGeo.dispose();
    for (const entry of entries) {
      entry.cubeMat.dispose();
      entry.ringMat.dispose();
    }
  }

  return {
    group,
    sync,
    dispose,
  };
}

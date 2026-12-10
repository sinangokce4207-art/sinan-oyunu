import * as THREE from '../../vendor/three/three.module.js';

// Test kuklalarının 3B görseli:
// - Yarıçap 5, boy 20 birim eğitim kuklası silueti
// - Vurulunca kısa beyaz parlama, geri itilme konum takibi, sönümlü sallanma animasyonu
// - Canı bitince gizlenir, yeniden doğunca tekrar görünür.

function createDummyShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.08, half, half, half);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.58, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createDummyVisuals(config, dummies) {
  const group = new THREE.Group();
  group.name = 'TrainingDummies';

  const { dummyBodyColor, dummyTrimColor } = config.renderer;
  const { radius, height, flashDurationMs, wobbleMaxAngleRad } = config.combat.dummies;
  const flashDurSec = Math.max(flashDurationMs / 1000, 1e-4);

  const postGeo = new THREE.CylinderGeometry(1.4, 2.3, 5.5, 12);
  const torsoGeo = new THREE.CylinderGeometry(radius * 0.9, radius * 0.72, 9.6, 16);
  const armGeo = new THREE.BoxGeometry(radius * 2.1, 1.8, 2.2);
  const bandGeo = new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 1.1, 16);
  const headGeo = new THREE.SphereGeometry(radius * 0.56, 14, 12);

  const shadowTex = createDummyShadowTexture();
  const shadowGeo = new THREE.CircleGeometry(radius * 1.4, 24);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });

  const dummyEntries = dummies.map((dummy) => {
    const root = new THREE.Group();
    root.position.set(dummy.x, 0, dummy.z);

    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI * 0.5;
    shadowMesh.position.y = 0.08;
    root.add(shadowMesh);

    const pivot = new THREE.Group();
    root.add(pivot);

    // Her kuklaya bağımsız materyal: vurulunca sadece o kukla beyaz parlar
    const bodyMat = new THREE.MeshStandardMaterial({
      color: dummyBodyColor,
      roughness: 0.78,
      metalness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: dummyTrimColor,
      roughness: 0.48,
      metalness: 0.36,
    });

    const postMesh = new THREE.Mesh(postGeo, trimMat);
    postMesh.position.y = 2.75;
    postMesh.castShadow = true;
    postMesh.receiveShadow = true;
    pivot.add(postMesh);

    const torsoMesh = new THREE.Mesh(torsoGeo, bodyMat);
    torsoMesh.position.y = 10.2;
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    pivot.add(torsoMesh);

    const armMesh = new THREE.Mesh(armGeo, bodyMat);
    armMesh.position.y = 13.4;
    armMesh.castShadow = true;
    armMesh.receiveShadow = true;
    pivot.add(armMesh);

    const bandMesh = new THREE.Mesh(bandGeo, trimMat);
    bandMesh.position.y = 9.2;
    bandMesh.castShadow = true;
    pivot.add(bandMesh);

    const headMesh = new THREE.Mesh(headGeo, bodyMat);
    headMesh.position.y = height - radius * 0.56;
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    pivot.add(headMesh);

    group.add(root);

    return {
      id: dummy.id,
      root,
      pivot,
      materials: [bodyMat, trimMat],
    };
  });

  function sync(currentDummies) {
    for (let i = 0; i < currentDummies.length; i++) {
      const d = currentDummies[i];
      const entry = dummyEntries[i];
      if (!entry) continue;

      entry.root.visible = d.alive;
      if (!d.alive) continue;

      entry.root.position.set(d.x, 0, d.z);

      // Vurulunca kısa beyaz parlama
      const flashRatio = d.flashTimer > 0 ? Math.min(d.flashTimer / flashDurSec, 1) : 0;
      for (const mat of entry.materials) {
        if (flashRatio > 0) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = flashRatio * 1.45;
        } else {
          mat.emissiveIntensity = 0;
        }
      }

      // Vuruş yönüne doğru sönümlü sallanma animasyonu
      if (d.wobbleTimer > 0 && d.wobbleDuration > 0) {
        const progress = 1 - d.wobbleTimer / d.wobbleDuration;
        const kick = Math.sin(Math.min(progress * 9, Math.PI * 0.5));
        const osc = Math.cos(progress * Math.PI * 3.2);
        const damp = Math.exp(-3.2 * progress);
        const tilt = kick * osc * damp * wobbleMaxAngleRad * d.wobbleIntensity;

        entry.pivot.rotation.x = d.wobbleDirZ * tilt;
        entry.pivot.rotation.z = -d.wobbleDirX * tilt;
      } else {
        entry.pivot.rotation.set(0, 0, 0);
      }
    }
  }

  function dispose() {
    postGeo.dispose();
    torsoGeo.dispose();
    armGeo.dispose();
    bandGeo.dispose();
    headGeo.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    shadowTex.dispose();
    for (const entry of dummyEntries) {
      for (const mat of entry.materials) {
        mat.dispose();
      }
    }
  }

  return {
    group,
    sync,
    dispose,
  };
}

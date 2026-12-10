import * as THREE from '../../vendor/three/three.module.js';

// Test kuklalarının 3B görselleştirmesi:
// - Vurulunca beyaz parlama, sallanma animasyonu, üstte can barı ve ölünce gizlenme.

export function createDummyVisuals(dummies) {
  const group = new THREE.Group();
  group.name = 'TestDummies';

  const entries = new Map();
  const disposables = [];

  const barBgGeo = new THREE.PlaneGeometry(11, 1.45);
  const barFillGeo = new THREE.PlaneGeometry(10.2, 0.95);
  const barBgMat = new THREE.MeshBasicMaterial({
    color: 0x11141a,
    transparent: true,
    opacity: 0.82,
    depthTest: false,
  });
  disposables.push(barBgGeo, barFillGeo, barBgMat);

  for (const d of dummies) {
    const root = new THREE.Group();
    root.position.set(d.x, 0, d.z);

    const tiltPivot = new THREE.Group();
    root.add(tiltPivot);

    const bodyGeo = new THREE.CylinderGeometry(d.radius * 0.85, d.radius, d.height * 0.72, 14);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x6b5344,
      roughness: 0.78,
      metalness: 0.12,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.position.y = d.height * 0.36;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    tiltPivot.add(bodyMesh);

    const headGeo = new THREE.SphereGeometry(d.radius * 0.65, 14, 12);
    const headMesh = new THREE.Mesh(headGeo, bodyMat);
    headMesh.position.y = d.height * 0.82;
    headMesh.castShadow = true;
    tiltPivot.add(headMesh);

    // Üstte can barı (kameraya dönük)
    const barGroup = new THREE.Group();
    barGroup.position.set(0, d.height + 4.5, 0);
    root.add(barGroup);

    const bgMesh = new THREE.Mesh(barBgGeo, barBgMat);
    bgMesh.renderOrder = 10;
    barGroup.add(bgMesh);

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0xd94b4b,
      depthTest: false,
    });
    const fillMesh = new THREE.Mesh(barFillGeo, fillMat);
    fillMesh.position.z = 0.02;
    fillMesh.renderOrder = 11;
    barGroup.add(fillMesh);

    group.add(root);
    disposables.push(bodyGeo, bodyMat, headGeo, fillMat);

    entries.set(d.id, {
      root,
      tiltPivot,
      bodyMat,
      barGroup,
      fillMesh,
    });
  }

  function sync(dummiesState, camera) {
    for (const d of dummiesState) {
      const entry = entries.get(d.id);
      if (!entry) continue;

      entry.root.visible = d.alive;
      if (!d.alive) continue;

      entry.root.position.set(d.x, 0, d.z);

      // Beyaz parlama
      if (d.flashTimerMs > 0) {
        entry.bodyMat.emissive.setHex(0xffffff);
        entry.bodyMat.emissiveIntensity = Math.min(1, d.flashTimerMs / 90);
      } else {
        entry.bodyMat.emissive.setHex(0x000000);
        entry.bodyMat.emissiveIntensity = 0;
      }

      // Sallanma animasyonu
      if (d.wobbleTimerMs > 0) {
        const t = d.wobbleTimerMs / 320;
        const swing = Math.sin(t * Math.PI * 3.5) * 0.28 * t;
        // Vuruş yönüne doğru eğilme
        entry.tiltPivot.rotation.x = d.wobbleDirZ * swing;
        entry.tiltPivot.rotation.z = -d.wobbleDirX * swing;
      } else {
        entry.tiltPivot.rotation.set(0, 0, 0);
      }

      // Can barı
      const hpRatio = Math.max(0, Math.min(1, d.hp / d.maxHp));
      entry.fillMesh.scale.x = Math.max(0.001, hpRatio);
      entry.fillMesh.position.x = -(1 - hpRatio) * 5.1;
      entry.barGroup.quaternion.copy(camera.quaternion);
    }
  }

  function dispose() {
    for (const item of disposables) {
      item.dispose();
    }
  }

  return {
    group,
    sync,
    dispose,
  };
}

import * as THREE from '../../vendor/three/three.module.js';

// Düşman 3B görselleri (İskelet):
// - İnce beyaz kapsül gövde, kafatası yüz işareti, elinde küçük kılıç ve yürüyüş salınımı
// - Saldırı hazırlığında kırmızı parlama + yerde net kenar çizgili uyarı vuruş yayı
// - Vurulunca beyaz parlama, sallanma, ölünce yere yıkılıp 1 sn'de kaybolma
// - Hata ayıklama modunda yerde fark etme (120) ve takip sınırı (250) daireleri

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function createContactShadowTexture() {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.06, half, half, half);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createCircleLoopGeometry(radius, segments = 48) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function createSectorBorderGeometry(radius, arcRad, segments = 24) {
  const pts = [new THREE.Vector3(0, 0, 0)];
  const half = arcRad * 0.5;
  for (let i = 0; i <= segments; i++) {
    const a = -half + (i / segments) * arcRad;
    pts.push(new THREE.Vector3(Math.sin(a) * radius, 0, Math.cos(a) * radius));
  }
  pts.push(new THREE.Vector3(0, 0, 0));
  return new THREE.BufferGeometry().setFromPoints(pts);
}

export function createEnemyVisuals(config, enemies) {
  const group = new THREE.Group();
  group.name = 'EnemiesRoot';

  const geometries = [];
  const sharedMaterials = [];
  const perEnemyMaterials = [];

  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };

  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  sharedMaterials.push(shadowMat);

  const detectLineMat = new THREE.LineBasicMaterial({
    color: 0xf2c94c,
    transparent: true,
    opacity: 0.65,
  });
  const leashLineMat = new THREE.LineBasicMaterial({
    color: 0xe05a47,
    transparent: true,
    opacity: 0.5,
  });
  const warnRimMat = new THREE.LineBasicMaterial({
    color: 0xff5a4a,
    transparent: true,
    opacity: 0.9,
  });
  sharedMaterials.push(detectLineMat, leashLineMat, warnRimMat);

  const entries = enemies.map((e, idx) => {
    const spec = e.spec;
    const root = new THREE.Group();
    root.position.set(e.x, 0, e.z);
    group.add(root);

    const shadowGeo = trackGeo(new THREE.CircleGeometry(spec.radius * 1.4, 20));
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI * 0.5;
    shadowMesh.position.y = 0.08;
    root.add(shadowMesh);

    const pivot = new THREE.Group();
    root.add(pivot);

    const boneMat = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: 0.58,
      metalness: 0.08,
      transparent: true,
      opacity: 1,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: spec.trimColor,
      roughness: 0.72,
      metalness: 0.2,
      transparent: true,
      opacity: 1,
    });
    const swordMat = new THREE.MeshStandardMaterial({
      color: spec.swordColor,
      roughness: 0.35,
      metalness: 0.68,
      transparent: true,
      opacity: 1,
    });
    perEnemyMaterials.push(boneMat, trimMat, swordMat);

    // İnce beyaz kapsül gövde
    const capRadius = spec.radius * 0.62;
    const capLen = Math.max(1, spec.height - capRadius * 2 - 2.6);
    const bodyGeo = trackGeo(new THREE.CapsuleGeometry(capRadius, capLen, 6, 14));
    const bodyMesh = new THREE.Mesh(bodyGeo, boneMat);
    bodyMesh.position.y = capRadius + capLen * 0.5;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    pivot.add(bodyMesh);

    // Kaburga şeritleri
    const ribGeo = trackGeo(new THREE.CylinderGeometry(capRadius + 0.16, capRadius + 0.16, 0.85, 14));
    for (const ry of [spec.height * 0.45, spec.height * 0.56]) {
      const rib = new THREE.Mesh(ribGeo, trimMat);
      rib.position.y = ry;
      pivot.add(rib);
    }

    // Kafatası ve ön yüz oyuğu (+Z)
    const skullGeo = trackGeo(new THREE.SphereGeometry(capRadius * 1.15, 12, 10));
    const skullMesh = new THREE.Mesh(skullGeo, boneMat);
    skullMesh.position.y = spec.height - capRadius * 1.15;
    skullMesh.castShadow = true;
    pivot.add(skullMesh);

    const eyeBandGeo = trackGeo(new THREE.BoxGeometry(capRadius * 1.55, 0.75, 0.8));
    const eyeBand = new THREE.Mesh(eyeBandGeo, trimMat);
    eyeBand.position.set(0, spec.height - capRadius * 1.15, capRadius * 0.92);
    pivot.add(eyeBand);

    // Elindeki küçük kılıç (+Z)
    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(0, spec.height * 0.54, 0);
    pivot.add(weaponPivot);

    const bladeGeo = trackGeo(new THREE.BoxGeometry(0.65, 0.3, 6.8));
    const bladeMesh = new THREE.Mesh(bladeGeo, swordMat);
    bladeMesh.position.set(0, 0, capRadius + 3.8);
    bladeMesh.castShadow = true;
    weaponPivot.add(bladeMesh);

    const guardGeo = trackGeo(new THREE.BoxGeometry(2.1, 0.45, 0.55));
    const guardMesh = new THREE.Mesh(guardGeo, trimMat);
    guardMesh.position.set(0, 0, capRadius + 0.75);
    weaponPivot.add(guardMesh);

    // Saldırı uyarısı: yerde vuruş alanı yayı + keskin kırmızı kenar çizgisi
    const arcRad = (spec.attackArcDeg * Math.PI) / 180;
    const warnRadius = spec.attackRange + 0.6;
    const thetaStart = -Math.PI * 0.5 - arcRad * 0.5;
    const warnGeo = trackGeo(new THREE.CircleGeometry(warnRadius, 28, thetaStart, arcRad));

    const warnFrameMat = new THREE.MeshBasicMaterial({
      color: 0xff2b2b,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const warnFillMat = new THREE.MeshBasicMaterial({
      color: 0xff4238,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    perEnemyMaterials.push(warnFrameMat, warnFillMat);

    const warnFrameMesh = new THREE.Mesh(warnGeo, warnFrameMat);
    warnFrameMesh.rotation.x = -Math.PI * 0.5;
    warnFrameMesh.position.y = 0.14;
    warnFrameMesh.visible = false;
    root.add(warnFrameMesh);

    const warnFillMesh = new THREE.Mesh(warnGeo, warnFillMat);
    warnFillMesh.rotation.x = -Math.PI * 0.5;
    warnFillMesh.position.y = 0.16;
    warnFillMesh.visible = false;
    root.add(warnFillMesh);

    const warnRimGeo = trackGeo(createSectorBorderGeometry(warnRadius, arcRad, 24));
    const warnRimLine = new THREE.Line(warnRimGeo, warnRimMat);
    warnRimLine.position.y = 0.18;
    warnRimLine.visible = false;
    root.add(warnRimLine);

    // Hata ayıklama daireleri (farketme ve takip sınırı)
    const detectGeo = trackGeo(createCircleLoopGeometry(spec.detectRange, 56));
    const detectLoop = new THREE.LineLoop(detectGeo, detectLineMat);
    detectLoop.position.y = 0.2;
    detectLoop.visible = false;
    root.add(detectLoop);

    const leashGeo = trackGeo(createCircleLoopGeometry(spec.leashRange, 72));
    const leashLoop = new THREE.LineLoop(leashGeo, leashLineMat);
    leashLoop.position.set(e.spawnX, 0.16, e.spawnZ);
    leashLoop.visible = false;
    group.add(leashLoop);

    return {
      root,
      pivot,
      weaponPivot,
      shadowMesh,
      warnFrameMesh,
      warnFillMesh,
      warnRimLine,
      warnFrameMat,
      warnFillMat,
      detectLoop,
      leashLoop,
      walkPhase: idx * 1.3,
      materials: [boneMat, trimMat, swordMat],
    };
  });

  function sync(currentEnemies, debugMode = false, dt = 0.016) {
    for (let i = 0; i < currentEnemies.length; i++) {
      const e = currentEnemies[i];
      const entry = entries[i];
      if (!entry) continue;

      entry.root.visible = e.visible;
      entry.leashLoop.visible = Boolean(debugMode && e.alive);
      if (!e.visible) {
        entry.detectLoop.visible = false;
        continue;
      }

      entry.root.position.set(e.x, 0, e.z);
      entry.root.rotation.y = e.yaw;
      entry.detectLoop.visible = Boolean(debugMode && e.alive);

      // Ölüm yıkılma ve 1 sn kaybolma animasyonu
      if (e.state === 'dying') {
        const deathT = clamp(e.deathTimer / Math.max(e.deathFadeDuration, 1e-4), 0, 1);
        const collapseT = clamp(deathT / 0.35, 0, 1);
        const ease = 1 - Math.pow(1 - collapseT, 2);

        entry.pivot.rotation.set(ease * Math.PI * 0.48, 0, ease * 0.18);
        entry.pivot.position.y = ease * 1.4;
        entry.warnFrameMesh.visible = false;
        entry.warnFillMesh.visible = false;
        entry.warnRimLine.visible = false;
        entry.shadowMesh.visible = deathT < 0.7;

        const alpha = 1 - deathT;
        for (const mat of entry.materials) {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
          mat.opacity = alpha;
        }
        continue;
      }

      entry.shadowMesh.visible = true;
      for (const mat of entry.materials) {
        mat.opacity = 1;
      }

      // Yürüyüş salınımı + vuruş sallanması
      let walkBobY = 0;
      let walkSwayZ = 0;
      if (e.moveSpeedNow > 1) {
        entry.walkPhase += dt * 11;
        walkBobY = Math.abs(Math.sin(entry.walkPhase)) * 0.45;
        walkSwayZ = Math.cos(entry.walkPhase) * 0.05;
      }

      if (e.wobbleTimer > 0 && e.wobbleDuration > 0) {
        const prog = 1 - e.wobbleTimer / e.wobbleDuration;
        const tilt = Math.sin(Math.min(prog * 9, Math.PI * 0.5)) * Math.cos(prog * Math.PI * 3.2) * Math.exp(-3.4 * prog) * 0.28;
        const cosY = Math.cos(e.yaw);
        const sinY = Math.sin(e.yaw);
        const localX = e.wobbleDirX * cosY - e.wobbleDirZ * sinY;
        const localZ = e.wobbleDirX * sinY + e.wobbleDirZ * cosY;
        entry.pivot.position.y = walkBobY;
        entry.pivot.rotation.set(localZ * tilt, 0, -localX * tilt);
      } else {
        entry.pivot.position.y = walkBobY;
        entry.pivot.rotation.set(e.moveSpeedNow > 1 ? 0.07 : 0, 0, walkSwayZ);
      }

      // Kılıç animasyonu ve saldırı uyarısı
      if (e.state === 'windup') {
        const p = clamp(e.windupProgress, 0, 1);
        entry.weaponPivot.rotation.set(-0.35 * p, -0.55 - 0.9 * p, 0);

        const pulse = 0.65 + 0.65 * Math.sin(p * Math.PI * 3) * 0.4 + p * 0.55;
        for (const mat of entry.materials) {
          mat.emissive.setHex(0xff1e1e);
          mat.emissiveIntensity = pulse;
        }

        entry.warnFrameMesh.visible = true;
        entry.warnFillMesh.visible = true;
        entry.warnRimLine.visible = true;
        const fillScale = 0.12 + p * 0.88;
        entry.warnFillMesh.scale.set(fillScale, fillScale, 1);
        entry.warnFrameMat.opacity = 0.22 + 0.12 * p;
        entry.warnFillMat.opacity = 0.35 + 0.28 * p;
      } else if (e.state === 'attack') {
        const p = clamp(e.attackProgress, 0, 1);
        const swingEase = 1 - Math.pow(1 - p, 2);
        entry.weaponPivot.rotation.set(0.05, -1.45 + swingEase * 2.9, 0);
        entry.warnFrameMesh.visible = false;
        entry.warnFillMesh.visible = false;
        entry.warnRimLine.visible = false;
      } else if (e.state === 'recovery') {
        const p = clamp(e.stateTimer / Math.max(e.stateDuration, 1e-4), 0, 1);
        entry.weaponPivot.rotation.set(0.05 + 0.1 * p, 1.45 - 2.0 * p, 0);
        entry.warnFrameMesh.visible = false;
        entry.warnFillMesh.visible = false;
        entry.warnRimLine.visible = false;
      } else {
        entry.weaponPivot.rotation.set(0.18, -0.55, 0);
        entry.warnFrameMesh.visible = false;
        entry.warnFillMesh.visible = false;
        entry.warnRimLine.visible = false;
      }

      // Vurulunca kısa beyaz parlama
      if (e.flashTimer > 0) {
        const flashRatio = clamp(e.flashTimer / Math.max(e.spec.flashDurationMs / 1000, 1e-4), 0, 1);
        for (const mat of entry.materials) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = flashRatio * 1.45;
        }
      } else if (e.state !== 'windup') {
        for (const mat of entry.materials) {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
    }
  }

  function dispose() {
    for (const g of geometries) g.dispose();
    for (const m of sharedMaterials) m.dispose();
    for (const m of perEnemyMaterials) m.dispose();
    shadowTex.dispose();
  }

  return {
    group,
    sync,
    dispose,
  };
}

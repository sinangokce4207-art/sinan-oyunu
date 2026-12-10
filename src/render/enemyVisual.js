import * as THREE from '../../vendor/three/three.module.js';

// Düşman 3B görselleri (İskelet, Zombi, Asker):
// - İskelet: İnce beyaz kapsül gövde, kaburga, kafatası ve küçük kılıç
// - Zombi: İri yeşilimsi geniş kapsül, kambur omuzlar ve iki koluyla ağır balyoz/pençe darbesi
// - Asker: Gri kapsül, miğfer, sağ elde kılıç ve sol önde kırılabilir düz kutu kalkan
// - Saldırı hazırlığında kırmızı parlama + yerde net kenar çizgili uyarı vuruş yayı
// - Uyku mesafesi (>1500 birim) dışında gölge/animasyon güncellemeleri atlanır (30 düşmanda 60 FPS)
// - Odaklanılan düşmanın altında altın dönen hedef halkası gösterilir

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

  // Tip ve yarıçap bazlı geometri paylaşımı (30+ düşmanda bellek ve çizim maliyeti çok düşük kalır)
  const archetypeGeoCache = new Map();
  const circleGeoCache = new Map();

  function getCachedCircleGeo(radius, segments) {
    const key = `${radius.toFixed(2)}:${segments}`;
    let g = circleGeoCache.get(key);
    if (!g) {
      g = trackGeo(createCircleLoopGeometry(radius, segments));
      circleGeoCache.set(key, g);
    }
    return g;
  }

  function getArchetypeGeos(spec) {
    let cached = archetypeGeoCache.get(spec.id);
    if (cached) return cached;

    const arcRad = (spec.attackArcDeg * Math.PI) / 180;
    const warnRadius = spec.attackRange + 0.6;
    const thetaStart = -Math.PI * 0.5 - arcRad * 0.5;
    const warnGeo = trackGeo(new THREE.CircleGeometry(warnRadius, 28, thetaStart, arcRad));
    const warnRimGeo = trackGeo(createSectorBorderGeometry(warnRadius, arcRad, 24));
    const detectGeo = getCachedCircleGeo(spec.detectRange, 52);
    const leashGeo = getCachedCircleGeo(spec.leashRange, 64);

    if (spec.visualKind === 'zombie') {
      const capRadius = spec.radius * 0.78;
      const capLen = Math.max(1, spec.height - capRadius * 2 - 2.4);
      cached = {
        kind: 'zombie',
        capRadius,
        capLen,
        bodyGeo: trackGeo(new THREE.CapsuleGeometry(capRadius, capLen, 6, 14)),
        waistGeo: trackGeo(new THREE.CylinderGeometry(capRadius + 0.24, capRadius + 0.28, 2.8, 14)),
        humpGeo: trackGeo(new THREE.BoxGeometry(capRadius * 2.25, 3.2, capRadius * 1.45)),
        headGeo: trackGeo(new THREE.SphereGeometry(capRadius * 0.88, 12, 10)),
        eyeGeo: trackGeo(new THREE.BoxGeometry(capRadius * 1.15, 0.75, 0.75)),
        armGeo: trackGeo(new THREE.BoxGeometry(1.55, 1.55, 6.2)),
        warnGeo,
        warnRimGeo,
        detectGeo,
        leashGeo,
      };
    } else if (spec.visualKind === 'soldier') {
      const capRadius = spec.radius * 0.68;
      const capLen = Math.max(1, spec.height - capRadius * 2 - 2.6);
      cached = {
        kind: 'soldier',
        capRadius,
        capLen,
        bodyGeo: trackGeo(new THREE.CapsuleGeometry(capRadius, capLen, 6, 14)),
        beltGeo: trackGeo(new THREE.CylinderGeometry(capRadius + 0.2, capRadius + 0.2, 1.35, 14)),
        pauldronGeo: trackGeo(new THREE.BoxGeometry(1.65, 2.0, 2.4)),
        headGeo: trackGeo(new THREE.SphereGeometry(capRadius * 1.05, 12, 10)),
        visorGeo: trackGeo(new THREE.BoxGeometry(capRadius * 1.7, 1.0, 1.25)),
        bladeGeo: trackGeo(new THREE.BoxGeometry(0.7, 0.34, 7.6)),
        guardGeo: trackGeo(new THREE.BoxGeometry(2.3, 0.5, 0.58)),
        shieldPlateGeo: trackGeo(new THREE.BoxGeometry(4.6, 8.8, 0.95)),
        shieldBossGeo: trackGeo(new THREE.BoxGeometry(1.4, 2.2, 1.2)),
        shieldRimGeo: trackGeo(new THREE.BoxGeometry(4.8, 0.68, 1.12)),
        warnGeo,
        warnRimGeo,
        detectGeo,
        leashGeo,
      };
    } else {
      const capRadius = spec.radius * 0.62;
      const capLen = Math.max(1, spec.height - capRadius * 2 - 2.6);
      cached = {
        kind: 'skeleton',
        capRadius,
        capLen,
        bodyGeo: trackGeo(new THREE.CapsuleGeometry(capRadius, capLen, 6, 14)),
        ribGeo: trackGeo(new THREE.CylinderGeometry(capRadius + 0.16, capRadius + 0.16, 0.85, 14)),
        skullGeo: trackGeo(new THREE.SphereGeometry(capRadius * 1.15, 12, 10)),
        eyeBandGeo: trackGeo(new THREE.BoxGeometry(capRadius * 1.55, 0.75, 0.8)),
        bladeGeo: trackGeo(new THREE.BoxGeometry(0.65, 0.3, 6.8)),
        guardGeo: trackGeo(new THREE.BoxGeometry(2.1, 0.45, 0.55)),
        warnGeo,
        warnRimGeo,
        detectGeo,
        leashGeo,
      };
    }

    archetypeGeoCache.set(spec.id, cached);
    return cached;
  }

  const shadowTex = createContactShadowTexture();
  const shadowGeo = trackGeo(new THREE.CircleGeometry(1, 18));
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  sharedMaterials.push(shadowMat);

  const detectLineMat = new THREE.LineBasicMaterial({
    color: 0xf2c94c,
    transparent: true,
    opacity: 0.62,
  });
  const leashLineMat = new THREE.LineBasicMaterial({
    color: 0xe05a47,
    transparent: true,
    opacity: 0.45,
  });
  const warnRimMat = new THREE.LineBasicMaterial({
    color: 0xff5a4a,
    transparent: true,
    opacity: 0.9,
  });
  sharedMaterials.push(detectLineMat, leashLineMat, warnRimMat);

  // Odaklanılan düşmanın zemin halkası (tek paylaşılan 3B işaretçi)
  const lockRingGroup = new THREE.Group();
  lockRingGroup.name = 'LockOnGroundIndicator';
  lockRingGroup.visible = false;

  const lockRingGeo = trackGeo(new THREE.RingGeometry(0.84, 1.0, 32));
  const lockNotchGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.08, 0.28));
  const lockRingMat = new THREE.MeshBasicMaterial({
    color: 0xf7cb5e,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  sharedMaterials.push(lockRingMat);

  const lockRingMesh = new THREE.Mesh(lockRingGeo, lockRingMat);
  lockRingMesh.rotation.x = -Math.PI * 0.5;
  lockRingMesh.position.y = 0.24;
  lockRingGroup.add(lockRingMesh);

  for (const [nx, nz, ry] of [[0, 1.06, 0], [0, -1.06, 0], [1.06, 0, Math.PI * 0.5], [-1.06, 0, Math.PI * 0.5]]) {
    const notch = new THREE.Mesh(lockNotchGeo, lockRingMat);
    notch.position.set(nx, 0.28, nz);
    notch.rotation.y = ry;
    lockRingGroup.add(notch);
  }
  group.add(lockRingGroup);

  const entries = enemies.map((e, idx) => {
    const spec = e.spec;
    const geos = getArchetypeGeos(spec);

    const root = new THREE.Group();
    root.position.set(e.x, 0, e.z);
    group.add(root);

    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI * 0.5;
    shadowMesh.position.y = 0.08;
    shadowMesh.scale.setScalar(spec.radius * 1.42);
    root.add(shadowMesh);

    const pivot = new THREE.Group();
    root.add(pivot);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.visualKind === 'soldier' ? 0.46 : 0.64,
      metalness: spec.visualKind === 'soldier' ? 0.35 : 0.08,
      transparent: true,
      opacity: 1,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: spec.trimColor,
      roughness: 0.7,
      metalness: 0.24,
      transparent: true,
      opacity: 1,
    });
    const weaponMat = new THREE.MeshStandardMaterial({
      color: spec.swordColor,
      roughness: spec.visualKind === 'zombie' ? 0.66 : 0.32,
      metalness: spec.visualKind === 'zombie' ? 0.08 : 0.72,
      transparent: true,
      opacity: 1,
    });
    perEnemyMaterials.push(bodyMat, trimMat, weaponMat);

    const materials = [bodyMat, trimMat, weaponMat];
    const shadowCasters = [];

    const weaponPivot = new THREE.Group();
    pivot.add(weaponPivot);

    let shieldPivot = null;
    let shieldMat = null;

    if (geos.kind === 'zombie') {
      const bodyMesh = new THREE.Mesh(geos.bodyGeo, bodyMat);
      bodyMesh.position.y = geos.capRadius + geos.capLen * 0.5;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      pivot.add(bodyMesh);
      shadowCasters.push(bodyMesh);

      const waistMesh = new THREE.Mesh(geos.waistGeo, trimMat);
      waistMesh.position.y = spec.height * 0.34;
      pivot.add(waistMesh);

      const humpMesh = new THREE.Mesh(geos.humpGeo, trimMat);
      humpMesh.position.set(0, spec.height * 0.66, 0.25);
      humpMesh.rotation.x = 0.14;
      humpMesh.castShadow = true;
      pivot.add(humpMesh);
      shadowCasters.push(humpMesh);

      const headMesh = new THREE.Mesh(geos.headGeo, bodyMat);
      headMesh.position.set(0, spec.height - geos.capRadius * 0.92, 0.8);
      headMesh.castShadow = true;
      pivot.add(headMesh);
      shadowCasters.push(headMesh);

      const eyeMesh = new THREE.Mesh(geos.eyeGeo, trimMat);
      eyeMesh.position.set(0, spec.height - geos.capRadius * 0.88, 0.8 + geos.capRadius * 0.76);
      pivot.add(eyeMesh);

      weaponPivot.position.set(0, spec.height * 0.62, 0);
      for (const side of [-1, 1]) {
        const armMesh = new THREE.Mesh(geos.armGeo, bodyMat);
        armMesh.position.set(side * (geos.capRadius + 0.55), 0, geos.capRadius * 0.75 + 2.1);
        armMesh.castShadow = true;
        weaponPivot.add(armMesh);
        shadowCasters.push(armMesh);
      }
    } else if (geos.kind === 'soldier') {
      const bodyMesh = new THREE.Mesh(geos.bodyGeo, bodyMat);
      bodyMesh.position.y = geos.capRadius + geos.capLen * 0.5;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      pivot.add(bodyMesh);
      shadowCasters.push(bodyMesh);

      const beltMesh = new THREE.Mesh(geos.beltGeo, trimMat);
      beltMesh.position.y = spec.height * 0.42;
      pivot.add(beltMesh);

      for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(geos.pauldronGeo, trimMat);
        pauldron.position.set(side * (geos.capRadius + 0.35), spec.height * 0.69, 0);
        pivot.add(pauldron);
      }

      const headMesh = new THREE.Mesh(geos.headGeo, trimMat);
      headMesh.position.y = spec.height - geos.capRadius * 1.05;
      headMesh.castShadow = true;
      pivot.add(headMesh);
      shadowCasters.push(headMesh);

      const visorMesh = new THREE.Mesh(geos.visorGeo, weaponMat);
      visorMesh.position.set(0, spec.height - geos.capRadius * 1.08, geos.capRadius * 0.78);
      pivot.add(visorMesh);

      weaponPivot.position.set(geos.capRadius * 0.55, spec.height * 0.54, 0);
      const bladeMesh = new THREE.Mesh(geos.bladeGeo, weaponMat);
      bladeMesh.position.set(0, 0, geos.capRadius + 4.0);
      bladeMesh.castShadow = true;
      weaponPivot.add(bladeMesh);
      shadowCasters.push(bladeMesh);

      const guardMesh = new THREE.Mesh(geos.guardGeo, trimMat);
      guardMesh.position.set(0, 0, geos.capRadius + 0.8);
      weaponPivot.add(guardMesh);

      // Sol önde düz kutu kalkan
      shieldMat = new THREE.MeshStandardMaterial({
        color: spec.shieldColor,
        roughness: 0.42,
        metalness: 0.58,
        transparent: true,
        opacity: 1,
      });
      perEnemyMaterials.push(shieldMat);

      shieldPivot = new THREE.Group();
      shieldPivot.position.set(-geos.capRadius * 0.65, spec.height * 0.50, geos.capRadius * 1.15);
      shieldPivot.rotation.y = -0.18;
      pivot.add(shieldPivot);

      const shieldPlate = new THREE.Mesh(geos.shieldPlateGeo, shieldMat);
      shieldPlate.castShadow = true;
      shieldPlate.receiveShadow = true;
      shieldPivot.add(shieldPlate);
      shadowCasters.push(shieldPlate);

      const shieldBoss = new THREE.Mesh(geos.shieldBossGeo, weaponMat);
      shieldPivot.add(shieldBoss);

      const shieldTopRim = new THREE.Mesh(geos.shieldRimGeo, trimMat);
      shieldTopRim.position.y = 4.25;
      shieldPivot.add(shieldTopRim);

      const shieldBotRim = new THREE.Mesh(geos.shieldRimGeo, trimMat);
      shieldBotRim.position.y = -4.25;
      shieldPivot.add(shieldBotRim);
    } else {
      // İskelet
      const bodyMesh = new THREE.Mesh(geos.bodyGeo, bodyMat);
      bodyMesh.position.y = geos.capRadius + geos.capLen * 0.5;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      pivot.add(bodyMesh);
      shadowCasters.push(bodyMesh);

      for (const ry of [spec.height * 0.45, spec.height * 0.56]) {
        const rib = new THREE.Mesh(geos.ribGeo, trimMat);
        rib.position.y = ry;
        pivot.add(rib);
      }

      const skullMesh = new THREE.Mesh(geos.skullGeo, bodyMat);
      skullMesh.position.y = spec.height - geos.capRadius * 1.15;
      skullMesh.castShadow = true;
      pivot.add(skullMesh);
      shadowCasters.push(skullMesh);

      const eyeBand = new THREE.Mesh(geos.eyeBandGeo, trimMat);
      eyeBand.position.set(0, spec.height - geos.capRadius * 1.15, geos.capRadius * 0.92);
      pivot.add(eyeBand);

      weaponPivot.position.set(0, spec.height * 0.54, 0);
      const bladeMesh = new THREE.Mesh(geos.bladeGeo, weaponMat);
      bladeMesh.position.set(0, 0, geos.capRadius + 3.8);
      bladeMesh.castShadow = true;
      weaponPivot.add(bladeMesh);
      shadowCasters.push(bladeMesh);

      const guardMesh = new THREE.Mesh(geos.guardGeo, trimMat);
      guardMesh.position.set(0, 0, geos.capRadius + 0.75);
      weaponPivot.add(guardMesh);
    }

    // Saldırı uyarısı: yerde vuruş alanı yayı + keskin kırmızı kenar çizgisi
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

    const warnFrameMesh = new THREE.Mesh(geos.warnGeo, warnFrameMat);
    warnFrameMesh.rotation.x = -Math.PI * 0.5;
    warnFrameMesh.position.y = 0.14;
    warnFrameMesh.visible = false;
    root.add(warnFrameMesh);

    const warnFillMesh = new THREE.Mesh(geos.warnGeo, warnFillMat);
    warnFillMesh.rotation.x = -Math.PI * 0.5;
    warnFillMesh.position.y = 0.16;
    warnFillMesh.visible = false;
    root.add(warnFillMesh);

    const warnRimLine = new THREE.Line(geos.warnRimGeo, warnRimMat);
    warnRimLine.position.y = 0.18;
    warnRimLine.visible = false;
    root.add(warnRimLine);

    // Hata ayıklama daireleri (farketme ve takip sınırı)
    const detectLoop = new THREE.LineLoop(geos.detectGeo, detectLineMat);
    detectLoop.position.y = 0.2;
    detectLoop.visible = false;
    root.add(detectLoop);

    const leashLoop = new THREE.LineLoop(geos.leashGeo, leashLineMat);
    leashLoop.position.set(e.spawnX, 0.16, e.spawnZ);
    leashLoop.visible = false;
    group.add(leashLoop);

    return {
      kind: geos.kind,
      capRadius: geos.capRadius,
      spec,
      root,
      pivot,
      weaponPivot,
      shieldPivot,
      shieldMat,
      shadowMesh,
      shadowCasters,
      warnFrameMesh,
      warnFillMesh,
      warnRimLine,
      warnFrameMat,
      warnFillMat,
      detectLoop,
      leashLoop,
      walkPhase: idx * 1.3,
      wasSleeping: false,
      materials,
    };
  });

  function sync(currentEnemies, debugMode = false, dt = 0.016, lockedEnemyId = null) {
    // Odaklanılan düşman halkası güncellemesi
    let lockedEnemy = null;
    if (lockedEnemyId) {
      for (let i = 0; i < currentEnemies.length; i++) {
        const candidate = currentEnemies[i];
        if (candidate.id === lockedEnemyId && candidate.alive && candidate.visible && !candidate.sleeping) {
          lockedEnemy = candidate;
          break;
        }
      }
    }

    if (lockedEnemy) {
      lockRingGroup.visible = true;
      lockRingGroup.position.set(lockedEnemy.x, 0, lockedEnemy.z);
      lockRingGroup.scale.setScalar(lockedEnemy.radius * 1.7);
      lockRingGroup.rotation.y += dt * 1.9;
    } else {
      lockRingGroup.visible = false;
    }

    for (let i = 0; i < currentEnemies.length; i++) {
      const e = currentEnemies[i];
      const entry = entries[i];
      if (!entry) continue;

      entry.root.visible = e.visible && e.state !== 'dormant';
      entry.leashLoop.visible = Boolean(debugMode && e.alive && !e.sleeping && e.state !== 'emerging');
      if (!entry.root.visible) {
        entry.detectLoop.visible = false;
        continue;
      }

      // Uyku mesafesi dışındaki düşmanlar animasyon ve materyal döngüsünü tamamen atlar (60 FPS)
      if (e.sleeping) {
        if (!entry.wasSleeping) {
          entry.wasSleeping = true;
          entry.warnFrameMesh.visible = false;
          entry.warnFillMesh.visible = false;
          entry.warnRimLine.visible = false;
          for (let c = 0; c < entry.shadowCasters.length; c++) {
            entry.shadowCasters[c].castShadow = false;
          }
        }
        entry.detectLoop.visible = Boolean(debugMode && e.alive);
        continue;
      }

      if (entry.wasSleeping) {
        entry.wasSleeping = false;
        for (let c = 0; c < entry.shadowCasters.length; c++) {
          entry.shadowCasters[c].castShadow = true;
        }
      }

      entry.root.position.set(e.x, e.y || 0, e.z);
      entry.root.rotation.y = e.yaw;
      entry.detectLoop.visible = Boolean(debugMode && e.alive && e.state !== 'emerging');

      // 1 saniyelik yerden doğma (emerging) animasyonu
      if (e.state === 'emerging') {
        const t = clamp(e.emergeProgress ?? 0, 0, 1);
        const ease = 1 - Math.pow(1 - t, 2.2);
        const depth = (1 - ease) * e.spec.height;
        const rumbleTilt = Math.sin(t * Math.PI * 6) * (1 - t) * 0.16;

        entry.pivot.position.y = -depth;
        entry.pivot.rotation.set(rumbleTilt * 0.7, 0, rumbleTilt);
        entry.weaponPivot.rotation.set(-0.35 * (1 - ease), -0.55, 0);
        entry.warnFrameMesh.visible = false;
        entry.warnFillMesh.visible = false;
        entry.warnRimLine.visible = false;
        entry.shadowMesh.visible = t > 0.2;

        const glow = (1 - t) * 0.75;
        for (const mat of entry.materials) {
          mat.emissive.setHex(0xd8a454);
          mat.emissiveIntensity = glow;
          mat.opacity = 0.25 + ease * 0.75;
        }
        continue;
      }

      // Kalkan görünürlüğü ve blok tepkisi (Asker)
      if (entry.shieldPivot) {
        const shieldShown = e.hasShield && !e.shieldBroken && e.state !== 'dead';
        entry.shieldPivot.visible = shieldShown;
        if (shieldShown) {
          const isStaggered = e.state === 'stagger';
          const blockKick = e.shieldBlockFlashTimer > 0 ? (e.shieldBlockFlashTimer / 0.2) * 0.75 : 0;
          entry.shieldPivot.position.set(
            -entry.capRadius * (isStaggered ? 1.15 : 0.65),
            e.spec.height * 0.50,
            entry.capRadius * 1.15 - blockKick
          );
          entry.shieldPivot.rotation.set(0, isStaggered ? -0.95 : -0.18, isStaggered ? 0.35 : 0);

          if (entry.shieldMat) {
            entry.shieldMat.opacity = e.state === 'dying'
              ? 1 - clamp(e.deathTimer / Math.max(e.deathFadeDuration, 1e-4), 0, 1)
              : 1;
            if (e.shieldBlockFlashTimer > 0) {
              const t = clamp(e.shieldBlockFlashTimer / 0.2, 0, 1);
              entry.shieldMat.emissive.setHex(0x88dcff);
              entry.shieldMat.emissiveIntensity = t * 1.45;
            } else {
              entry.shieldMat.emissive.setHex(0x000000);
              entry.shieldMat.emissiveIntensity = 0;
            }
          }
        }
      }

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
        const stepFreq = entry.kind === 'zombie' ? 7.5 : 11;
        const bobAmp = entry.kind === 'zombie' ? 0.62 : 0.45;
        entry.walkPhase += dt * stepFreq;
        walkBobY = Math.abs(Math.sin(entry.walkPhase)) * bobAmp;
        walkSwayZ = Math.cos(entry.walkPhase) * (entry.kind === 'zombie' ? 0.08 : 0.05);
      }

      if (e.wobbleTimer > 0 && e.wobbleDuration > 0) {
        const prog = 1 - e.wobbleTimer / e.wobbleDuration;
        const tilt =
          Math.sin(Math.min(prog * 9, Math.PI * 0.5)) *
          Math.cos(prog * Math.PI * 3.2) *
          Math.exp(-3.4 * prog) *
          0.28;
        const cosY = Math.cos(e.yaw);
        const sinY = Math.sin(e.yaw);
        const localX = e.wobbleDirX * cosY - e.wobbleDirZ * sinY;
        const localZ = e.wobbleDirX * sinY + e.wobbleDirZ * cosY;
        entry.pivot.position.y = walkBobY;
        entry.pivot.rotation.set(localZ * tilt, 0, -localX * tilt);
      } else if (e.state === 'stagger') {
        const stagP = clamp(e.stateTimer / Math.max(e.stateDuration, 1e-4), 0, 1);
        const recoil = Math.sin(stagP * Math.PI) * -0.26;
        entry.pivot.position.y = 0;
        entry.pivot.rotation.set(recoil, 0, Math.sin(stagP * Math.PI * 3) * 0.08);
      } else {
        const leanForward = entry.kind === 'zombie'
          ? 0.16
          : (e.moveSpeedNow > 1 ? 0.07 : 0);
        entry.pivot.position.y = walkBobY;
        entry.pivot.rotation.set(leanForward, 0, walkSwayZ);
      }

      // Silah / kol animasyonu ve saldırı uyarısı
      const isWindupLike = e.state === 'windup' || e.state === 'comboGap';

      if (e.state === 'windup') {
        const p = clamp(e.windupProgress, 0, 1);
        if (entry.kind === 'zombie') {
          entry.weaponPivot.rotation.set(-1.35 * p, 0, 0);
        } else {
          entry.weaponPivot.rotation.set(-0.35 * p, -0.55 - 0.9 * p, 0);
        }

        const pulseScale = e.spec.warnPulseStrength || 1.0;
        const pulse = (0.65 + 0.55 * Math.sin(p * Math.PI * 3.5) * 0.45 + p * 0.65) * pulseScale;
        for (const mat of entry.materials) {
          mat.emissive.setHex(0xff1e1e);
          mat.emissiveIntensity = pulse;
        }

        entry.warnFrameMesh.visible = true;
        entry.warnFillMesh.visible = true;
        entry.warnRimLine.visible = true;
        const fillScale = 0.12 + p * 0.88;
        entry.warnFillMesh.scale.set(fillScale, fillScale, 1);
        entry.warnFrameMat.opacity = entry.kind === 'zombie' ? 0.34 + 0.14 * p : 0.22 + 0.12 * p;
        entry.warnFillMat.opacity = entry.kind === 'zombie' ? 0.44 + 0.34 * p : 0.35 + 0.28 * p;
      } else if (e.state === 'comboGap') {
        const p = clamp(e.comboGapProgress, 0, 1);
        // 1. vuruştan 2. vuruşa ters kesim için kılıcı karşı tarafta kurar
        entry.weaponPivot.rotation.set(-0.22 * p, 1.45 - 0.15 * p, 0);

        const pulse = 0.72 + p * 0.55;
        for (const mat of entry.materials) {
          mat.emissive.setHex(0xff2c1e);
          mat.emissiveIntensity = pulse;
        }

        entry.warnFrameMesh.visible = true;
        entry.warnFillMesh.visible = true;
        entry.warnRimLine.visible = true;
        const fillScale = 0.22 + p * 0.78;
        entry.warnFillMesh.scale.set(fillScale, fillScale, 1);
        entry.warnFrameMat.opacity = 0.24 + 0.12 * p;
        entry.warnFillMat.opacity = 0.38 + 0.28 * p;
      } else if (e.state === 'attack') {
        const p = clamp(e.attackProgress, 0, 1);
        const swingEase = 1 - Math.pow(1 - p, 2);
        if (entry.kind === 'zombie') {
          entry.weaponPivot.rotation.set(-1.35 + swingEase * 2.2, 0, 0);
        } else if (e.comboHitIndex === 2) {
          entry.weaponPivot.rotation.set(0.06, 1.45 - swingEase * 2.9, 0);
        } else {
          entry.weaponPivot.rotation.set(0.05, -1.45 + swingEase * 2.9, 0);
        }
        entry.warnFrameMesh.visible = false;
        entry.warnFillMesh.visible = false;
        entry.warnRimLine.visible = false;
      } else if (e.state === 'recovery') {
        const p = clamp(e.stateTimer / Math.max(e.stateDuration, 1e-4), 0, 1);
        if (entry.kind === 'zombie') {
          entry.weaponPivot.rotation.set(0.85 * (1 - p), 0, 0);
        } else {
          const endYaw = e.comboHitIndex === 2 ? -1.45 : 1.45;
          entry.weaponPivot.rotation.set(0.05 + 0.1 * p, endYaw + (-0.55 - endYaw) * p, 0);
        }
        entry.warnFrameMesh.visible = false;
        entry.warnFillMesh.visible = false;
        entry.warnRimLine.visible = false;
      } else {
        entry.weaponPivot.rotation.set(entry.kind === 'zombie' ? 0.12 : 0.18, entry.kind === 'zombie' ? 0 : -0.55, 0);
        entry.warnFrameMesh.visible = false;
        entry.warnFillMesh.visible = false;
        entry.warnRimLine.visible = false;
      }

      // Vurulunca kısa beyaz parlama / kalkan blokta normal parlama koruma
      if (e.flashTimer > 0) {
        const flashRatio = clamp(e.flashTimer / Math.max(e.spec.flashDurationMs / 1000, 1e-4), 0, 1);
        for (const mat of entry.materials) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = flashRatio * 1.45;
        }
      } else if (e.state === 'stagger') {
        for (const mat of entry.materials) {
          mat.emissive.setHex(0xd8a454);
          mat.emissiveIntensity = 0.25;
        }
      } else if (!isWindupLike) {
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

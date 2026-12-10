import * as THREE from '../../vendor/three/three.module.js';

// Aşama 4B Boss ("Havari") ve Parlayan Yarı Saydam Sis Kapısı Görseli:
// - Havari: 600x600 kale avlusunun ortasında duran uzun kapsül yer tutucu (300 can, saldırmaz).
// - Sis Kapısı: Arena girişinde parlayan, girilince mühürlenen ve boss/oyuncu ölünce açılan yarı saydam perde.

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

export function createBossVisual(config, bossState) {
  const { boss, arena } = bossState;
  const group = new THREE.Group();
  group.name = 'BossArenaRoot';

  const rCfg = config.renderer || {};
  const bCfg = config.boss || {};

  const geometries = [];
  const materials = [];
  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    materials.push(m);
    return m;
  };

  // === 1. YER TUTUCU BOSS (Havari — uzun koyu kapsül + taç/omuz detayı) ===
  const bossRoot = new THREE.Group();
  bossRoot.position.set(boss.x, boss.y, boss.z);
  group.add(bossRoot);

  const bossPivot = new THREE.Group();
  bossRoot.add(bossPivot);

  const radius = boss.radius;
  const height = boss.height;
  const capLen = Math.max(4, height - radius * 2);

  const bodyMat = trackMat(new THREE.MeshStandardMaterial({
    color: bCfg.bodyColor ?? 0x3b3544,
    roughness: 0.46,
    metalness: 0.42,
    transparent: true,
    opacity: 1,
  }));
  const trimMat = trackMat(new THREE.MeshStandardMaterial({
    color: bCfg.trimColor ?? 0xc99c4a,
    roughness: 0.34,
    metalness: 0.72,
    emissive: 0x3d240b,
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 1,
  }));
  const cloakMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x5c2329,
    roughness: 0.78,
    metalness: 0.08,
    transparent: true,
    opacity: 1,
  }));

  const bodyGeo = trackGeo(new THREE.CapsuleGeometry(radius, capLen, 8, 20));
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.position.y = radius + capLen * 0.5;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bossPivot.add(bodyMesh);

  // Omuz çemberi ve ön yüz işareti
  const collarGeo = trackGeo(new THREE.CylinderGeometry(radius * 1.12, radius * 1.02, 4.2, 16));
  const collarMesh = new THREE.Mesh(collarGeo, trimMat);
  collarMesh.position.y = height * 0.68;
  collarMesh.castShadow = true;
  bossPivot.add(collarMesh);

  const crownGeo = trackGeo(new THREE.CylinderGeometry(radius * 0.62, radius * 0.74, 4.8, 12));
  const crownMesh = new THREE.Mesh(crownGeo, trimMat);
  crownMesh.position.y = height - 1.5;
  crownMesh.castShadow = true;
  bossPivot.add(crownMesh);

  const visorGeo = trackGeo(new THREE.BoxGeometry(radius * 0.9, 1.5, 1.8));
  const visorMesh = new THREE.Mesh(visorGeo, trimMat);
  visorMesh.position.set(0, height - radius * 0.85, radius * 0.86);
  bossPivot.add(visorMesh);

  const drapeGeo = trackGeo(new THREE.BoxGeometry(radius * 1.35, height * 0.58, 2.2));
  const drapeMesh = new THREE.Mesh(drapeGeo, cloakMat);
  drapeMesh.position.set(0, height * 0.38, -radius * 0.86);
  drapeMesh.castShadow = true;
  bossPivot.add(drapeMesh);

  // Zemin gölgesi & F1 hata ayıklama halkası
  const shadowMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0x050608,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  }));
  const shadowGeo = trackGeo(new THREE.CircleGeometry(radius * 1.45, 24));
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI * 0.5;
  shadowMesh.position.y = 0.12;
  bossRoot.add(shadowMesh);

  const dbgRingPts = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    dbgRingPts.push(new THREE.Vector3(Math.cos(a) * (radius + 6), 0.25, Math.sin(a) * (radius + 6)));
  }
  const dbgRingGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(dbgRingPts));
  const dbgRingMat = trackMat(new THREE.LineBasicMaterial({ color: 0xf06e58, transparent: true, opacity: 0.72 }));
  const dbgRing = new THREE.LineLoop(dbgRingGeo, dbgRingMat);
  dbgRing.visible = false;
  bossRoot.add(dbgRing);

  // === 2. PARLAYAN YARI SAYDAM SİS KAPISI (z = -3620, y = 24) ===
  const fogRoot = new THREE.Group();
  fogRoot.position.set(0, arena.floorY, arena.gateZ);
  group.add(fogRoot);

  const fogW = arena.gateWidth;
  const fogH = arena.gateHeight;

  const fogMainMat = trackMat(new THREE.MeshBasicMaterial({
    color: bCfg.fogGateColor ?? 0xbfe2ff,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const fogMainMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(fogW, fogH)), fogMainMat);
  fogMainMesh.position.y = fogH * 0.5;
  fogRoot.add(fogMainMesh);

  const fogCoreMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xffebb8,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const fogCoreMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(fogW * 0.86, fogH * 0.92)), fogCoreMat);
  fogCoreMesh.position.set(0, fogH * 0.48, 0.8);
  fogRoot.add(fogCoreMesh);

  // Şerit halinde dikey parlayan sis dalgaları
  const fogStreaks = [];
  for (let i = 0; i < 4; i++) {
    const sMat = trackMat(new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xdff2ff : 0xffe4a8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const sMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(fogW * 0.18, fogH * 0.94)), sMat);
    sMesh.position.set((-0.34 + i * 0.225) * fogW, fogH * 0.47, (i % 2 === 0 ? -0.6 : 0.6));
    fogRoot.add(sMesh);
    fogStreaks.push({ mesh: sMesh, mat: sMat, phase: i * 1.4, baseX: sMesh.position.x });
  }

  let animTime = 0;
  let fogCurrentAlpha = 1;

  function sync(currentBossState, debugMode = false, simDt = 0.016, rawDt = 0.016) {
    animTime += rawDt;
    const b = currentBossState?.boss;
    const ar = currentBossState?.arena;
    if (!b || !ar) {
      group.visible = false;
      return;
    }
    group.visible = true;

    // 1) Boss modeli güncelleme
    bossRoot.visible = Boolean(b.visible);
    if (b.visible) {
      bossRoot.position.set(b.x, b.y, b.z);
      bossRoot.rotation.y = b.yaw;
      dbgRing.visible = Boolean(debugMode && b.alive);

      const mats = [bodyMat, trimMat, cloakMat];
      if (b.state === 'dying') {
        const deathT = clamp(b.deathTimer / Math.max(b.deathFadeDuration, 1e-4), 0, 1);
        const collapseT = clamp(deathT / 0.45, 0, 1);
        const ease = 1 - Math.pow(1 - collapseT, 2);
        bossPivot.rotation.set(ease * Math.PI * 0.46, 0, ease * 0.16);
        bossPivot.position.y = ease * 3.5;
        shadowMesh.visible = deathT < 0.72;
        const alpha = 1 - deathT;
        for (const m of mats) {
          m.opacity = alpha;
        }
      } else {
        shadowMesh.visible = true;
        if (b.wobbleTimer > 0 && b.wobbleDuration > 0) {
          const prog = 1 - b.wobbleTimer / b.wobbleDuration;
          const tilt = Math.sin(prog * Math.PI * 3.0) * Math.exp(-3.5 * prog) * 0.16;
          bossPivot.rotation.set(b.wobbleDirZ * tilt, 0, -b.wobbleDirX * tilt);
          bossPivot.position.y = 0;
        } else {
          bossPivot.rotation.set(0, 0, 0);
          bossPivot.position.y = Math.sin(animTime * 1.8) * 0.25;
        }

        const flashRatio = b.flashTimer > 0 ? clamp(b.flashTimer / 0.12, 0, 1) : 0;
        bodyMat.emissive.setHex(0xffffff);
        bodyMat.emissiveIntensity = flashRatio * 1.1;
        cloakMat.emissive.setHex(0xffffff);
        cloakMat.emissiveIntensity = flashRatio * 0.9;
        trimMat.emissive.setHex(flashRatio > 0 ? 0xffffff : 0x3d240b);
        trimMat.emissiveIntensity = flashRatio > 0 ? flashRatio * 1.2 : 0.25;
        for (const m of mats) m.opacity = 1;
      }
    }

    // 2) Sis kapısı görseli (girmeden önce davetkar parıltı -> içeride mühür -> zaferde kaybolur)
    const desiredVis = ar.fogVisible ? 1 : 0;
    const fogAlpha = rawDt > 0 ? (1 - Math.exp(-8 * rawDt)) : 1;
    fogCurrentAlpha += (desiredVis - fogCurrentAlpha) * fogAlpha;
    if (fogCurrentAlpha < 0.01) {
      fogRoot.visible = false;
    } else {
      fogRoot.visible = true;
      const pulse = 0.75 + 0.25 * Math.sin(animTime * 2.8);
      const lockedBoost = ar.locked ? 1.85 : 1.0;

      fogMainMat.color.setHex(ar.locked ? 0xffe0b0 : (bCfg.fogGateColor ?? 0xbfe2ff));
      fogMainMat.opacity = clamp((0.26 * lockedBoost + pulse * 0.08) * fogCurrentAlpha, 0, 0.78);
      fogCoreMat.opacity = clamp((0.16 * lockedBoost + pulse * 0.1) * fogCurrentAlpha, 0, 0.62);

      for (let i = 0; i < fogStreaks.length; i++) {
        const s = fogStreaks[i];
        s.mesh.position.x = s.baseX + Math.sin(animTime * 1.4 + s.phase) * 14;
        s.mat.opacity = clamp((0.12 * lockedBoost + 0.07 * Math.sin(animTime * 3.1 + s.phase)) * fogCurrentAlpha, 0, 0.45);
      }
    }
  }

  function dispose() {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  }

  return {
    group,
    sync,
    dispose,
  };
}

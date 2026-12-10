import * as THREE from '../../vendor/three/three.module.js';

// Aşama 5A Boss ("Havari Lordu"), Zemin Saldırı Uyarıları ve Sis Kapısı Görseli:
// - Havari Lordu: ~22 birim boyunda, askerden biraz uzun insan kapsülü; göğsünde parlayan kolye küresi.
// - Uyarı: hazırlık/kombo arası evresinde gövde kırmızı parlar ve yerde saldırı şekli ('cone'|'circle'|'line') görünür.
// - Sis Kapısı: Arena girişinde parlayan, girilince mühürlenen ve aşama bitince açılan yarı saydam perde.

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

export function createBossVisual(config, bossState) {
  const { boss, arena } = bossState;
  const group = new THREE.Group();
  group.name = 'BossArenaRoot';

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

  // === 1. HAVARİ LORDU (22 birim insan kapsülü + zırhlı omuzlar + kılıç + göğüs kolyesi) ===
  const bossRoot = new THREE.Group();
  bossRoot.position.set(boss.x, boss.y, boss.z);
  group.add(bossRoot);

  const bossPivot = new THREE.Group();
  bossRoot.add(bossPivot);

  const radius = boss.radius;
  const height = boss.height;
  const capLen = Math.max(4, height - radius * 2);

  const bodyMat = trackMat(new THREE.MeshStandardMaterial({
    color: bCfg.bodyColor ?? 0x353240,
    roughness: 0.45,
    metalness: 0.46,
    transparent: true,
    opacity: 1,
  }));
  const trimMat = trackMat(new THREE.MeshStandardMaterial({
    color: bCfg.trimColor ?? 0xc99c4a,
    roughness: 0.3,
    metalness: 0.76,
    emissive: 0x3d240b,
    emissiveIntensity: 0.28,
    transparent: true,
    opacity: 1,
  }));
  const cloakMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x621e25,
    roughness: 0.76,
    metalness: 0.08,
    transparent: true,
    opacity: 1,
  }));
  const bladeMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    roughness: 0.24,
    metalness: 0.85,
    emissive: 0x1a1210,
    emissiveIntensity: 0.2,
    transparent: true,
    opacity: 1,
  }));
  const pendantMat = trackMat(new THREE.MeshStandardMaterial({
    color: bCfg.pendantColor ?? 0xffe27a,
    emissive: bCfg.pendantColor ?? 0xffc845,
    emissiveIntensity: 1.5,
    roughness: 0.16,
    metalness: 0.35,
    transparent: true,
    opacity: 1,
  }));
  const pendantHaloMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xffdf80,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));

  // İnsan kapsülü gövde
  const bodyGeo = trackGeo(new THREE.CapsuleGeometry(radius, capLen, 8, 20));
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.position.y = radius + capLen * 0.5;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bossPivot.add(bodyMesh);

  // Lord omuz zırhı ve kemer
  const shoulderGeo = trackGeo(new THREE.BoxGeometry(radius * 2.55, 2.3, radius * 1.42));
  const shoulderMesh = new THREE.Mesh(shoulderGeo, trimMat);
  shoulderMesh.position.y = height * 0.67;
  shoulderMesh.castShadow = true;
  bossPivot.add(shoulderMesh);

  const collarGeo = trackGeo(new THREE.CylinderGeometry(radius * 1.04, radius * 0.96, 1.8, 16));
  const collarMesh = new THREE.Mesh(collarGeo, trimMat);
  collarMesh.position.y = height * 0.72;
  bossPivot.add(collarMesh);

  const beltGeo = trackGeo(new THREE.CylinderGeometry(radius * 1.03, radius * 1.05, 1.4, 16));
  const beltMesh = new THREE.Mesh(beltGeo, trimMat);
  beltMesh.position.y = height * 0.44;
  bossPivot.add(beltMesh);

  // Yüz / miğfer ön işareti + soylu başlık
  const visorGeo = trackGeo(new THREE.BoxGeometry(radius * 0.88, 1.3, 1.3));
  const visorMesh = new THREE.Mesh(visorGeo, trimMat);
  visorMesh.position.set(0, height - radius * 0.9, radius * 0.88);
  bossPivot.add(visorMesh);

  const crownGeo = trackGeo(new THREE.CylinderGeometry(radius * 0.54, radius * 0.68, 2.4, 10));
  const crownMesh = new THREE.Mesh(crownGeo, trimMat);
  crownMesh.position.y = height - 0.6;
  crownMesh.castShadow = true;
  bossPivot.add(crownMesh);

  // Sırt pelerini
  const drapeGeo = trackGeo(new THREE.BoxGeometry(radius * 1.55, height * 0.58, 1.1));
  const drapeMesh = new THREE.Mesh(drapeGeo, cloakMat);
  drapeMesh.position.set(0, height * 0.4, -radius * 0.94);
  drapeMesh.rotation.x = 0.08;
  drapeMesh.castShadow = true;
  bossPivot.add(drapeMesh);

  // Göğüste parlayan küçük küre (kolye)
  const pendantGroup = new THREE.Group();
  pendantGroup.position.set(0, height * 0.6, radius * 0.98);
  bossPivot.add(pendantGroup);

  const pendantMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.05, 14, 12)), pendantMat);
  pendantMesh.castShadow = false;
  pendantGroup.add(pendantMesh);

  const pendantHalo = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.85, 12, 10)), pendantHaloMat);
  pendantGroup.add(pendantHalo);

  // Sağ elde uzun lord kılıcı
  const swordArm = new THREE.Group();
  swordArm.position.set(-radius * 1.06, height * 0.56, 0.4);
  bossPivot.add(swordArm);

  const hiltMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.75, 0.95)), trimMat);
  hiltMesh.position.set(0, 0, 2.0);
  swordArm.add(hiltMesh);

  const bladeMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.95, 13.8)), bladeMat);
  bladeMesh.position.set(0, 0, 9.2);
  bladeMesh.castShadow = true;
  swordArm.add(bladeMesh);

  // Zemin gölgesi & F1 hata ayıklama halkası
  const shadowMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0x050608,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  }));
  const shadowGeo = trackGeo(new THREE.CircleGeometry(radius * 1.48, 24));
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI * 0.5;
  shadowMesh.position.y = 0.12;
  bossRoot.add(shadowMesh);

  const dbgRingPts = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    dbgRingPts.push(new THREE.Vector3(Math.cos(a) * (radius + 6), 0.26, Math.sin(a) * (radius + 6)));
  }
  const dbgRing = new THREE.LineLoop(
    trackGeo(new THREE.BufferGeometry().setFromPoints(dbgRingPts)),
    trackMat(new THREE.LineBasicMaterial({ color: 0xf06e58, transparent: true, opacity: 0.78 }))
  );
  dbgRing.visible = false;
  bossRoot.add(dbgRing);

  // === 2. YERDE SALDIRI UYARI ŞEKİLLERİ ('cone' | 'circle' | 'line') ===
  const telegraphRoot = new THREE.Group();
  telegraphRoot.visible = false;
  group.add(telegraphRoot);

  const telColor = bCfg.telegraphColor ?? 0xff3b30;
  const telFillMat = trackMat(new THREE.MeshBasicMaterial({
    color: telColor,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const telEdgeMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xff8075,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));

  // Koni şekli (varsayılan 90°; tablo farklı açı verirse dinamik güncellenir)
  const coneGroup = new THREE.Group();
  telegraphRoot.add(coneGroup);
  let cachedConeArcDeg = 90;
  function buildConeFillGeo(arcDeg) {
    const arcRad = (arcDeg * Math.PI) / 180;
    const g = new THREE.CircleGeometry(1, 24, -Math.PI * 0.5 - arcRad * 0.5, arcRad);
    geometries.push(g);
    return g;
  }
  function buildConeRimGeo(arcDeg) {
    const arcRad = (arcDeg * Math.PI) / 180;
    const g = new THREE.RingGeometry(0.92, 1.0, 24, 1, -Math.PI * 0.5 - arcRad * 0.5, arcRad);
    geometries.push(g);
    return g;
  }
  const coneFillMesh = new THREE.Mesh(buildConeFillGeo(90), telFillMat);
  coneFillMesh.rotation.x = -Math.PI * 0.5;
  coneGroup.add(coneFillMesh);

  const coneRimMesh = new THREE.Mesh(buildConeRimGeo(90), telEdgeMat);
  coneRimMesh.rotation.x = -Math.PI * 0.5;
  coneRimMesh.position.y = 0.03;
  coneGroup.add(coneRimMesh);

  // Daire şekli
  const circleGroup = new THREE.Group();
  telegraphRoot.add(circleGroup);
  const circleFillMesh = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1, 32)), telFillMat);
  circleFillMesh.rotation.x = -Math.PI * 0.5;
  circleGroup.add(circleFillMesh);
  const circleRimMesh = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.92, 1.0, 32)), telEdgeMat);
  circleRimMesh.rotation.x = -Math.PI * 0.5;
  circleRimMesh.position.y = 0.03;
  circleGroup.add(circleRimMesh);

  // Çizgi şekli (+Z boyunca ileri uzanan şerit + kenar çizgileri)
  const lineGroup = new THREE.Group();
  telegraphRoot.add(lineGroup);
  const lineFillMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1, 1)), telFillMat);
  lineFillMesh.rotation.x = -Math.PI * 0.5;
  lineGroup.add(lineFillMesh);

  const lineLeftBorder = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.55, 1)), telEdgeMat);
  lineLeftBorder.rotation.x = -Math.PI * 0.5;
  lineLeftBorder.position.y = 0.03;
  lineGroup.add(lineLeftBorder);

  const lineRightBorder = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.55, 1)), telEdgeMat);
  lineRightBorder.rotation.x = -Math.PI * 0.5;
  lineRightBorder.position.y = 0.03;
  lineGroup.add(lineRightBorder);

  const lineTipBar = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1, 0.75)), telEdgeMat);
  lineTipBar.rotation.x = -Math.PI * 0.5;
  lineTipBar.position.y = 0.03;
  lineGroup.add(lineTipBar);

  // === 3. PARLAYAN YARI SAYDAM SİS KAPISI ===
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
  const bodyMats = [bodyMat, trimMat, cloakMat, bladeMat, pendantMat];

  function sync(currentBossState, debugMode = false, simDt = 0.016, rawDt = 0.016) {
    animTime += rawDt;
    const b = currentBossState?.boss;
    const ar = currentBossState?.arena;
    if (!b || !ar) {
      group.visible = false;
      return;
    }
    group.visible = true;

    const pendantPulse = 1 + 0.14 * Math.sin(animTime * 4.2);
    pendantHalo.scale.setScalar(pendantPulse);
    pendantHaloMat.opacity = b.state === 'windup' ? 0.58 : 0.34;

    // 1) Boss modeli & kılıç duruşu
    bossRoot.visible = Boolean(b.visible);
    if (b.visible) {
      bossRoot.position.set(b.x, b.y, b.z);
      bossRoot.rotation.y = b.yaw;
      dbgRing.visible = Boolean(debugMode && b.alive);

      if (b.state === 'dying') {
        const deathT = clamp(b.deathTimer / Math.max(b.deathFadeDuration, 1e-4), 0, 1);
        const collapseT = clamp(deathT / 0.45, 0, 1);
        const ease = 1 - Math.pow(1 - collapseT, 2);
        bossPivot.rotation.set(ease * Math.PI * 0.48, 0, ease * 0.18);
        bossPivot.position.y = ease * 2.2;
        shadowMesh.visible = deathT < 0.72;
        const alpha = 1 - deathT;
        for (const m of bodyMats) m.opacity = alpha;
        pendantHaloMat.opacity = 0.34 * alpha;
      } else {
        shadowMesh.visible = true;

        if (b.wobbleTimer > 0 && b.wobbleDuration > 0) {
          const prog = 1 - b.wobbleTimer / b.wobbleDuration;
          const tilt = Math.sin(prog * Math.PI * 3.0) * Math.exp(-3.5 * prog) * 0.11;
          bossPivot.rotation.set(b.wobbleDirZ * tilt, 0, -b.wobbleDirX * tilt);
          bossPivot.position.y = 0;
        } else if (b.moveSpeedNow > 1) {
          bossPivot.rotation.set(0.06, 0, Math.sin(animTime * 8.5) * 0.035);
          bossPivot.position.y = Math.abs(Math.sin(animTime * 8.5)) * 0.38;
        } else {
          bossPivot.rotation.set(0, 0, 0);
          bossPivot.position.y = Math.sin(animTime * 2.0) * 0.2;
        }

        // Kılıç savurma / saplama animasyonu
        const atkId = b.currentAttackId;
        if (b.state === 'windup') {
          const p = clamp(b.windupProgress || 0, 0, 1);
          if (atkId === 'lunge_thrust') {
            swordArm.rotation.set(0.18 * p, -0.35 * p, 0);
            swordArm.position.set(-radius * 1.06, height * 0.56, 0.4 - 2.4 * p);
          } else {
            swordArm.rotation.set(-0.35 * p, -1.25 * p, 0.3 * p);
            swordArm.position.set(-radius * 1.06, height * 0.56, 0.4);
          }
        } else if (b.state === 'active') {
          const p = clamp(b.attackProgress || 0, 0, 1);
          if (atkId === 'lunge_thrust') {
            swordArm.rotation.set(0.05, 0.06, 0);
            swordArm.position.set(-radius * 0.65, height * 0.54, 0.4 + Math.sin(p * Math.PI) * 5.2);
          } else {
            const dir = (b.comboHitIndex || 1) % 2 === 1 ? 1 : -1;
            const swingYaw = dir * (-1.15 + p * 2.45);
            swordArm.rotation.set(0.12, swingYaw, -dir * 0.25);
            swordArm.position.set(-radius * 0.95, height * 0.55, 1.2);
          }
        } else if (b.state === 'hitGap') {
          swordArm.rotation.set(-0.22, 1.15, -0.2);
          swordArm.position.set(-radius * 1.0, height * 0.56, 0.8);
        } else {
          swordArm.rotation.set(0.24, -0.18 + Math.sin(animTime * 2.1) * 0.05, 0);
          swordArm.position.set(-radius * 1.06, height * 0.55, 0.4);
        }

        // Darbe parlaması & Uyarı evresi kırmızı parıltısı
        const flashRatio = b.flashTimer > 0 ? clamp(b.flashTimer / 0.12, 0, 1) : 0;
        const inWarning = b.state === 'windup' || b.state === 'hitGap';
        const warnPulse = inWarning ? 0.65 + 0.35 * Math.sin(animTime * 22) : 0;
        const warnHex = bCfg.warningEmissiveColor ?? 0xff2b22;

        if (flashRatio > 0) {
          bodyMat.emissive.setHex(0xffffff);
          bodyMat.emissiveIntensity = flashRatio * 1.1;
          cloakMat.emissive.setHex(0xffffff);
          cloakMat.emissiveIntensity = flashRatio * 0.9;
          trimMat.emissive.setHex(0xffffff);
          trimMat.emissiveIntensity = flashRatio * 1.15;
          bladeMat.emissive.setHex(0xffffff);
          bladeMat.emissiveIntensity = flashRatio * 1.1;
        } else if (inWarning) {
          bodyMat.emissive.setHex(warnHex);
          bodyMat.emissiveIntensity = 0.72 * warnPulse;
          cloakMat.emissive.setHex(warnHex);
          cloakMat.emissiveIntensity = 0.55 * warnPulse;
          trimMat.emissive.setHex(warnHex);
          trimMat.emissiveIntensity = 0.85 * warnPulse;
          bladeMat.emissive.setHex(0xff5533);
          bladeMat.emissiveIntensity = 0.88 * warnPulse;
        } else {
          bodyMat.emissive.setHex(0x000000);
          bodyMat.emissiveIntensity = 0;
          cloakMat.emissive.setHex(0x000000);
          cloakMat.emissiveIntensity = 0;
          trimMat.emissive.setHex(0x3d240b);
          trimMat.emissiveIntensity = 0.28;
          bladeMat.emissive.setHex(0x1a1210);
          bladeMat.emissiveIntensity = 0.2;
        }

        pendantMat.emissive.setHex(inWarning ? 0xff7043 : (bCfg.pendantColor ?? 0xffc845));
        pendantMat.emissiveIntensity = inWarning ? 2.1 : 1.5;

        for (const m of bodyMats) m.opacity = 1;
      }
    }

    // 2) Zemin Saldırı Uyarısı ('cone' | 'circle' | 'line')
    const tel = b.telegraph;
    if (b.alive && ar.locked && tel && tel.active) {
      telegraphRoot.visible = true;
      telegraphRoot.position.set(tel.originX, (ar.floorY ?? b.y ?? 24) + 0.18, tel.originZ);
      telegraphRoot.rotation.y = tel.lockedYaw;

      const prog = clamp(tel.progress || 0, 0, 1);
      const telPulse = 0.82 + 0.18 * Math.sin(animTime * 24);
      telFillMat.opacity = (0.18 + prog * 0.22) * telPulse;
      telEdgeMat.opacity = (0.58 + prog * 0.34) * telPulse;

      coneGroup.visible = tel.shape === 'cone';
      circleGroup.visible = tel.shape === 'circle';
      lineGroup.visible = tel.shape === 'line';

      if (tel.shape === 'cone') {
        const arcDeg = tel.arcAngleDeg || 90;
        if (Math.abs(arcDeg - cachedConeArcDeg) > 0.1) {
          cachedConeArcDeg = arcDeg;
          coneFillMesh.geometry = buildConeFillGeo(arcDeg);
          coneRimMesh.geometry = buildConeRimGeo(arcDeg);
        }
        coneGroup.scale.set(tel.range, 1, tel.range);
      } else if (tel.shape === 'circle') {
        circleGroup.scale.set(tel.range, 1, tel.range);
      } else if (tel.shape === 'line') {
        const w = tel.lineWidth || 8.5;
        const len = tel.range || 46;
        lineFillMesh.scale.set(w, len, 1);
        lineFillMesh.position.z = len * 0.5;
        lineLeftBorder.scale.set(1, len, 1);
        lineLeftBorder.position.set(-w * 0.5, 0.03, len * 0.5);
        lineRightBorder.scale.set(1, len, 1);
        lineRightBorder.position.set(w * 0.5, 0.03, len * 0.5);
        lineTipBar.scale.set(w, 1, 1);
        lineTipBar.position.set(0, 0.03, len);
      }
    } else {
      telegraphRoot.visible = false;
    }

    // 3) Sis kapısı görseli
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

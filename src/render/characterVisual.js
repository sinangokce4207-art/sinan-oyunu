import * as THREE from '../../vendor/three/three.module.js';

// Zırhsız, iri yapılı, 20 birim (~2.0 m) boyunda erkek ana karakter (Sinan) 3B görseli.
// Oyun mantığından ayrıdır; yürüyüş, nefes, kılıç savurma, arc trail, yuvarlanma i-frame yanıp sönmesi,
// kırmızı hasar parlaması ve yere yıkılma animasyonlarını görselleştirir.

const TRAIL_SEGMENTS = 24;

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.06, half, half, half);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createArcTrailTexture() {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1);
    const radialAlpha = Math.pow(v, 1.45) * (1 - Math.pow(Math.max(0, (v - 0.88) / 0.12), 2));
    const coreBoost = v > 0.72 ? 1.0 : 0.72;

    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const tailFade = Math.pow(u, 1.35);
      const tipSoft = 1 - Math.pow(Math.max(0, (u - 0.93) / 0.07), 2);
      const alpha = clamp(radialAlpha * tailFade * tipSoft * coreBoost, 0, 1);

      const idx = (y * w + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createArcTrailMesh() {
  const vertexCount = (TRAIL_SEGMENTS + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = [];

  for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
    const u = i / TRAIL_SEGMENTS;
    const base = i * 2;
    uvs[base * 2] = u;
    uvs[base * 2 + 1] = 0;
    uvs[(base + 1) * 2] = u;
    uvs[(base + 1) * 2 + 1] = 1;

    if (i < TRAIL_SEGMENTS) {
      const a = base;
      const b = base + 1;
      const c = base + 2;
      const d = base + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const tex = createArcTrailTexture();
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: 0xf5d693,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;

  return { mesh, geo, posAttr, mat, tex };
}

export function createCharacterVisual(config) {
  const { height, radius } = config.character;
  const rCfg = config.renderer;

  const group = new THREE.Group();
  group.name = 'CharacterVisualRoot';

  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const geometries = [];
  const bodyMaterials = [];

  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };
  const makeMat = (opts) => {
    const m = new THREE.MeshStandardMaterial(opts);
    bodyMaterials.push(m);
    return m;
  };

  const skinMat = makeMat({ color: rCfg.characterSkinColor, roughness: 0.66, metalness: 0.04 });
  const hairMat = makeMat({ color: rCfg.characterHairColor, roughness: 0.85, metalness: 0.05 });
  const pantsMat = makeMat({ color: rCfg.characterPantsColor, roughness: 0.84, metalness: 0.06 });
  const bootMat = makeMat({ color: rCfg.characterBootColor, roughness: 0.82, metalness: 0.1 });
  const wrapMat = makeMat({ color: rCfg.characterWrapColor, roughness: 0.88, metalness: 0.03 });
  const beltMat = makeMat({ color: rCfg.characterBeltColor, roughness: 0.72, metalness: 0.14 });
  const brassMat = makeMat({ color: rCfg.swordGuardColor, roughness: 0.35, metalness: 0.7 });

  // Kalça / bel ve kemer (y = 8.9 .. 10.6)
  const pelvisMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.55, 2.35, 1.8, 12)), pantsMat);
  pelvisMesh.scale.set(1.14, 1, 0.76);
  pelvisMesh.position.y = 9.4;
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  bodyPivot.add(pelvisMesh);

  const beltMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.68, 2.68, 1.05, 12)), beltMat);
  beltMesh.scale.set(1.16, 1, 0.79);
  beltMesh.position.y = 10.1;
  beltMesh.castShadow = true;
  bodyPivot.add(beltMesh);

  const buckleMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.9, 0.45)), brassMat);
  buckleMesh.position.set(0, 10.1, 2.05);
  buckleMesh.castShadow = true;
  bodyPivot.add(buckleMesh);

  // Bacaklar (kalça y = 8.9 -> çizme tabanı y = 0)
  const thighGeo = trackGeo(new THREE.CylinderGeometry(1.15, 0.95, 4.6, 10));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.95, 0.82, 3.0, 10));
  const bootGeo = trackGeo(new THREE.BoxGeometry(1.75, 1.5, 2.5));

  function createLeg(sideSign) {
    const legPivot = new THREE.Group();
    legPivot.position.set(sideSign * 1.48, 8.9, 0);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.y = -2.25;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    legPivot.add(thigh);

    const shin = new THREE.Mesh(shinGeo, bootMat);
    shin.position.y = -5.9;
    shin.castShadow = true;
    legPivot.add(shin);

    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0, -8.15, 0.35);
    boot.castShadow = true;
    legPivot.add(boot);

    bodyPivot.add(legPivot);
    return legPivot;
  }

  const leftLegPivot = createLeg(1);
  const rightLegPivot = createLeg(-1);

  // Üst gövde (zırhsız, geniş omuzlu V-kesim erkek vücudu)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 10.3;
  bodyPivot.add(torsoPivot);

  const chestMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.45, 2.38, 5.5, 12)), skinMat);
  chestMesh.scale.set(1.18, 1, 0.72);
  chestMesh.position.y = 2.75;
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  torsoPivot.add(chestMesh);

  // Göğüs kası ve omuz derinliği
  const pecGeo = trackGeo(new THREE.BoxGeometry(2.15, 1.85, 1.25));
  for (const s of [-1, 1]) {
    const pec = new THREE.Mesh(pecGeo, skinMat);
    pec.position.set(s * 1.32, 3.9, 1.82);
    pec.rotation.y = s * -0.14;
    pec.castShadow = true;
    torsoPivot.add(pec);
  }

  // Sırt/bel kuşağı
  const sashMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 4.9, 3.8)), beltMat);
  sashMesh.position.set(0, 2.8, 0.05);
  sashMesh.rotation.z = -0.52;
  sashMesh.castShadow = true;
  torsoPivot.add(sashMesh);

  // Boyun
  const neckMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.05, 1.28, 1.4, 10)), skinMat);
  neckMesh.position.y = 5.75;
  neckMesh.castShadow = true;
  torsoPivot.add(neckMesh);

  // Baş ve dağınık koyu saç (toplam boy 20.0 birim)
  const headGroup = new THREE.Group();
  headGroup.position.y = 6.35;
  torsoPivot.add(headGroup);

  const headMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.45, 2.7, 2.55)), skinMat);
  headMesh.position.y = 1.45;
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Ön yüz hattı (+Z yönü net okunur)
  const browMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 0.45, 0.5)), skinMat);
  browMesh.position.set(0, 1.8, 1.28);
  headGroup.add(browMesh);

  const hairCrown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.72, 1.25, 2.95)), hairMat);
  hairCrown.position.set(0, 2.72, -0.15);
  hairCrown.rotation.x = -0.14;
  hairCrown.castShadow = true;
  headGroup.add(hairCrown);

  const hairBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 2.25, 1.35)), hairMat);
  hairBack.position.set(0, 1.5, -1.15);
  hairBack.rotation.x = 0.12;
  hairBack.castShadow = true;
  headGroup.add(hairBack);

  const hairFrontLock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.15, 0.75)), hairMat);
  hairFrontLock.position.set(-0.45, 2.25, 1.2);
  hairFrontLock.rotation.z = 0.28;
  headGroup.add(hairFrontLock);

  // Kollar (geniş omuzlar, kaslı pazı ve bez sargılı ön kol)
  const deltGeo = trackGeo(new THREE.SphereGeometry(1.38, 10, 10));
  const bicepGeo = trackGeo(new THREE.CylinderGeometry(1.02, 0.88, 2.9, 10));
  const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.88, 0.76, 2.75, 10));
  const fistGeo = trackGeo(new THREE.BoxGeometry(1.1, 1.1, 1.15));

  function createArm(sideSign) {
    const armPivot = new THREE.Group();
    armPivot.position.set(sideSign * 4.15, 4.75, 0);

    const delt = new THREE.Mesh(deltGeo, skinMat);
    delt.scale.set(1.05, 1.0, 0.95);
    delt.castShadow = true;
    armPivot.add(delt);

    const bicep = new THREE.Mesh(bicepGeo, skinMat);
    bicep.position.set(sideSign * 0.25, -1.45, 0);
    bicep.castShadow = true;
    armPivot.add(bicep);

    const forearm = new THREE.Mesh(forearmGeo, wrapMat);
    forearm.position.set(sideSign * 0.25, -3.95, 0.35);
    forearm.rotation.x = -0.22;
    forearm.castShadow = true;
    armPivot.add(forearm);

    const fist = new THREE.Mesh(fistGeo, skinMat);
    fist.position.set(sideSign * 0.25, -5.45, 0.7);
    fist.castShadow = true;
    armPivot.add(fist);

    torsoPivot.add(armPivot);
    return armPivot;
  }

  const leftArmPivot = createArm(1);
  const rightArmPivot = createArm(-1);

  // Büyük Kılıç (saldırı eğim grubu -> savurma açısı grubu -> kabza/balçak/namlu)
  const swingTiltGroup = new THREE.Group();
  swingTiltGroup.position.set(0, height * 0.54, 0);
  bodyPivot.add(swingTiltGroup);

  const weaponPivot = new THREE.Group();
  swingTiltGroup.add(weaponPivot);

  const gripMat = new THREE.MeshStandardMaterial({ color: rCfg.swordGripColor, roughness: 0.85, metalness: 0.1 });
  const guardMat = new THREE.MeshStandardMaterial({ color: rCfg.swordGuardColor, roughness: 0.36, metalness: 0.7 });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: rCfg.swordBladeColor,
    emissive: 0x1e2430,
    emissiveIntensity: 0.35,
    roughness: 0.26,
    metalness: 0.76,
  });

  const gripMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.75, 2.7)), gripMat);
  gripMesh.position.set(0, 0, radius + 0.8);
  gripMesh.castShadow = true;
  weaponPivot.add(gripMesh);

  const pommelMesh = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.72, 0)), guardMat);
  pommelMesh.position.set(0, 0, radius - 0.65);
  weaponPivot.add(pommelMesh);

  const guardMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.78, 0.9)), guardMat);
  guardMesh.position.set(0, 0, radius + 2.25);
  guardMesh.castShadow = true;
  weaponPivot.add(guardMesh);

  const bladeLength = 10.6;
  const bladeMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.32, 0.44, bladeLength)), bladeMat);
  bladeMesh.position.set(0, 0, radius + 2.7 + bladeLength * 0.5);
  bladeMesh.castShadow = true;
  weaponPivot.add(bladeMesh);

  const tipGeo = trackGeo(new THREE.ConeGeometry(0.72, 2.0, 4));
  const tipMesh = new THREE.Mesh(tipGeo, bladeMat);
  tipMesh.rotation.x = Math.PI * 0.5;
  tipMesh.rotation.z = Math.PI * 0.25;
  tipMesh.scale.set(1.25, 1, 0.38);
  tipMesh.position.set(0, 0, radius + 2.7 + bladeLength + 0.95);
  tipMesh.castShadow = true;
  weaponPivot.add(tipMesh);

  // Kılıç savurma yayı izi (arc trail)
  const trailObj = createArcTrailMesh();
  trailObj.mesh.position.y = height * 0.54;
  group.add(trailObj.mesh);

  // Yumuşak zemin temas gölgesi + yere çizili ince yön oku
  const shadowTex = createContactShadowTexture();
  const contactGeo = trackGeo(new THREE.CircleGeometry(radius * 1.48, 24));
  const contactMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const contactMesh = new THREE.Mesh(contactGeo, contactMat);
  contactMesh.rotation.x = -Math.PI * 0.5;
  contactMesh.position.y = 0.08;
  group.add(contactMesh);

  const dirChevronGeo = trackGeo(new THREE.ConeGeometry(1.35, 2.5, 3));
  const dirChevronMat = new THREE.MeshBasicMaterial({
    color: rCfg.characterFrontColor,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const dirChevron = new THREE.Mesh(dirChevronGeo, dirChevronMat);
  dirChevron.rotation.x = Math.PI * 0.5;
  dirChevron.scale.set(1, 1, 0.15);
  dirChevron.position.set(0, 0.11, radius + 1.55);
  group.add(dirChevron);

  const idleWeaponYaw = -0.64;
  const idleWeaponPitch = 0.22;
  let walkPhase = 0;
  let idleTime = 0;

  function applyBodyStatusEffects(combatState) {
    const player = combatState?.player;
    const act = combatState?.action;

    if (player && player.hitFlashTimer > 0) {
      const flashRatio = clamp(player.hitFlashTimer / Math.max(config.combat.playerHealth.hitFlashDurationMs / 1000, 1e-4), 0, 1);
      for (const mat of bodyMaterials) {
        mat.emissive.setHex(0xff2222);
        mat.emissiveIntensity = flashRatio * 1.15;
        if (mat.transparent) {
          mat.transparent = false;
          mat.opacity = 1;
        }
      }
      return;
    }

    if (act && act.isInvulnerable) {
      const freq = config.combat.roll.flashFrequencyHz;
      const pulse = 0.5 + 0.5 * Math.sin(act.invulnElapsed * freq * Math.PI * 2);
      for (const mat of bodyMaterials) {
        mat.emissive.setHex(0xdde8ff);
        mat.emissiveIntensity = 0.16 + pulse * 0.58;
        mat.transparent = true;
        mat.opacity = 0.56 + pulse * 0.4;
      }
      return;
    }

    for (const mat of bodyMaterials) {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
      if (mat.transparent) {
        mat.transparent = false;
        mat.opacity = 1;
      }
    }
  }

  function updateAnimations(characterState, combatState, dt) {
    idleTime += dt;
    const moveMag = clamp(characterState.moveMagnitude || 0, 0, 1);
    const speedFactor = Math.hypot(characterState.vx || 0, characterState.vz || 0) / Math.max(config.character.moveSpeed, 1);

    if (moveMag > 0.05 && !(combatState?.player?.dead)) {
      walkPhase += dt * (7.5 + speedFactor * 4.5);
    }

    const player = combatState?.player;
    const act = combatState?.action;

    // Ölüm: karakter yere yıkılır
    if (player && player.dead) {
      const collapseProgress = clamp(player.deathTimer / 0.42, 0, 1);
      const ease = 1 - Math.pow(1 - collapseProgress, 2.2);
      bodyPivot.rotation.set(ease * Math.PI * 0.46, 0, ease * 0.14);
      bodyPivot.position.y = ease * 1.8;
      bodyPivot.scale.set(1, 1, 1);

      torsoPivot.rotation.set(0, 0, 0);
      leftLegPivot.rotation.set(0, 0, 0);
      rightLegPivot.rotation.set(0, 0, 0);
      leftArmPivot.rotation.set(0.3 * ease, 0, 0.35 * ease);
      rightArmPivot.rotation.set(0.3 * ease, 0, -0.35 * ease);
      swingTiltGroup.rotation.set(0, 0, 0);
      weaponPivot.rotation.set(0.15, -1.1, 0);
      trailObj.mesh.visible = false;
      dirChevron.visible = false;
      return;
    }

    dirChevron.visible = true;

    // Yuvarlanma pozisyonu
    if (act && act.type === 'roll') {
      const dur = Math.max(config.combat.roll.durationMs / 1000, 1e-4);
      const progress = clamp(act.phaseElapsed / dur, 0, 1);
      const tuck = Math.sin(progress * Math.PI);

      bodyPivot.rotation.set(tuck * 0.62, 0, 0);
      bodyPivot.scale.set(1 + tuck * 0.05, 1 - tuck * 0.14, 1 + tuck * 0.05);
      bodyPivot.position.y = -tuck * 1.1;

      torsoPivot.rotation.set(0.25 * tuck, 0, 0);
      leftLegPivot.rotation.set(-0.55 * tuck, 0, 0);
      rightLegPivot.rotation.set(0.45 * tuck, 0, 0);
      leftArmPivot.rotation.set(-0.6 * tuck, 0, 0.25);
      rightArmPivot.rotation.set(-0.6 * tuck, 0, -0.25);
      swingTiltGroup.rotation.set(0, 0, 0);
      weaponPivot.rotation.set(0.35, -1.25, 0);
    } else {
      bodyPivot.rotation.set(0, 0, 0);
      bodyPivot.scale.set(1, 1, 1);
      bodyPivot.position.y = 0;

      // Yürüyüş / koşu veya bekleme nefesi
      const strideAmp = moveMag > 0.05 ? 0.62 * clamp(speedFactor, 0.25, 1) : 0;
      const swingLeg = Math.sin(walkPhase) * strideAmp;
      leftLegPivot.rotation.set(swingLeg, 0, 0);
      rightLegPivot.rotation.set(-swingLeg, 0, 0);

      const breath = Math.sin(idleTime * 2.4) * 0.03;
      const strideBob = moveMag > 0.05 ? Math.abs(Math.cos(walkPhase)) * 0.35 : 0;
      torsoPivot.position.y = 10.3 + strideBob;
      torsoPivot.rotation.set((moveMag > 0.05 ? 0.12 : 0.02) + breath, 0, 0);

      leftArmPivot.rotation.set(-swingLeg * 0.78, 0, 0.14);
      rightArmPivot.rotation.set(swingLeg * 0.45 - 0.18, 0, -0.18);
    }

    // Saldırı kılıç ve gövde animasyonu
    if (act && (act.type === 'light' || act.type === 'heavy') && act.swing) {
      const startRad = degToRad(act.swing.startDeg);
      const endRad = degToRad(act.swing.endDeg);
      const tilt = act.swing.tiltRad || 0;
      const p = clamp(act.phaseElapsed / Math.max(act.phaseDuration, 1e-4), 0, 1);

      swingTiltGroup.rotation.set(0, 0, -tilt);

      let swordYaw = idleWeaponYaw;
      if (act.phase === 'windup') {
        const ease = 1 - Math.pow(1 - p, 2);
        const pullBack = startRad + Math.sign(startRad || -1) * 0.22 * ease;
        swordYaw = lerp(idleWeaponYaw, pullBack, ease);
        weaponPivot.rotation.set(lerp(idleWeaponPitch, -0.22, ease), swordYaw, 0);
      } else if (act.phase === 'active') {
        const swingEase = 1 - Math.pow(1 - p, 2.3);
        swordYaw = lerp(startRad, endRad, swingEase);
        weaponPivot.rotation.set(0.04, swordYaw, 0);
      } else {
        const recoverEase = 1 - Math.pow(1 - p, 2);
        swordYaw = lerp(endRad, idleWeaponYaw, recoverEase);
        weaponPivot.rotation.set(lerp(0.04, idleWeaponPitch, recoverEase), swordYaw, 0);
      }

      // Sağ kol ve gövde savurma yönüne hafif döner
      torsoPivot.rotation.y = swordYaw * 0.28;
      rightArmPivot.rotation.set(-0.75, swordYaw * 0.55, -0.32);
      leftArmPivot.rotation.set(-0.35, -swordYaw * 0.2, 0.3);

      bladeMat.emissive.setHex(act.type === 'heavy' ? 0x6b2f14 : 0x3a3220);
      bladeMat.emissiveIntensity = act.phase === 'active' ? 0.95 : 0.45;
    } else if (!act || act.type !== 'roll') {
      swingTiltGroup.rotation.set(0, 0, 0);
      weaponPivot.rotation.set(idleWeaponPitch, idleWeaponYaw, 0);
      bladeMat.emissive.setHex(0x1e2430);
      bladeMat.emissiveIntensity = 0.35;
    }

    // Yay kılıç izi (arc trail) güncellemesi
    const tr = combatState?.trail;
    if (tr && tr.active) {
      const startRad = degToRad(tr.startDeg);
      const endRad = degToRad(tr.endDeg);
      const headRad = lerp(startRad, endRad, clamp(tr.progress, 0, 1));
      const tailRad = lerp(startRad, headRad, 0.14);

      const innerR = radius + 2.4;
      const outerR = tr.range + 1.4;
      const sinTilt = Math.sin(tr.tiltRad || 0);
      const posArr = trailObj.posAttr.array;

      for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
        const u = i / TRAIL_SEGMENTS;
        const a = lerp(tailRad, headRad, u);
        const sinA = Math.sin(a);
        const cosA = Math.cos(a);

        const baseIdx = i * 6;
        posArr[baseIdx] = sinA * innerR;
        posArr[baseIdx + 1] = sinA * innerR * sinTilt;
        posArr[baseIdx + 2] = cosA * innerR;

        posArr[baseIdx + 3] = sinA * outerR;
        posArr[baseIdx + 4] = sinA * outerR * sinTilt;
        posArr[baseIdx + 5] = cosA * outerR;
      }

      trailObj.posAttr.needsUpdate = true;
      trailObj.mat.color.setHex(tr.isHeavy ? rCfg.trailHeavyColor : rCfg.trailLightColor);
      trailObj.mat.opacity = clamp(tr.fadeAlpha, 0, 1) * (tr.isHeavy ? 0.95 : 0.85);
      trailObj.mesh.visible = trailObj.mat.opacity > 0.02;
    } else {
      trailObj.mesh.visible = false;
    }
  }

  function sync(characterState, combatState = null, dt = 0.016) {
    group.position.set(characterState.x, 0, characterState.z);
    group.rotation.y = characterState.yaw;
    updateAnimations(characterState, combatState, dt);
    applyBodyStatusEffects(combatState);
  }

  function dispose() {
    for (const g of geometries) g.dispose();
    for (const m of bodyMaterials) m.dispose();
    gripMat.dispose();
    guardMat.dispose();
    bladeMat.dispose();
    trailObj.geo.dispose();
    trailObj.mat.dispose();
    trailObj.tex.dispose();
    contactMat.dispose();
    shadowTex.dispose();
    dirChevronMat.dispose();
  }

  return {
    group,
    sync,
    dispose,
  };
}

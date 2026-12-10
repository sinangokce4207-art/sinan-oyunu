import * as THREE from '../../vendor/three/three.module.js';

// Zırhsız, iri yapılı, 20 birim (~2.0 m) boyunda erkek ana karakter (Sinan) 3B görseli.
// Kılıç doğrudan sağ el soketine bağlıdır; hazırlık-savurma-bekleme/toparlanma eğrileri
// ve çift katmanlı kılıç iziyle (arc trail) ağır/doygun vuruş hissi verir.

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
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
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
    const radialAlpha = Math.pow(v, 1.35) * (1 - Math.pow(Math.max(0, (v - 0.87) / 0.13), 2));
    const coreBoost = v > 0.68 ? 1.05 : 0.72;

    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const tailFade = Math.pow(u, 1.2);
      const tipSoft = 1 - Math.pow(Math.max(0, (u - 0.94) / 0.06), 2);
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

function createRibbonLayer(tex, defaultColor) {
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

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: defaultColor,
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

  return { mesh, geo, posAttr, mat };
}

function updateRibbonVertices(posAttr, startRad, headRad, innerR, outerR, sinTilt) {
  const tailRad = lerp(startRad, headRad, 0.12);
  const posArr = posAttr.array;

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

  posAttr.needsUpdate = true;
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

  const skinMat = makeMat({ color: rCfg.characterSkinColor, roughness: 0.64, metalness: 0.04 });
  const hairMat = makeMat({ color: rCfg.characterHairColor, roughness: 0.85, metalness: 0.05 });
  const pantsMat = makeMat({ color: rCfg.characterPantsColor, roughness: 0.84, metalness: 0.06 });
  const bootMat = makeMat({ color: rCfg.characterBootColor, roughness: 0.82, metalness: 0.1 });
  const wrapMat = makeMat({ color: rCfg.characterWrapColor, roughness: 0.88, metalness: 0.03 });
  const beltMat = makeMat({ color: rCfg.characterBeltColor, roughness: 0.72, metalness: 0.14 });
  const brassMat = makeMat({ color: rCfg.swordGuardColor, roughness: 0.35, metalness: 0.7 });

  // Kalça / bel ve kemer + yıpranmış bel örtüsü
  const pelvisMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 2.4, 1.85, 12)), pantsMat);
  pelvisMesh.scale.set(1.14, 1, 0.78);
  pelvisMesh.position.y = 9.4;
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  bodyPivot.add(pelvisMesh);

  const waistClothMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.65, 3.05, 2.4, 12, 1, true)), beltMat);
  waistClothMesh.scale.set(1.12, 1, 0.76);
  waistClothMesh.position.y = 8.45;
  bodyPivot.add(waistClothMesh);

  const beltMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.72, 2.72, 1.05, 12)), beltMat);
  beltMesh.scale.set(1.16, 1, 0.8);
  beltMesh.position.y = 10.1;
  beltMesh.castShadow = true;
  bodyPivot.add(beltMesh);

  const buckleMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 0.92, 0.45)), brassMat);
  buckleMesh.position.set(0, 10.1, 2.1);
  buckleMesh.castShadow = true;
  bodyPivot.add(buckleMesh);

  // Bacaklar
  const thighGeo = trackGeo(new THREE.CylinderGeometry(1.18, 0.98, 4.6, 10));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.96, 0.84, 3.0, 10));
  const bootGeo = trackGeo(new THREE.BoxGeometry(1.78, 1.5, 2.55));

  function createLeg(sideSign) {
    const legPivot = new THREE.Group();
    legPivot.position.set(sideSign * 1.5, 8.9, 0);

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
    boot.position.set(0, -8.15, 0.36);
    boot.castShadow = true;
    legPivot.add(boot);

    bodyPivot.add(legPivot);
    return legPivot;
  }

  const leftLegPivot = createLeg(1);
  const rightLegPivot = createLeg(-1);

  // Üst gövde (zırhsız, iri kaslı V-kesim)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 10.3;
  bodyPivot.add(torsoPivot);

  const chestMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.5, 2.38, 5.5, 12)), skinMat);
  chestMesh.scale.set(1.2, 1, 0.74);
  chestMesh.position.y = 2.75;
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  torsoPivot.add(chestMesh);

  // Trapez / omuz kası kabartması
  const trapMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.85, 3.25, 1.4, 10)), skinMat);
  trapMesh.scale.set(1.22, 1, 0.68);
  trapMesh.position.y = 5.35;
  trapMesh.castShadow = true;
  torsoPivot.add(trapMesh);

  // Göğüs kasları
  const pecGeo = trackGeo(new THREE.BoxGeometry(2.2, 1.9, 1.3));
  for (const s of [-1, 1]) {
    const pec = new THREE.Mesh(pecGeo, skinMat);
    pec.position.set(s * 1.34, 3.9, 1.85);
    pec.rotation.y = s * -0.14;
    pec.castShadow = true;
    torsoPivot.add(pec);
  }

  // Sırt/göğüs deri kayışı
  const sashMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 5.1, 3.9)), beltMat);
  sashMesh.position.set(0, 2.8, 0.05);
  sashMesh.rotation.z = -0.52;
  sashMesh.castShadow = true;
  torsoPivot.add(sashMesh);

  // Boyun
  const neckMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.08, 1.32, 1.4, 10)), skinMat);
  neckMesh.position.y = 5.8;
  neckMesh.castShadow = true;
  torsoPivot.add(neckMesh);

  // Baş ve dağınık koyu saç (boy = 20.0 birim)
  const headGroup = new THREE.Group();
  headGroup.position.y = 6.38;
  torsoPivot.add(headGroup);

  const headMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.45, 2.7, 2.55)), skinMat);
  headMesh.position.y = 1.45;
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const browMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.45, 0.55)), hairMat);
  browMesh.position.set(0, 1.85, 1.24);
  headGroup.add(browMesh);

  const hairCrown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.76, 1.25, 2.98)), hairMat);
  hairCrown.position.set(0, 2.72, -0.15);
  hairCrown.rotation.x = -0.14;
  hairCrown.castShadow = true;
  headGroup.add(hairCrown);

  const hairBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.64, 2.3, 1.38)), hairMat);
  hairBack.position.set(0, 1.5, -1.16);
  hairBack.rotation.x = 0.12;
  hairBack.castShadow = true;
  headGroup.add(hairBack);

  const hairFrontLock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.15, 0.78)), hairMat);
  hairFrontLock.position.set(-0.48, 2.24, 1.22);
  hairFrontLock.rotation.z = 0.28;
  headGroup.add(hairFrontLock);

  // Kollar ve sağ el kılıç soketi
  const deltGeo = trackGeo(new THREE.SphereGeometry(1.42, 10, 10));
  const bicepGeo = trackGeo(new THREE.CylinderGeometry(1.05, 0.9, 2.9, 10));
  const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.9, 0.78, 2.75, 10));
  const fistGeo = trackGeo(new THREE.BoxGeometry(1.12, 1.12, 1.18));

  function createArm(sideSign) {
    const armPivot = new THREE.Group();
    armPivot.position.set(sideSign * 4.2, 4.78, 0);

    const delt = new THREE.Mesh(deltGeo, skinMat);
    delt.scale.set(1.08, 1.0, 0.96);
    delt.castShadow = true;
    armPivot.add(delt);

    const bicep = new THREE.Mesh(bicepGeo, skinMat);
    bicep.position.set(sideSign * 0.22, -1.45, 0);
    bicep.castShadow = true;
    armPivot.add(bicep);

    const forearm = new THREE.Mesh(forearmGeo, wrapMat);
    forearm.position.set(sideSign * 0.22, -3.95, 0.35);
    forearm.rotation.x = -0.22;
    forearm.castShadow = true;
    armPivot.add(forearm);

    const fist = new THREE.Mesh(fistGeo, skinMat);
    fist.position.set(sideSign * 0.22, -5.45, 0.7);
    fist.castShadow = true;
    armPivot.add(fist);

    torsoPivot.add(armPivot);
    return armPivot;
  }

  const leftArmPivot = createArm(1);
  const rightArmPivot = createArm(-1);

  // Sağ el soketine doğrudan bağlı büyük kılıç (asla havada ayrılmaz)
  const rightHandSocket = new THREE.Group();
  rightHandSocket.position.set(-0.22, -5.45, 0.7);
  rightArmPivot.add(rightHandSocket);

  const handSwordPivot = new THREE.Group();
  rightHandSocket.add(handSwordPivot);

  const gripMat = new THREE.MeshStandardMaterial({ color: rCfg.swordGripColor, roughness: 0.85, metalness: 0.1 });
  const guardMat = new THREE.MeshStandardMaterial({ color: rCfg.swordGuardColor, roughness: 0.34, metalness: 0.74 });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: rCfg.swordBladeColor,
    emissive: 0x1e2430,
    emissiveIntensity: 0.35,
    roughness: 0.24,
    metalness: 0.8,
  });

  const gripMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.76, 3.0)), gripMat);
  gripMesh.position.set(0, 0, -0.2);
  gripMesh.castShadow = true;
  handSwordPivot.add(gripMesh);

  const pommelMesh = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.76, 0)), guardMat);
  pommelMesh.position.set(0, 0, -1.85);
  handSwordPivot.add(pommelMesh);

  const guardMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.0, 0.82, 0.95)), guardMat);
  guardMesh.position.set(0, 0, 1.45);
  guardMesh.castShadow = true;
  handSwordPivot.add(guardMesh);

  const bladeLength = 11.4;
  const bladeMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.44, bladeLength)), bladeMat);
  bladeMesh.position.set(0, 0, 1.9 + bladeLength * 0.5);
  bladeMesh.castShadow = true;
  handSwordPivot.add(bladeMesh);

  const tipGeo = trackGeo(new THREE.ConeGeometry(0.76, 2.2, 4));
  const tipMesh = new THREE.Mesh(tipGeo, bladeMat);
  tipMesh.rotation.x = Math.PI * 0.5;
  tipMesh.rotation.z = Math.PI * 0.25;
  tipMesh.scale.set(1.28, 1, 0.38);
  tipMesh.position.set(0, 0, 1.9 + bladeLength + 1.05);
  tipMesh.castShadow = true;
  handSwordPivot.add(tipMesh);

  // Çift katmanlı kılıç savurma yayı izi (dış enerji + iç parlak çekirdek)
  const trailTex = createArcTrailTexture();
  const outerTrail = createRibbonLayer(trailTex, rCfg.trailLightColor);
  const innerTrail = createRibbonLayer(trailTex, 0xfff8e6);
  outerTrail.mesh.position.y = height * 0.56;
  innerTrail.mesh.position.y = height * 0.57;
  group.add(outerTrail.mesh);
  group.add(innerTrail.mesh);

  // Yumuşak zemin temas gölgesi + yön oku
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
    opacity: 0.75,
    depthWrite: false,
  });
  const dirChevron = new THREE.Mesh(dirChevronGeo, dirChevronMat);
  dirChevron.rotation.x = Math.PI * 0.5;
  dirChevron.scale.set(1, 1, 0.15);
  dirChevron.position.set(0, 0.11, radius + 1.55);
  group.add(dirChevron);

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
    handSwordPivot.visible = combatState ? Boolean(player?.hasWeapon) : true;

    // Ölüm animasyonu: yere yıkılma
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
      handSwordPivot.rotation.set(0.65, -0.4, 0);
      outerTrail.mesh.visible = false;
      innerTrail.mesh.visible = false;
      dirChevron.visible = false;
      return;
    }

    dirChevron.visible = true;

    const idleArmPitch = -0.22;
    const idleArmYaw = 0.08;
    const idleArmRoll = -0.2;
    const idleSwordPitch = 0.88; // El ekleminde kılıcı ileri/aşağı uzatır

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
      rightArmPivot.rotation.set(-0.35 * tuck, -0.35, -0.35);
      handSwordPivot.rotation.set(0.95, -0.45, 0);
    } else if (act && (act.type === 'light' || act.type === 'heavy') && act.swing) {
      // Ağır & doygun 3 evreli saldırı (gerilme -> ani savurma -> follow-through bekleme -> dönüş)
      const isHeavy = act.type === 'heavy';
      const isFinisher = act.type === 'light' && act.comboIndex === config.combat.light.comboCount;
      const startRad = degToRad(act.swing.startDeg);
      const endRad = degToRad(act.swing.endDeg);
      const tilt = act.swing.tiltRad || 0;
      const p = clamp(act.phaseElapsed / Math.max(act.phaseDuration, 1e-4), 0, 1);

      let sweepRad = 0;
      let crouchDip = 0;
      let leanForward = 0.12;
      let armRaise = -0.58; // Kılıcı göğüs/bel hizasında savurma açısına kaldırır
      let wristFlick = 0;

      if (act.phase === 'windup') {
        const coilEase = 1 - Math.pow(1 - p, 2);
        const pullExtra = Math.sign(startRad || -1) * (isHeavy ? 0.34 : 0.2);
        sweepRad = lerp(idleArmYaw, startRad + pullExtra, coilEase);
        crouchDip = -(isHeavy ? 0.85 : 0.35) * coilEase;
        leanForward = lerp(0.05, isHeavy ? -0.18 : -0.06, coilEase);
        armRaise = lerp(idleArmPitch, isHeavy ? -0.78 : -0.62, coilEase);
        wristFlick = -Math.sign(startRad || -1) * 0.18 * coilEase;
      } else if (act.phase === 'active') {
        // Patlayıcı kamçı savurma eğrisi (easeOutQuart)
        const snapEase = 1 - Math.pow(1 - p, 3.6);
        sweepRad = lerp(startRad, endRad, snapEase);
        crouchDip = isHeavy ? -0.45 : -0.2;
        leanForward = isHeavy ? 0.32 : 0.2;
        armRaise = isHeavy ? -0.66 : -0.58;
        wristFlick = Math.sign(endRad - startRad || 1) * 0.22 * snapEase;
      } else {
        // Toparlanma başında vuruşun ağırlığını hissettiren kısa bekleme (follow-through hold)
        const holdPortion = isHeavy ? 0.38 : (isFinisher ? 0.36 : 0.30);
        const overshoot = endRad + Math.sign(endRad - startRad || 1) * (isHeavy ? 0.12 : 0.06);
        if (p < holdPortion) {
          const holdT = p / holdPortion;
          sweepRad = lerp(endRad, overshoot, holdT);
          crouchDip = (isHeavy ? -0.35 : -0.15) * (1 - holdT * 0.5);
          leanForward = (isHeavy ? 0.3 : 0.18) * (1 - holdT * 0.35);
          armRaise = -0.58;
          wristFlick = Math.sign(endRad - startRad || 1) * 0.22;
        } else {
          const recT = (p - holdPortion) / (1 - holdPortion);
          const recEase = recT * recT * (3 - 2 * recT);
          sweepRad = lerp(overshoot, idleArmYaw, recEase);
          crouchDip = lerp(-0.15, 0, recEase);
          leanForward = lerp(0.16, 0.04, recEase);
          armRaise = lerp(-0.58, idleArmPitch, recEase);
          wristFlick = lerp(Math.sign(endRad - startRad || 1) * 0.22, 0, recEase);
        }
      }

      bodyPivot.rotation.set(0, 0, 0);
      bodyPivot.scale.set(1, 1, 1);
      bodyPivot.position.y = crouchDip;

      const strideLeg = moveMag > 0.05 ? Math.sin(walkPhase) * 0.3 : 0.24;
      leftLegPivot.rotation.set(-strideLeg, 0, 0);
      rightLegPivot.rotation.set(strideLeg * 0.7, 0, 0);

      // Gövde ve sağ kol birlikte savurma açısına döner (kılıç elden hiç kopmaz)
      torsoPivot.position.y = 10.3;
      torsoPivot.rotation.set(leanForward, sweepRad * 0.42, -tilt * 0.65);

      rightArmPivot.rotation.set(armRaise, sweepRad * 0.58, idleArmRoll - tilt * 0.35);
      handSwordPivot.rotation.set(lerp(idleSwordPitch, 1.04, clamp(Math.abs(armRaise) / 0.7, 0, 1)), wristFlick, 0);
      leftArmPivot.rotation.set(-0.35, -sweepRad * 0.25, 0.32);

      // Ağır hazırlık ve aktif evrede kılıç parlaması
      if (isHeavy && act.phase === 'windup') {
        bladeMat.emissive.setHex(0xd47e28);
        bladeMat.emissiveIntensity = 0.45 + p * 0.85;
      } else if (act.phase === 'active') {
        bladeMat.emissive.setHex(isHeavy ? 0x9c4218 : (isFinisher ? 0x6b5424 : 0x453b26));
        bladeMat.emissiveIntensity = 1.05;
      } else {
        bladeMat.emissive.setHex(0x1e2430);
        bladeMat.emissiveIntensity = 0.35;
      }
    } else {
      // Bekleme ve koşu pozisyonu
      bodyPivot.rotation.set(0, 0, 0);
      bodyPivot.scale.set(1, 1, 1);
      bodyPivot.position.y = 0;

      const strideAmp = moveMag > 0.05 ? 0.64 * clamp(speedFactor, 0.25, 1) : 0;
      const swingLeg = Math.sin(walkPhase) * strideAmp;
      leftLegPivot.rotation.set(swingLeg, 0, 0);
      rightLegPivot.rotation.set(-swingLeg, 0, 0);

      const breath = Math.sin(idleTime * 2.4) * 0.03;
      const strideBob = moveMag > 0.05 ? Math.abs(Math.cos(walkPhase)) * 0.38 : 0;
      torsoPivot.position.y = 10.3 + strideBob;
      torsoPivot.rotation.set((moveMag > 0.05 ? 0.14 : 0.02) + breath, 0, 0);

      const isArmed = combatState ? Boolean(combatState.player?.hasWeapon) : true;
      leftArmPivot.rotation.set(-swingLeg * 0.78, 0, 0.15);
      if (isArmed) {
        rightArmPivot.rotation.set(idleArmPitch + swingLeg * 0.38, idleArmYaw, idleArmRoll);
      } else {
        rightArmPivot.rotation.set(swingLeg * 0.78, 0, -0.15);
      }
      handSwordPivot.rotation.set(idleSwordPitch, 0, 0);
      handSwordPivot.visible = isArmed;

      bladeMat.emissive.setHex(0x1e2430);
      bladeMat.emissiveIntensity = 0.35;
    }

    // Çift katmanlı kılıç izi (dış renkli hale + iç parlak çekirdek)
    const tr = combatState?.trail;
    if (tr && tr.active) {
      const startRad = degToRad(tr.startDeg);
      const endRad = degToRad(tr.endDeg);
      const headRad = lerp(startRad, endRad, clamp(tr.progress, 0, 1));
      const sinTilt = Math.sin(tr.tiltRad || 0);

      const outerR = tr.range + (tr.isHeavy ? 2.4 : (tr.isFinisher ? 2.0 : 1.5));
      const innerR = radius + (tr.isHeavy ? 1.8 : 2.3);
      const coreInnerR = outerR - (tr.isHeavy ? 3.2 : 2.2);

      updateRibbonVertices(outerTrail.posAttr, startRad, headRad, innerR, outerR, sinTilt);
      updateRibbonVertices(innerTrail.posAttr, startRad, headRad, coreInnerR, outerR + 0.25, sinTilt);

      const alpha = clamp(tr.fadeAlpha, 0, 1);
      const outerColor = tr.isHeavy ? rCfg.trailHeavyColor : (tr.isFinisher ? 0xffcb5c : rCfg.trailLightColor);
      outerTrail.mat.color.setHex(outerColor);
      outerTrail.mat.opacity = alpha * (tr.isHeavy ? 0.96 : 0.86);
      outerTrail.mesh.visible = outerTrail.mat.opacity > 0.02;

      innerTrail.mat.color.setHex(tr.isHeavy ? 0xffe4b8 : 0xfffaf0);
      innerTrail.mat.opacity = alpha * (tr.isHeavy ? 0.92 : 0.78);
      innerTrail.mesh.visible = innerTrail.mat.opacity > 0.02;
    } else {
      outerTrail.mesh.visible = false;
      innerTrail.mesh.visible = false;
    }
  }

  function sync(characterState, combatState = null, dt = 0.016) {
    group.position.set(characterState.x, characterState.y || 0, characterState.z);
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
    outerTrail.geo.dispose();
    outerTrail.mat.dispose();
    innerTrail.geo.dispose();
    innerTrail.mat.dispose();
    trailTex.dispose();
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

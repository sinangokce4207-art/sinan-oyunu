import * as THREE from '../../vendor/three/three.module.js';

// Karakter görselleştirme katmanı oyun mantığından tamamen ayrıdır;
// ileride gerçek bir 3B model (GLTF) veya sprite ile kolayca değiştirilebilir.
// Aşama 2: Elinde placeholder kılıç, savurma animasyonu, yay kılıç izi (arc trail)
// ve yuvarlanma dokunulmazlık (i-frame) yanıp sönme görseli eklendi.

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
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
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
    // v: 0 = iç kenar, 1 = kılıç ucu dış kenarı
    const v = 1 - y / (h - 1);
    const radialAlpha = Math.pow(v, 1.45) * (1 - Math.pow(Math.max(0, (v - 0.88) / 0.12), 2));
    const coreBoost = v > 0.72 ? 1.0 : 0.72;

    for (let x = 0; x < w; x++) {
      // u: 0 = kuyruk başı, 1 = kılıç ucu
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
  const {
    characterBodyColor,
    characterTrimColor,
    characterFrontColor,
    swordBladeColor,
    swordGuardColor,
    swordGripColor,
    trailLightColor,
    trailHeavyColor,
  } = config.renderer;

  const group = new THREE.Group();
  group.name = 'CharacterVisualRoot';

  // Yuvarlanma eğilmesini yere sabit gölgeden ayıran gövde alt grubu
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const capsuleLength = Math.max(0.5, height - radius * 2);
  const bodyGeo = new THREE.CapsuleGeometry(radius, capsuleLength, 8, 18);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: characterBodyColor,
    roughness: 0.62,
    metalness: 0.16,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.position.y = height * 0.5;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyPivot.add(bodyMesh);

  // Silueti netleştiren ince bel/göğüs şeridi
  const trimGeo = new THREE.CylinderGeometry(radius + 0.18, radius + 0.18, 1.5, 18);
  const trimMat = new THREE.MeshStandardMaterial({
    color: characterTrimColor,
    roughness: 0.5,
    metalness: 0.35,
  });
  const trimMesh = new THREE.Mesh(trimGeo, trimMat);
  trimMesh.position.y = height * 0.54;
  trimMesh.castShadow = true;
  bodyPivot.add(trimMesh);

  // Ön yön (+Z) işaretçileri
  const frontMat = new THREE.MeshStandardMaterial({
    color: characterFrontColor,
    emissive: 0x5c3f14,
    emissiveIntensity: 0.65,
    roughness: 0.35,
    metalness: 0.35,
  });

  const coneGeo = new THREE.ConeGeometry(radius * 0.56, radius * 1.35, 4);
  const pointerMesh = new THREE.Mesh(coneGeo, frontMat);
  pointerMesh.rotation.x = Math.PI * 0.5;
  pointerMesh.rotation.z = Math.PI * 0.25;
  pointerMesh.position.set(0, height * 0.78, radius + 1.1);
  pointerMesh.castShadow = true;
  bodyPivot.add(pointerMesh);

  const crestGeo = new THREE.ConeGeometry(radius * 0.62, radius * 1.55, 3);
  const crestMesh = new THREE.Mesh(crestGeo, frontMat);
  crestMesh.rotation.x = Math.PI * 0.5;
  crestMesh.scale.set(1.0, 1.0, 0.36);
  crestMesh.position.set(0, height - 0.5, radius * 0.35);
  crestMesh.castShadow = true;
  bodyPivot.add(crestMesh);

  const visorGeo = new THREE.BoxGeometry(radius * 1.18, 1.5, radius * 0.8);
  const visorMesh = new THREE.Mesh(visorGeo, frontMat);
  visorMesh.position.set(0, height * 0.86, radius * 0.58);
  visorMesh.castShadow = true;
  bodyPivot.add(visorMesh);

  // Placeholder kılıç (saldırı eğim grubu -> savurma açısı grubu -> kılıç parçaları)
  const swingTiltGroup = new THREE.Group();
  swingTiltGroup.position.set(0, height * 0.54, 0);
  bodyPivot.add(swingTiltGroup);

  const weaponPivot = new THREE.Group();
  swingTiltGroup.add(weaponPivot);

  const gripGeo = new THREE.BoxGeometry(0.75, 0.75, 2.4);
  const gripMat = new THREE.MeshStandardMaterial({
    color: swordGripColor,
    roughness: 0.85,
    metalness: 0.1,
  });
  const gripMesh = new THREE.Mesh(gripGeo, gripMat);
  gripMesh.position.set(0, 0, radius + 0.9);
  gripMesh.castShadow = true;
  weaponPivot.add(gripMesh);

  const guardGeo = new THREE.BoxGeometry(3.4, 0.75, 0.85);
  const guardMat = new THREE.MeshStandardMaterial({
    color: swordGuardColor,
    roughness: 0.4,
    metalness: 0.65,
  });
  const guardMesh = new THREE.Mesh(guardGeo, guardMat);
  guardMesh.position.set(0, 0, radius + 2.2);
  guardMesh.castShadow = true;
  weaponPivot.add(guardMesh);

  // Uzun placeholder kılıç gövdesi (toplam uç erişimi ~15 birim)
  const bladeLength = 10.6;
  const bladeGeo = new THREE.BoxGeometry(1.15, 0.42, bladeLength);
  const bladeMat = new THREE.MeshStandardMaterial({
    color: swordBladeColor,
    emissive: 0x1e2430,
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.72,
  });
  const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
  bladeMesh.position.set(0, 0, radius + 2.6 + bladeLength * 0.5);
  bladeMesh.castShadow = true;
  weaponPivot.add(bladeMesh);

  // Kılıç savurma yayı izi (arc trail)
  const trailObj = createArcTrailMesh();
  trailObj.mesh.position.y = height * 0.54;
  group.add(trailObj.mesh);

  // Yumuşak zemin temas gölgesi
  const shadowTex = createContactShadowTexture();
  const contactGeo = new THREE.CircleGeometry(radius * 1.45, 24);
  const contactMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const contactMesh = new THREE.Mesh(contactGeo, contactMat);
  contactMesh.rotation.x = -Math.PI * 0.5;
  contactMesh.position.y = 0.08;
  group.add(contactMesh);

  const idleWeaponYaw = -0.62;
  const idleWeaponPitch = 0.22;

  function updateWeaponAndBody(combatState) {
    if (!combatState) {
      weaponPivot.rotation.set(idleWeaponPitch, idleWeaponYaw, 0);
      swingTiltGroup.rotation.set(0, 0, 0);
      bodyPivot.rotation.set(0, 0, 0);
      bodyPivot.scale.set(1, 1, 1);
      bodyPivot.position.y = 0;
      return;
    }

    const act = combatState.action;

    // Yuvarlanma animasyonu ve ilk 250 ms dokunulmazlık (i-frame) yanıp sönmesi
    if (act.type === 'roll') {
      const dur = Math.max(config.combat.roll.durationMs / 1000, 1e-4);
      const progress = clamp(act.phaseElapsed / dur, 0, 1);
      const tuck = Math.sin(progress * Math.PI);

      bodyPivot.rotation.x = tuck * 0.58;
      bodyPivot.scale.set(1 + tuck * 0.06, 1 - tuck * 0.14, 1 + tuck * 0.06);
      bodyPivot.position.y = -tuck * 1.1;

      swingTiltGroup.rotation.set(0, 0, 0);
      weaponPivot.rotation.set(0.35, -1.25, 0);
    } else {
      bodyPivot.rotation.set(0, 0, 0);
      bodyPivot.scale.set(1, 1, 1);
      bodyPivot.position.y = 0;
    }

    if (act.isInvulnerable) {
      const freq = config.combat.roll.flashFrequencyHz;
      const pulse = 0.5 + 0.5 * Math.sin(act.invulnElapsed * freq * Math.PI * 2);
      bodyMat.emissive.setHex(0xdde8ff);
      bodyMat.emissiveIntensity = 0.18 + pulse * 0.62;
      bodyMat.transparent = true;
      bodyMat.opacity = 0.58 + pulse * 0.38;
    } else {
      bodyMat.emissive.setHex(0x000000);
      bodyMat.emissiveIntensity = 0;
      if (bodyMat.transparent) {
        bodyMat.transparent = false;
        bodyMat.opacity = 1;
      }
    }

    // Saldırı kılıç animasyonu (hazırlık -> aktif savurma -> toparlanma)
    if ((act.type === 'light' || act.type === 'heavy') && act.swing) {
      const startRad = degToRad(act.swing.startDeg);
      const endRad = degToRad(act.swing.endDeg);
      const tilt = act.swing.tiltRad || 0;
      const p = clamp(act.phaseElapsed / Math.max(act.phaseDuration, 1e-4), 0, 1);

      swingTiltGroup.rotation.set(0, 0, -tilt);

      if (act.phase === 'windup') {
        const ease = 1 - Math.pow(1 - p, 2);
        const pullBack = startRad + Math.sign(startRad || -1) * 0.22 * ease;
        weaponPivot.rotation.y = lerp(idleWeaponYaw, pullBack, ease);
        weaponPivot.rotation.x = lerp(idleWeaponPitch, -0.22, ease);
      } else if (act.phase === 'active') {
        const swingEase = 1 - Math.pow(1 - p, 2.3);
        weaponPivot.rotation.y = lerp(startRad, endRad, swingEase);
        weaponPivot.rotation.x = 0.04;
      } else {
        const recoverEase = 1 - Math.pow(1 - p, 2);
        weaponPivot.rotation.y = lerp(endRad, idleWeaponYaw, recoverEase);
        weaponPivot.rotation.x = lerp(0.04, idleWeaponPitch, recoverEase);
      }

      bladeMat.emissive.setHex(act.type === 'heavy' ? 0x6b2f14 : 0x3a3220);
      bladeMat.emissiveIntensity = act.phase === 'active' ? 0.95 : 0.45;
    } else if (act.type !== 'roll') {
      swingTiltGroup.rotation.set(0, 0, 0);
      weaponPivot.rotation.set(idleWeaponPitch, idleWeaponYaw, 0);
      bladeMat.emissive.setHex(0x1e2430);
      bladeMat.emissiveIntensity = 0.35;
    }

    // Yay kılıç izi (arc trail) güncellemesi
    const tr = combatState.trail;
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
      trailObj.mat.color.setHex(tr.isHeavy ? trailHeavyColor : trailLightColor);
      trailObj.mat.opacity = clamp(tr.fadeAlpha, 0, 1) * (tr.isHeavy ? 0.95 : 0.85);
      trailObj.mesh.visible = trailObj.mat.opacity > 0.02;
    } else {
      trailObj.mesh.visible = false;
    }
  }

  function sync(characterState, combatState = null) {
    group.position.set(characterState.x, 0, characterState.z);
    group.rotation.y = characterState.yaw;
    updateWeaponAndBody(combatState);
  }

  function dispose() {
    bodyGeo.dispose();
    bodyMat.dispose();
    trimGeo.dispose();
    trimMat.dispose();
    coneGeo.dispose();
    crestGeo.dispose();
    visorGeo.dispose();
    frontMat.dispose();
    gripGeo.dispose();
    gripMat.dispose();
    guardGeo.dispose();
    guardMat.dispose();
    bladeGeo.dispose();
    bladeMat.dispose();
    trailObj.geo.dispose();
    trailObj.mat.dispose();
    trailObj.tex.dispose();
    contactGeo.dispose();
    contactMat.dispose();
    shadowTex.dispose();
  }

  return {
    group,
    sync,
    dispose,
  };
}

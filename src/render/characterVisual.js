import * as THREE from '../../vendor/three/three.module.js';

// Karakter görselleştirme katmanı oyun mantığından tamamen ayrıdır;
// ileride gerçek bir 3B model (GLTF) veya sprite ile kolayca değiştirilebilir.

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

export function createCharacterVisual(config) {
  const { height, radius } = config.character;
  const {
    characterBodyColor,
    characterTrimColor,
    characterFrontColor,
  } = config.renderer;

  const group = new THREE.Group();
  group.name = 'CharacterVisualRoot';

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
  group.add(bodyMesh);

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
  group.add(trimMesh);

  // Ön yön (+Z) işaretçileri: üstten (56° / 64°) bakışta yönü net okutur.
  const frontMat = new THREE.MeshStandardMaterial({
    color: characterFrontColor,
    emissive: 0x5c3f14,
    emissiveIntensity: 0.65,
    roughness: 0.35,
    metalness: 0.35,
  });

  // İleri bakan ok/kama ucu (+Z) — omuz/baş önünde
  const coneGeo = new THREE.ConeGeometry(radius * 0.56, radius * 1.35, 4);
  const pointerMesh = new THREE.Mesh(coneGeo, frontMat);
  pointerMesh.rotation.x = Math.PI * 0.5;
  pointerMesh.rotation.z = Math.PI * 0.25;
  pointerMesh.position.set(0, height * 0.78, radius + 1.1);
  pointerMesh.castShadow = true;
  group.add(pointerMesh);

  // Tepe yön oku (+Z): 56° / 64° üstten bakışta ve duvara dayalıyken bile yönü net gösterir
  const crestGeo = new THREE.ConeGeometry(radius * 0.62, radius * 1.55, 3);
  const crestMesh = new THREE.Mesh(crestGeo, frontMat);
  crestMesh.rotation.x = Math.PI * 0.5;
  crestMesh.scale.set(1.0, 1.0, 0.36);
  crestMesh.position.set(0, height - 0.5, radius * 0.35);
  crestMesh.castShadow = true;
  group.add(crestMesh);

  // Üst ön vizör şeridi
  const visorGeo = new THREE.BoxGeometry(radius * 1.18, 1.5, radius * 0.8);
  const visorMesh = new THREE.Mesh(visorGeo, frontMat);
  visorMesh.position.set(0, height * 0.86, radius * 0.58);
  visorMesh.castShadow = true;
  group.add(visorMesh);

  // Kılıç tutucu pivot (sağ omuz/el hizası) ve placeholder uzun kılıç kutusu
  const swordPivot = new THREE.Group();
  swordPivot.position.set(0, height * 0.56, 0);
  group.add(swordPivot);

  const swordGeo = new THREE.BoxGeometry(1.15, 1.35, 13.5);
  const swordMat = new THREE.MeshStandardMaterial({
    color: 0xc8d0de,
    roughness: 0.35,
    metalness: 0.65,
  });
  const swordMesh = new THREE.Mesh(swordGeo, swordMat);
  swordMesh.position.set(radius + 1.1, 0, 5.8);
  swordMesh.castShadow = true;
  swordPivot.add(swordMesh);

  // Kılıç savurma izi (arc trail)
  const arcGeo = new THREE.RingGeometry(radius + 2.2, radius + 12.2, 24, 1, -Math.PI * 0.38, Math.PI * 0.76);
  const arcMat = new THREE.MeshBasicMaterial({
    color: characterFrontColor,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const arcTrailMesh = new THREE.Mesh(arcGeo, arcMat);
  arcTrailMesh.rotation.x = -Math.PI * 0.5;
  arcTrailMesh.rotation.z = Math.PI * 0.5; // +Z ileri yönüne hizala
  arcTrailMesh.position.y = height * 0.55;
  arcTrailMesh.visible = false;
  group.add(arcTrailMesh);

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

  function sync(characterState, combatState = null) {
    group.position.set(characterState.x, 0, characterState.z);
    group.rotation.y = characterState.yaw;

    // Dokunulmazlık (i-frame) sırasında hafifçe yanıp sönme
    if (combatState && combatState.dodge.invulnerable) {
      const blink = Math.sin(combatState.dodge.elapsedMs * 0.08) > 0;
      bodyMat.transparent = true;
      bodyMat.opacity = blink ? 0.42 : 0.85;
    } else {
      bodyMat.transparent = false;
      bodyMat.opacity = 1;
    }

    // Kılıç ve savurma izi animasyonu
    const atk = combatState ? combatState.attack : null;
    if (!atk || atk.phase === 'idle') {
      swordPivot.rotation.y = -0.35;
      swordPivot.rotation.x = 0.15;
      arcTrailMesh.visible = false;
      arcMat.opacity = 0;
      return;
    }

    const t = Math.min(1, atk.phaseElapsedMs / Math.max(1, atk.phaseDurationMs));
    const dirSign = atk.comboIndex % 2 === 1 ? -1 : 1;
    const isHeavy = atk.kind === 'heavy';
    const sweepSpan = isHeavy ? 1.55 : 1.25;

    if (atk.phase === 'windup') {
      swordPivot.rotation.y = -dirSign * (0.35 + sweepSpan * 0.65 * t);
      swordPivot.rotation.x = isHeavy ? -0.35 * t : 0;
      arcTrailMesh.visible = false;
    } else if (atk.phase === 'active') {
      const swing = -sweepSpan + sweepSpan * 2 * t;
      swordPivot.rotation.y = dirSign * swing;
      swordPivot.rotation.x = 0;
      arcTrailMesh.visible = true;
      arcMat.color.setHex(isHeavy ? 0xffe094 : characterFrontColor);
      arcMat.opacity = 0.62 * (1 - t * 0.35);
    } else {
      // recovery
      swordPivot.rotation.y = dirSign * sweepSpan * (1 - t * 0.65);
      swordPivot.rotation.x = 0.15 * t;
      if (t < 0.45) {
        arcTrailMesh.visible = true;
        arcMat.opacity = 0.35 * (1 - t / 0.45);
      } else {
        arcTrailMesh.visible = false;
      }
    }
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
    swordGeo.dispose();
    swordMat.dispose();
    arcGeo.dispose();
    arcMat.dispose();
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

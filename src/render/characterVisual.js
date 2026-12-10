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

  function sync(characterState) {
    group.position.set(characterState.x, 0, characterState.z);
    group.rotation.y = characterState.yaw;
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

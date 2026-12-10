import * as THREE from '../../vendor/three/three.module.js';
import { createBossVisual } from './bossVisual.js';
import { createCharacterVisual } from './characterVisual.js';
import { createCheckpointVisuals } from './checkpointVisual.js';
import { createDummyVisuals } from './dummyVisual.js';
import { createEnemyVisuals } from './enemyVisual.js';
import { createLevelVisual } from './levelVisual.js';
import { createVfxManager } from './vfxManager.js';

// Sahne kurulumu: tek bir düzlem üzerinde shader tabanlı anti-aliased 100/1000 ızgarası,
// mesafe referans kutuları (500, 2000, 5000), test engelleri, kontrol noktaları, kuklalar, düşmanlar ve karakter.

const _projVec = new THREE.Vector3();

export function projectWorldToScreen(x, y, z, camera, viewWidth, viewHeight, out = { x: 0, y: 0, visible: false }) {
  _projVec.set(x, y, z).project(camera);
  out.x = (_projVec.x * 0.5 + 0.5) * viewWidth;
  out.y = (-_projVec.y * 0.5 + 0.5) * viewHeight;
  out.visible =
    _projVec.z >= -1 &&
    _projVec.z <= 1 &&
    out.x >= -60 &&
    out.x <= viewWidth + 60 &&
    out.y >= -60 &&
    out.y <= viewHeight + 60;
  return out;
}

function createGroundMesh(config) {
  const { width, depth, gridMinorStep, gridMajorStep, boundaryVisualWidth } = config.world;
  const { groundColor, gridMinorColor, gridMajorColor, boundaryColor } = config.renderer;

  const geometry = new THREE.PlaneGeometry(width, depth, 1, 1);
  geometry.rotateX(-Math.PI * 0.5);

  const uniforms = {
    uGroundColor: { value: new THREE.Color(groundColor) },
    uMinorColor: { value: new THREE.Color(gridMinorColor) },
    uMajorColor: { value: new THREE.Color(gridMajorColor) },
    uBoundaryColor: { value: new THREE.Color(boundaryColor) },
    uMinorStep: { value: gridMinorStep },
    uMajorStep: { value: gridMajorStep },
    uHalfSize: { value: new THREE.Vector2(width * 0.5, depth * 0.5) },
    uBoundaryWidth: { value: boundaryVisualWidth },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.04,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGridWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGridWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGridWorldPos;
        uniform vec3 uGroundColor;
        uniform vec3 uMinorColor;
        uniform vec3 uMajorColor;
        uniform vec3 uBoundaryColor;
        uniform float uMinorStep;
        uniform float uMajorStep;
        uniform vec2 uHalfSize;
        uniform float uBoundaryWidth;

        float computeGridLine(vec2 coord, float stepSize, float pxWidth, out float maxDeriv) {
          vec2 p = coord / stepSize;
          vec2 deriv = max(fwidth(p), vec2(1e-5));
          maxDeriv = max(deriv.x, deriv.y);
          vec2 grid = abs(fract(p - 0.5) - 0.5) / deriv;
          float lineDist = min(grid.x, grid.y);
          return 1.0 - min(lineDist / pxWidth, 1.0);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 xz = vGridWorldPos.xz;

        float minorDeriv = 0.0;
        float minorLine = computeGridLine(xz, uMinorStep, 1.15, minorDeriv);
        float minorFade = smoothstep(0.45, 0.12, minorDeriv);
        minorLine *= minorFade;

        float majorDeriv = 0.0;
        float majorLine = computeGridLine(xz, uMajorStep, 2.0, majorDeriv);
        float majorFade = smoothstep(0.65, 0.15, majorDeriv);
        majorLine *= majorFade;

        vec2 majorCell = floor(xz / uMajorStep);
        float checker = mod(majorCell.x + majorCell.y, 2.0);
        vec3 baseCol = uGroundColor * mix(0.95, 1.05, checker);

        vec3 col = mix(baseCol, uMinorColor, minorLine * 0.85);
        col = mix(col, uMajorColor, majorLine * 0.92);

        float originDist = length(xz);
        float originRing = 1.0 - smoothstep(0.0, 1.6, abs(originDist - 18.0));
        col = mix(col, uMajorColor * 1.25, originRing * 0.65);

        float distToEdge = min(uHalfSize.x - abs(xz.x), uHalfSize.y - abs(xz.y));
        float borderBand = 1.0 - smoothstep(0.0, uBoundaryWidth, distToEdge);
        col = mix(col, uBoundaryColor, borderBand * 0.82);

        diffuseColor.rgb = col;`
      );
  };

  material.customProgramCacheKey = () => 'sinan-ground-grid-v2';

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'GroundPlane';
  mesh.receiveShadow = true;
  return mesh;
}

function createColliderMeshes(colliders) {
  const group = new THREE.Group();
  group.name = 'WorldColliders';

  const disposables = [];
  const edgeLineMat = new THREE.LineBasicMaterial({
    color: 0x8d97ab,
    transparent: true,
    opacity: 0.28,
  });
  disposables.push(edgeLineMat);

  for (const box of colliders) {
    const geo = new THREE.BoxGeometry(box.width, box.height, box.depth);
    const isLandmark = box.kind === 'landmark';

    const mat = new THREE.MeshStandardMaterial({
      color: box.color,
      roughness: isLandmark ? 0.56 : 0.86,
      metalness: isLandmark ? 0.18 : 0.08,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(box.x, box.height * 0.5, box.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edgesGeo = new THREE.EdgesGeometry(geo);
    const edges = new THREE.LineSegments(edgesGeo, edgeLineMat);
    mesh.add(edges);

    group.add(mesh);
    disposables.push(geo, mat, edgesGeo);
  }

  return { group, disposables };
}

export function createSceneRenderer(canvas, config, worldState, combatState = null) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, config.renderer.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(config.renderer.backgroundColor);
  scene.fog = new THREE.Fog(
    config.renderer.backgroundColor,
    config.renderer.fogNear,
    config.renderer.fogFar
  );

  // Aydınlatma
  const hemiLight = new THREE.HemisphereLight(0xaec4e8, 0x3a3228, 1.15);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfff1da, 1.75);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = config.renderer.shadowMapSize;
  dirLight.shadow.mapSize.height = config.renderer.shadowMapSize;
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.normalBias = 0.25;

  const frustumHalf = config.renderer.shadowFrustumHalf;
  dirLight.shadow.camera.left = -frustumHalf;
  dirLight.shadow.camera.right = frustumHalf;
  dirLight.shadow.camera.top = frustumHalf;
  dirLight.shadow.camera.bottom = -frustumHalf;
  dirLight.shadow.camera.near = 20;
  dirLight.shadow.camera.far = 650;

  const lightOffset = new THREE.Vector3(140, 260, 120);
  dirLight.position.copy(lightOffset);
  scene.add(dirLight);
  scene.add(dirLight.target);

  // Zemin
  const groundMesh = createGroundMesh(config);
  scene.add(groundMesh);

  // Engeller, seviye blokları veya eski test kutuları
  const levelVisual = config.level
    ? createLevelVisual(config, combatState?.interactables || [])
    : null;
  let colliderGroup = null;
  let colliderDisposables = [];

  if (levelVisual) {
    scene.add(levelVisual.group);
  } else {
    const legacy = createColliderMeshes(worldState.colliders);
    colliderGroup = legacy.group;
    colliderDisposables = legacy.disposables;
    scene.add(colliderGroup);
  }

  // Kontrol noktaları
  const checkpointVisuals = combatState ? createCheckpointVisuals(config, combatState.checkpoints) : null;
  if (checkpointVisuals) {
    scene.add(checkpointVisuals.group);
    checkpointVisuals.sync(combatState.checkpoints, combatState.activeCheckpoint.id, 0);
  }

  // Test kuklaları
  const dummyVisuals = combatState && combatState.dummies.length > 0
    ? createDummyVisuals(config, combatState.dummies)
    : null;
  if (dummyVisuals) {
    scene.add(dummyVisuals.group);
    dummyVisuals.sync(combatState.dummies);
  }

  // Düşmanlar
  const enemyVisuals = combatState ? createEnemyVisuals(config, combatState.enemies) : null;
  if (enemyVisuals) {
    scene.add(enemyVisuals.group);
    enemyVisuals.sync(combatState.enemies, false);
  }

  // Boss ("Havari") ve Sis Kapısı
  const bossVisual = combatState?.bossState ? createBossVisual(config, combatState.bossState) : null;
  if (bossVisual) {
    scene.add(bossVisual.group);
    bossVisual.sync(combatState.bossState, false, 0, 0);
  }

  // Karakter görseli
  const characterVisual = createCharacterVisual(config);
  scene.add(characterVisual.group);
  characterVisual.sync(worldState.character, combatState, 0);

  // Havuzlu 3B vuruş ve hareket efektleri
  const vfx = createVfxManager();
  scene.add(vfx.group);

  const texelWorldSize = (frustumHalf * 2) / config.renderer.shadowMapSize;

  function resize(width, height) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, config.renderer.maxPixelRatio));
    renderer.setSize(width, height, false);
  }

  function render(camera, characterState, currentCombatState = combatState, debugMode = false, simDt = 0.016, rawDt = 0.016) {
    characterVisual.sync(characterState, currentCombatState, simDt);
    if (levelVisual) {
      levelVisual.sync(
        camera.position,
        characterState,
        currentCombatState?.interactables || [],
        rawDt,
        worldState.colliders
      );
    }
    if (dummyVisuals && currentCombatState) {
      dummyVisuals.sync(currentCombatState.dummies);
    }
    if (enemyVisuals && currentCombatState) {
      enemyVisuals.sync(
        currentCombatState.enemies,
        debugMode,
        simDt,
        currentCombatState.lockOn?.targetId ?? null
      );
    }
    if (bossVisual && currentCombatState?.bossState) {
      bossVisual.sync(currentCombatState.bossState, debugMode, simDt, rawDt);
    }
    if (checkpointVisuals && currentCombatState) {
      checkpointVisuals.sync(currentCombatState.checkpoints, currentCombatState.activeCheckpoint.id, rawDt);
    }
    vfx.update(rawDt, simDt);

    // Gölge titremesini önlemek için gölge hedefini texel adımlarına yuvarla
    const snapX = Math.round(characterState.x / texelWorldSize) * texelWorldSize;
    const snapY = characterState.y || 0;
    const snapZ = Math.round(characterState.z / texelWorldSize) * texelWorldSize;
    dirLight.target.position.set(snapX, snapY, snapZ);
    dirLight.position.set(snapX + lightOffset.x, snapY + lightOffset.y, snapZ + lightOffset.z);

    renderer.render(scene, camera);
  }

  function getOccludedCount() {
    return levelVisual ? levelVisual.getOccludedCount() : 0;
  }

  function dispose() {
    characterVisual.dispose();
    levelVisual?.dispose();
    checkpointVisuals?.dispose();
    dummyVisuals?.dispose();
    enemyVisuals?.dispose();
    bossVisual?.dispose();
    vfx.dispose();
    groundMesh.geometry.dispose();
    groundMesh.material.dispose();
    for (const item of colliderDisposables) {
      item.dispose();
    }
    renderer.dispose();
  }

  return {
    vfx,
    getOccludedCount,
    resize,
    render,
    dispose,
  };
}

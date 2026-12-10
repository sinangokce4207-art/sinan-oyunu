import * as THREE from '../../vendor/three/three.module.js';
import { roadCenterX, roadHalfWidth } from '../game/levelData.js';

// Aşama 4A Gri Kutu (Blockout) Harita Görselleştiricisi:
// - Bölge zeminleri (Savaş Alanı, S-kıvrımlı Yol, Kamp, Yan Yol + Açıklık, Şehir Kapısı önü)
// - Tekrarlayan ceset, kırık mızrak ve yer taşları için InstancedMesh yığınları (60 FPS)
// - "engel" etiketli yapılar için grup bazlı birleştirilmiş BufferGeometry ve yumuşak %65 kamera saydamlığı
// - Etkileşimli nesneler (parlayan cesette ilk kılıç, açılabilir sandık, genel kol)

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

// Hızlı analitik ışın parçası vs AABB kesişim testi (sıfır bellek tahsisi)
export function segmentIntersectsAabb(ax, ay, az, bx, by, bz, aabb, padXZ = 0) {
  const minX = aabb.minX - padXZ;
  const maxX = aabb.maxX + padXZ;
  const minY = aabb.minY;
  const maxY = aabb.maxY;
  const minZ = aabb.minZ - padXZ;
  const maxZ = aabb.maxZ + padXZ;

  // Hızlı menzil reddi
  if (Math.max(ax, bx) < minX || Math.min(ax, bx) > maxX) return false;
  if (Math.max(az, bz) < minZ || Math.min(az, bz) > maxZ) return false;
  if (Math.max(ay, by) < minY || Math.min(ay, by) > maxY) return false;

  let tMin = 0;
  let tMax = 1;

  const dx = bx - ax;
  if (Math.abs(dx) < 1e-6) {
    if (ax < minX || ax > maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ax) * inv;
    let t2 = (maxX - ax) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  const dy = by - ay;
  if (Math.abs(dy) < 1e-6) {
    if (ay < minY || ay > maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - ay) * inv;
    let t2 = (maxY - ay) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  const dz = bz - az;
  if (Math.abs(dz) < 1e-6) {
    if (az < minZ || az > maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - az) * inv;
    let t2 = (maxZ - az) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  return tMin <= tMax && tMax >= 0 && tMin <= 1;
}

// Birden fazla kutu parçasını tek BufferGeometry + vertex color içinde birleştirir (draw call azaltımı)
function mergeColoredBoxSpecs(boxSpecs) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const srcPos = unitBox.getAttribute('position');
  const srcNorm = unitBox.getAttribute('normal');
  const srcIdx = unitBox.getIndex();

  const vPerBox = srcPos.count;
  const iPerBox = srcIdx.count;
  const count = boxSpecs.length;

  const positions = new Float32Array(count * vPerBox * 3);
  const normals = new Float32Array(count * vPerBox * 3);
  const colors = new Float32Array(count * vPerBox * 3);
  const indices = new Uint32Array(count * iPerBox);

  const tmpCol = new THREE.Color();
  const aabb = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  };

  for (let b = 0; b < count; b++) {
    const box = boxSpecs[b];
    const hw = box.width * 0.5;
    const hh = box.height * 0.5;
    const hd = box.depth * 0.5;
    const cy = (box.yOffset || 0) + hh;

    aabb.minX = Math.min(aabb.minX, box.x - hw);
    aabb.maxX = Math.max(aabb.maxX, box.x + hw);
    aabb.minY = Math.min(aabb.minY, (box.yOffset || 0));
    aabb.maxY = Math.max(aabb.maxY, (box.yOffset || 0) + box.height);
    aabb.minZ = Math.min(aabb.minZ, box.z - hd);
    aabb.maxZ = Math.max(aabb.maxZ, box.z + hd);

    tmpCol.setHex(box.color ?? 0x4b5568);
    const vBase = b * vPerBox;

    for (let v = 0; v < vPerBox; v++) {
      const dst = (vBase + v) * 3;
      positions[dst] = srcPos.getX(v) * box.width + box.x;
      positions[dst + 1] = srcPos.getY(v) * box.height + cy;
      positions[dst + 2] = srcPos.getZ(v) * box.depth + box.z;

      normals[dst] = srcNorm.getX(v);
      normals[dst + 1] = srcNorm.getY(v);
      normals[dst + 2] = srcNorm.getZ(v);

      colors[dst] = tmpCol.r;
      colors[dst + 1] = tmpCol.g;
      colors[dst + 2] = tmpCol.b;
    }

    const iBase = b * iPerBox;
    for (let k = 0; k < iPerBox; k++) {
      indices[iBase + k] = srcIdx.getX(k) + vBase;
    }
  }

  unitBox.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return { geo, aabb };
}

function createRoadFloorGeometry(zStart, zEnd, segments = 50) {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const normals = new Float32Array((segments + 1) * 2 * 3);
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = zStart + (zEnd - zStart) * t;
    const cx = roadCenterX(z);
    const hw = roadHalfWidth(z) + 18;

    const vBase = i * 6;
    positions[vBase] = cx - hw;
    positions[vBase + 1] = 0;
    positions[vBase + 2] = z;

    positions[vBase + 3] = cx + hw;
    positions[vBase + 4] = 0;
    positions[vBase + 5] = z;

    normals[vBase + 1] = 1;
    normals[vBase + 4] = 1;

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export function createLevelVisual(config, interactables = []) {
  const level = config.level;
  const group = new THREE.Group();
  group.name = 'LevelStage4ARoot';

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

  // === 1. BÖLGE ZEMİNLERİ (hafif farklı düz gri/kahve tonları) ===
  const zBf = level.zones.battlefield;
  const bfGeo = trackGeo(new THREE.PlaneGeometry(zBf.width, zBf.depth));
  bfGeo.rotateX(-Math.PI * 0.5);
  const bfMat = trackMat(new THREE.MeshStandardMaterial({ color: zBf.floorColor, roughness: 0.96, metalness: 0.02 }));
  const bfMesh = new THREE.Mesh(bfGeo, bfMat);
  bfMesh.position.set(zBf.x, 0.04, zBf.z);
  bfMesh.receiveShadow = true;
  group.add(bfMesh);

  const zRoad = level.zones.road;
  const roadGeo = trackGeo(createRoadFloorGeometry(zRoad.zStart, zRoad.zEnd, 52));
  const roadMat = trackMat(new THREE.MeshStandardMaterial({ color: zRoad.floorColor, roughness: 0.94, metalness: 0.04 }));
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.position.y = 0.05;
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const zCamp = level.zones.camp;
  const campGeo = trackGeo(new THREE.CircleGeometry(zCamp.width * 0.5, 32));
  campGeo.rotateX(-Math.PI * 0.5);
  const campMat = trackMat(new THREE.MeshStandardMaterial({ color: zCamp.floorColor, roughness: 0.96, metalness: 0.02 }));
  const campMesh = new THREE.Mesh(campGeo, campMat);
  campMesh.position.set(zCamp.x, 0.07, zCamp.z);
  campMesh.scale.set(1, 1, zCamp.depth / zCamp.width);
  campMesh.receiveShadow = true;
  group.add(campMesh);

  const zSide = level.zones.sidePath;
  const sideMat = trackMat(new THREE.MeshStandardMaterial({ color: zSide.floorColor, roughness: 0.96, metalness: 0.02 }));
  const sideBranchW = Math.abs(zSide.xStart - zSide.xEnd);
  const sideBranchGeo = trackGeo(new THREE.PlaneGeometry(sideBranchW, zSide.depth));
  sideBranchGeo.rotateX(-Math.PI * 0.5);
  const sideBranchMesh = new THREE.Mesh(sideBranchGeo, sideMat);
  sideBranchMesh.position.set((zSide.xStart + zSide.xEnd) * 0.5, 0.055, zSide.z);
  sideBranchMesh.receiveShadow = true;
  group.add(sideBranchMesh);

  const clearGeo = trackGeo(new THREE.PlaneGeometry(zSide.clearing.width, zSide.clearing.depth));
  clearGeo.rotateX(-Math.PI * 0.5);
  const clearMesh = new THREE.Mesh(clearGeo, sideMat);
  clearMesh.position.set(zSide.clearing.x, 0.06, zSide.clearing.z);
  clearMesh.receiveShadow = true;
  group.add(clearMesh);

  if (level.zones.shortcutPath) {
    const zShort = level.zones.shortcutPath;
    const shortGeo = trackGeo(new THREE.PlaneGeometry(zShort.width, zShort.depth));
    shortGeo.rotateX(-Math.PI * 0.5);
    const shortMat = trackMat(new THREE.MeshStandardMaterial({ color: zShort.floorColor, roughness: 0.95, metalness: 0.04 }));
    const shortMesh = new THREE.Mesh(shortGeo, shortMat);
    shortMesh.position.set(zShort.x, 0.055, zShort.z);
    shortMesh.receiveShadow = true;
    group.add(shortMesh);
  }

  const zFore = level.zones.gateForecourt;
  const foreGeo = trackGeo(new THREE.PlaneGeometry(zFore.width, zFore.depth));
  foreGeo.rotateX(-Math.PI * 0.5);
  const foreMat = trackMat(new THREE.MeshStandardMaterial({ color: zFore.floorColor, roughness: 0.9, metalness: 0.06 }));
  const foreMesh = new THREE.Mesh(foreGeo, foreMat);
  foreMesh.position.set(zFore.x, 0.075, zFore.z);
  foreMesh.receiveShadow = true;
  group.add(foreMesh);

  // Aşama 4B zeminleri: Şehir, Ana Cadde, Pazar Meydanı, Kale platosu ve Boss Arenası
  if (level.zones.city) {
    const zCity = level.zones.city;
    const cityGeo = trackGeo(new THREE.PlaneGeometry(zCity.width, zCity.depth));
    cityGeo.rotateX(-Math.PI * 0.5);
    const cityMat = trackMat(new THREE.MeshStandardMaterial({ color: zCity.floorColor, roughness: 0.96, metalness: 0.03 }));
    const cityMesh = new THREE.Mesh(cityGeo, cityMat);
    cityMesh.position.set(zCity.x, 0.035, zCity.z);
    cityMesh.receiveShadow = true;
    group.add(cityMesh);
  }

  if (level.zones.mainAvenue) {
    const zAve = level.zones.mainAvenue;
    const aveGeo = trackGeo(new THREE.PlaneGeometry(zAve.width, zAve.depth));
    aveGeo.rotateX(-Math.PI * 0.5);
    const aveMat = trackMat(new THREE.MeshStandardMaterial({ color: zAve.floorColor, roughness: 0.9, metalness: 0.05 }));
    const aveMesh = new THREE.Mesh(aveGeo, aveMat);
    aveMesh.position.set(zAve.x, 0.055, zAve.z);
    aveMesh.receiveShadow = true;
    group.add(aveMesh);
  }

  if (level.zones.marketSquare) {
    const zMkt = level.zones.marketSquare;
    const mktGeo = trackGeo(new THREE.PlaneGeometry(zMkt.width, zMkt.depth));
    mktGeo.rotateX(-Math.PI * 0.5);
    const mktMat = trackMat(new THREE.MeshStandardMaterial({ color: zMkt.floorColor, roughness: 0.93, metalness: 0.04 }));
    const mktMesh = new THREE.Mesh(mktGeo, mktMat);
    mktMesh.position.set(zMkt.x, 0.072, zMkt.z);
    mktMesh.receiveShadow = true;
    group.add(mktMesh);
  }

  if (level.zones.castle) {
    const zCast = level.zones.castle;
    const castY = zCast.y || 24;
    const castGeo = trackGeo(new THREE.BoxGeometry(zCast.width, castY, zCast.depth));
    const castMat = trackMat(new THREE.MeshStandardMaterial({ color: zCast.floorColor, roughness: 0.94, metalness: 0.05 }));
    const castMesh = new THREE.Mesh(castGeo, castMat);
    castMesh.position.set(zCast.x, castY * 0.5, zCast.z);
    castMesh.receiveShadow = true;
    group.add(castMesh);
  }

  if (level.zones.bossArena) {
    const zArena = level.zones.bossArena;
    const arenaGeo = trackGeo(new THREE.PlaneGeometry(zArena.width, zArena.depth));
    arenaGeo.rotateX(-Math.PI * 0.5);
    const arenaMat = trackMat(new THREE.MeshStandardMaterial({ color: zArena.floorColor, roughness: 0.88, metalness: 0.07 }));
    const arenaMesh = new THREE.Mesh(arenaGeo, arenaMat);
    arenaMesh.position.set(zArena.x, (zArena.y || 24) + 0.06, zArena.z);
    arenaMesh.receiveShadow = true;
    group.add(arenaMesh);
  }

  // Oynanabilir bölge dış çerçeve çizgisi
  const pb = level.playableBounds;
  const borderPts = [
    new THREE.Vector3(pb.minX, 0.16, pb.minZ),
    new THREE.Vector3(pb.maxX, 0.16, pb.minZ),
    new THREE.Vector3(pb.maxX, 0.16, pb.maxZ),
    new THREE.Vector3(pb.minX, 0.16, pb.maxZ),
  ];
  const pbGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(borderPts));
  const pbMat = trackMat(new THREE.LineBasicMaterial({ color: 0xa13b3b, transparent: true, opacity: 0.7 }));
  group.add(new THREE.LineLoop(pbGeo, pbMat));

  // === 2. TEKRARLAYAN NESNELER: INSTANCED MESH (Cesetler, Mızraklar, Moloz, Kafesler, Tezgâhlar) ===
  const dummyObj = new THREE.Object3D();
  const decor = level.decorInstances;

  // 2A. Cesetler (28 adet -> 2 InstancedMesh: gövde + baş)
  const corpseCount = decor.corpses.length;
  if (corpseCount > 0) {
    const cBodyGeo = trackGeo(new THREE.BoxGeometry(16.5, 2.5, 6.2));
    const cHeadGeo = trackGeo(new THREE.BoxGeometry(2.6, 2.4, 2.6));
    const cBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c534a, roughness: 0.9, metalness: 0.04 }));
    const cHeadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x76695d, roughness: 0.85, metalness: 0.04 }));

    const corpseBodies = new THREE.InstancedMesh(cBodyGeo, cBodyMat, corpseCount);
    const corpseHeads = new THREE.InstancedMesh(cHeadGeo, cHeadMat, corpseCount);
    corpseBodies.castShadow = true;
    corpseBodies.receiveShadow = true;

    for (let i = 0; i < corpseCount; i++) {
      const c = decor.corpses[i];
      dummyObj.position.set(c.x, 1.25, c.z);
      dummyObj.rotation.set(0, c.rotY, 0);
      dummyObj.scale.set(c.scaleX, 1, c.scaleZ);
      dummyObj.updateMatrix();
      corpseBodies.setMatrixAt(i, dummyObj.matrix);

      const hx = c.x + Math.cos(c.rotY) * 8.6 * c.scaleX;
      const hz = c.z - Math.sin(c.rotY) * 8.6 * c.scaleX;
      dummyObj.position.set(hx, 1.2, hz);
      dummyObj.rotation.set(0, c.rotY + 0.12, 0);
      dummyObj.scale.set(1, 1, 1);
      dummyObj.updateMatrix();
      corpseHeads.setMatrixAt(i, dummyObj.matrix);
    }
    corpseBodies.instanceMatrix.needsUpdate = true;
    corpseHeads.instanceMatrix.needsUpdate = true;
    group.add(corpseBodies, corpseHeads);
  }

  // 2B. Kırık Mızraklar (34 adet -> 1 InstancedMesh)
  const spearCount = decor.spears.length;
  if (spearCount > 0) {
    const spGeo = trackGeo(new THREE.BoxGeometry(0.85, 0.85, 1.0));
    const spMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f5841, roughness: 0.82, metalness: 0.12 }));
    const spearMesh = new THREE.InstancedMesh(spGeo, spMat, spearCount);
    spearMesh.castShadow = true;

    for (let i = 0; i < spearCount; i++) {
      const s = decor.spears[i];
      dummyObj.position.set(s.x, s.y, s.z);
      dummyObj.rotation.set(s.rotX, s.rotY, s.rotZ);
      dummyObj.scale.set(1, 1, s.length);
      dummyObj.updateMatrix();
      spearMesh.setMatrixAt(i, dummyObj.matrix);
    }
    spearMesh.instanceMatrix.needsUpdate = true;
    group.add(spearMesh);
  }

  // 2C. Küçük Yer Taşları ve Molozlar (38 adet -> 1 InstancedMesh)
  const rubbleCount = decor.rubble.length;
  if (rubbleCount > 0) {
    const rbGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const rbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x525660, roughness: 0.92, metalness: 0.05 }));
    const rubbleMesh = new THREE.InstancedMesh(rbGeo, rbMat, rubbleCount);
    rubbleMesh.receiveShadow = true;

    for (let i = 0; i < rubbleCount; i++) {
      const r = decor.rubble[i];
      dummyObj.position.set(r.x, r.sy * 0.5, r.z);
      dummyObj.rotation.set(0, r.rotY, 0);
      dummyObj.scale.set(r.sx, r.sy, r.sz);
      dummyObj.updateMatrix();
      rubbleMesh.setMatrixAt(i, dummyObj.matrix);
    }
    rubbleMesh.instanceMatrix.needsUpdate = true;
    group.add(rubbleMesh);
  }

  // 2D. Pazar Meydanı: 9 Parmaklıklı Köle Kafesi (InstancedMesh)
  const cages = decor.cages || [];
  if (cages.length > 0) {
    const capGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const barGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const ironMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x383e49, roughness: 0.55, metalness: 0.55 }));
    const barMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.42, metalness: 0.72 }));

    const cageCapMesh = new THREE.InstancedMesh(capGeo, ironMat, cages.length * 2);
    const barsPerCage = 16;
    const cageBarMesh = new THREE.InstancedMesh(barGeo, barMat, cages.length * barsPerCage);
    cageCapMesh.castShadow = true;
    cageCapMesh.receiveShadow = true;
    cageBarMesh.castShadow = true;

    let capIdx = 0;
    let barIdx = 0;
    for (let i = 0; i < cages.length; i++) {
      const c = cages[i];
      const half = c.size * 0.5 - 1.2;
      const barH = c.height - 2.4;

      // Alt & üst kafes çerçeve tabanı
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(c.size, 1.8, c.size);
      dummyObj.position.set(c.x, 0.9, c.z);
      dummyObj.updateMatrix();
      cageCapMesh.setMatrixAt(capIdx++, dummyObj.matrix);

      dummyObj.position.set(c.x, c.height - 0.9, c.z);
      dummyObj.updateMatrix();
      cageCapMesh.setMatrixAt(capIdx++, dummyObj.matrix);

      // 4 kenar boyunca parmaklık çubukları (köşeler dahil 16 adet)
      for (let side = 0; side < 4; side++) {
        for (let k = 0; k < 4; k++) {
          const frac = -1 + (k * 2) / 4;
          let ox = 0;
          let oz = 0;
          if (side === 0) { ox = frac * half; oz = half; }
          else if (side === 1) { ox = half; oz = -frac * half; }
          else if (side === 2) { ox = -frac * half; oz = -half; }
          else { ox = -half; oz = frac * half; }

          const isCorner = k === 0;
          const thick = isCorner ? 1.8 : 1.0;
          dummyObj.position.set(c.x + ox, 1.8 + barH * 0.5, c.z + oz);
          dummyObj.rotation.set(0, 0, 0);
          dummyObj.scale.set(thick, barH, thick);
          dummyObj.updateMatrix();
          cageBarMesh.setMatrixAt(barIdx++, dummyObj.matrix);
        }
      }
    }
    cageCapMesh.instanceMatrix.needsUpdate = true;
    cageBarMesh.instanceMatrix.needsUpdate = true;
    group.add(cageCapMesh, cageBarMesh);
  }

  // 2E. Pazar Meydanı: 7 Pazar Tezgâhı (InstancedMesh)
  const stalls = decor.stalls || [];
  if (stalls.length > 0) {
    const counterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4e36, roughness: 0.86, metalness: 0.05 }));
    const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4c3726, roughness: 0.82, metalness: 0.08 }));
    const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.02 }));

    const counterMesh = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(1, 1, 1)), counterMat, stalls.length);
    const poleMesh = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(1, 1, 1)), poleMat, stalls.length * 4);
    const canopyMesh = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(1, 1, 1)), canopyMat, stalls.length);

    counterMesh.castShadow = true;
    counterMesh.receiveShadow = true;
    poleMesh.castShadow = true;
    canopyMesh.castShadow = true;

    const tmpCol = new THREE.Color();
    let pIdx = 0;

    for (let i = 0; i < stalls.length; i++) {
      const st = stalls[i];
      dummyObj.position.set(st.x, 4.2, st.z);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(st.w - 4, 8.4, st.d * 0.58);
      dummyObj.updateMatrix();
      counterMesh.setMatrixAt(i, dummyObj.matrix);

      const pxOff = st.w * 0.5 - 2.2;
      const pzOff = st.d * 0.5 - 2.2;
      const poles = [[-pxOff, -pzOff], [pxOff, -pzOff], [-pxOff, pzOff], [pxOff, pzOff]];
      for (const [ox, oz] of poles) {
        dummyObj.position.set(st.x + ox, st.height * 0.5, st.z + oz);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.scale.set(1.8, st.height, 1.8);
        dummyObj.updateMatrix();
        poleMesh.setMatrixAt(pIdx++, dummyObj.matrix);
      }

      dummyObj.position.set(st.x, st.height - 0.5, st.z);
      dummyObj.rotation.set(0.11, 0, 0);
      dummyObj.scale.set(st.w, 2.2, st.d);
      dummyObj.updateMatrix();
      canopyMesh.setMatrixAt(i, dummyObj.matrix);
      canopyMesh.setColorAt(i, tmpCol.setHex(st.canopyColor || 0x7c4f3d));
    }

    counterMesh.instanceMatrix.needsUpdate = true;
    poleMesh.instanceMatrix.needsUpdate = true;
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
    group.add(counterMesh, poleMesh, canopyMesh);
  }

  // 2F. 8 Basamaklı Kale Rampası (Tek birleştirilmiş BufferGeometry)
  const rampSteps = decor.rampSteps || [];
  if (rampSteps.length > 0) {
    const { geo: rampGeo } = mergeColoredBoxSpecs(rampSteps);
    trackGeo(rampGeo);
    const rampMat = trackMat(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.06,
    }));
    const rampMesh = new THREE.Mesh(rampGeo, rampMat);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    group.add(rampMesh);
  }

  // === 3. YAPILAR VE KAMERA SAYDAMLIĞI ("engel" etiketli birleştirilmiş yapılar) ===
  const occluderGroups = new Map();
  const staticBoxes = [];

  for (const box of level.colliders) {
    if (box.kind === 'chest' || box.renderViaInstance || box.dynamicDoor) continue;

    if (box.occluder) {
      const gid = box.occluderGroupId || box.id;
      if (!occluderGroups.has(gid)) occluderGroups.set(gid, []);
      occluderGroups.get(gid).push(box);
    } else {
      staticBoxes.push(box);
    }
  }

  if (staticBoxes.length > 0) {
    const { geo } = mergeColoredBoxSpecs(staticBoxes);
    trackGeo(geo);
    const mat = trackMat(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.06,
    }));
    const staticMesh = new THREE.Mesh(geo, mat);
    staticMesh.castShadow = true;
    staticMesh.receiveShadow = true;
    group.add(staticMesh);
  }

  const occluders = [];
  for (const [gid, specs] of occluderGroups.entries()) {
    const { geo, aabb } = mergeColoredBoxSpecs(specs);
    trackGeo(geo);
    const mat = trackMat(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.06,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `Occluder_${gid}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    occluders.push({
      id: gid,
      aabb,
      mat,
      opacity: 1,
    });
  }

  // Açılabilir Kısayol Kapısı (parmaklıklı ahşap sürgülü kapı, koldan açılınca yukarı kalkar)
  let shortcutDoorGroup = null;
  let shortcutDoorProgress = 0;
  let cachedShortcutDoorBox = null;
  const shortcutDoorSpec = level.colliders.find((b) => b.id === 'shortcut-gate-door');
  if (shortcutDoorSpec) {
    shortcutDoorGroup = new THREE.Group();
    shortcutDoorGroup.position.set(shortcutDoorSpec.x, 0, shortcutDoorSpec.z);

    const doorWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.84, metalness: 0.08 }));
    const doorIronMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x353b46, roughness: 0.48, metalness: 0.65 }));

    const slab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(shortcutDoorSpec.width - 2, shortcutDoorSpec.height, 10)),
      doorWoodMat
    );
    slab.position.y = shortcutDoorSpec.height * 0.5;
    slab.castShadow = true;
    slab.receiveShadow = true;
    shortcutDoorGroup.add(slab);

    for (const yRatio of [0.25, 0.72]) {
      const band = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(shortcutDoorSpec.width, 4.5, 13)),
        doorIronMat
      );
      band.position.y = shortcutDoorSpec.height * yRatio;
      shortcutDoorGroup.add(band);
    }

    for (let k = -2; k <= 2; k++) {
      const bar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.2, shortcutDoorSpec.height - 4, 12.5)),
        doorIronMat
      );
      bar.position.set(k * 16, shortcutDoorSpec.height * 0.5, 0);
      shortcutDoorGroup.add(bar);
    }

    group.add(shortcutDoorGroup);
  }

  // === 4. ETKİLEŞİM NESNELERİ (Parlayan Kılıç Cesedi, Sandık, Kısayol Kolu) ===
  const interactVisuals = [];

  for (const item of interactables) {
    const root = new THREE.Group();
    root.position.set(item.x, item.y || 0, item.z);
    group.add(root);

    if (item.type === 'weapon_pickup') {
      // Parlayan ceset + gövdesine saplı büyük kılıç + altın zemin halkası
      const corpseMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0x6b5f52,
        emissive: 0x70541c,
        emissiveIntensity: 0.45,
        roughness: 0.84,
      }));
      const corpseGeo = trackGeo(new THREE.BoxGeometry(17, 2.8, 7.2));
      const corpseMesh = new THREE.Mesh(corpseGeo, corpseMat);
      corpseMesh.position.set(0, 1.4, 0);
      corpseMesh.rotation.y = 0.35;
      corpseMesh.castShadow = true;
      corpseMesh.receiveShadow = true;
      root.add(corpseMesh);

      const swordGroup = new THREE.Group();
      swordGroup.position.set(1.2, 2.6, 0.4);
      swordGroup.rotation.set(0.28, 0.25, -0.22);
      root.add(swordGroup);

      const bladeMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xd9e2f0,
        emissive: 0xf2bf63,
        emissiveIntensity: 0.72,
        roughness: 0.24,
        metalness: 0.8,
      }));
      const guardMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xd8a454,
        emissive: 0x99691f,
        emissiveIntensity: 0.45,
        roughness: 0.32,
        metalness: 0.72,
      }));
      const bladeMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 11.8, 0.48)), bladeMat);
      bladeMesh.position.y = 4.6;
      bladeMesh.castShadow = true;
      swordGroup.add(bladeMesh);

      const guardMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.85, 0.95)), guardMat);
      guardMesh.position.y = 10.6;
      swordGroup.add(guardMesh);

      const gripMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.8, 2.8, 0.8)), guardMat);
      gripMesh.position.y = 12.2;
      swordGroup.add(gripMesh);

      const glowRingMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xf7cb5e,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const glowRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(8.5, 10.2, 28)), glowRingMat);
      glowRing.rotation.x = -Math.PI * 0.5;
      glowRing.position.y = 0.14;
      root.add(glowRing);

      interactVisuals.push({
        id: item.id,
        type: 'weapon_pickup',
        corpseMat,
        swordGroup,
        bladeMat,
        glowRing,
        glowRingMat,
      });
    } else if (item.type === 'chest') {
      const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4b31, roughness: 0.8, metalness: 0.12 }));
      const ironMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x454c59, roughness: 0.48, metalness: 0.62 }));
      const goldMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xe6b55c,
        emissive: 0x805a19,
        emissiveIntensity: 0.42,
        roughness: 0.34,
        metalness: 0.75,
      }));

      const baseMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(13, 6.4, 9.2)), woodMat);
      baseMesh.position.y = 3.2;
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      root.add(baseMesh);

      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 6.4, -4.6);
      root.add(lidPivot);

      const lidMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(13.4, 3.0, 9.6)), woodMat);
      lidMesh.position.set(0, 1.5, 4.6);
      lidMesh.castShadow = true;
      lidPivot.add(lidMesh);

      const strapL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 3.2, 9.8)), ironMat);
      strapL.position.set(-4.2, 1.5, 4.6);
      lidPivot.add(strapL);

      const strapR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 3.2, 9.8)), ironMat);
      strapR.position.set(4.2, 1.5, 4.6);
      lidPivot.add(strapR);

      const lockMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 2.2, 0.8)), goldMat);
      lockMesh.position.set(0, 6.2, 4.75);
      root.add(lockMesh);

      const chestRingMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xe8b95c,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const chestRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(8.2, 9.4, 24)), chestRingMat);
      chestRing.rotation.x = -Math.PI * 0.5;
      chestRing.position.y = 0.14;
      root.add(chestRing);

      interactVisuals.push({
        id: item.id,
        type: 'chest',
        lidPivot,
        goldMat,
        chestRing,
      });
    } else if (item.type === 'lever' || item.type === 'shortcut_lever') {
      const baseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b5260, roughness: 0.6, metalness: 0.4 }));
      const rodMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xe6b55c,
        emissive: 0x805a19,
        emissiveIntensity: 0.45,
        roughness: 0.36,
        metalness: 0.72,
      }));

      const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.5, 3.2, 5.5)), baseMat);
      plinth.position.y = 1.6;
      plinth.castShadow = true;
      root.add(plinth);

      const leverPivot = new THREE.Group();
      leverPivot.position.y = 3.2;
      root.add(leverPivot);

      const rod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 10.0, 1.1)), rodMat);
      rod.position.y = 5.0;
      rod.castShadow = true;
      leverPivot.add(rod);

      const leverRingMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xf2bf63,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const leverRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(6.8, 8.0, 24)), leverRingMat);
      leverRing.rotation.x = -Math.PI * 0.5;
      leverRing.position.y = 0.14;
      root.add(leverRing);

      interactVisuals.push({
        id: item.id,
        type: item.type,
        leverPivot,
        rodMat,
        leverRing,
      });
    }
  }

  let animTime = 0;
  let lastOccludedCount = 0;

  function sync(cameraPos, charPos, currentInteractables = [], rawDt = 0.016, currentColliders = null) {
    animTime += rawDt;

    // 1) Kamera ile karakter arasına giren "engel" yapıları yumuşakça %65 saydam yap
    const occCfg = config.camera.occlusion;
    const targetOpacity = occCfg?.targetOpacity ?? 0.35;
    const smooth = occCfg?.fadeSmoothness ?? 12;
    const padXZ = occCfg?.padXZ ?? 3.5;
    const charY = (charPos.y || 0) + (occCfg?.charTargetHeight ?? 11);
    const alpha = rawDt > 0 ? (1 - Math.exp(-smooth * rawDt)) : 1;

    let occCount = 0;
    for (let i = 0; i < occluders.length; i++) {
      const occ = occluders[i];
      const hit = segmentIntersectsAabb(
        cameraPos.x,
        cameraPos.y,
        cameraPos.z,
        charPos.x,
        charY,
        charPos.z,
        occ.aabb,
        padXZ
      );
      if (hit) occCount += 1;

      const desired = hit ? targetOpacity : 1;
      occ.opacity += (desired - occ.opacity) * alpha;
      if (Math.abs(occ.opacity - desired) < 0.005) occ.opacity = desired;

      if (occ.opacity < 0.995) {
        if (!occ.mat.transparent) {
          occ.mat.transparent = true;
          occ.mat.depthWrite = false;
          occ.mat.needsUpdate = true;
        }
        occ.mat.opacity = occ.opacity;
      } else {
        occ.opacity = 1;
        if (occ.mat.transparent) {
          occ.mat.transparent = false;
          occ.mat.depthWrite = true;
          occ.mat.needsUpdate = true;
        }
        occ.mat.opacity = 1;
      }
    }
    lastOccludedCount = occCount;

    // 2) Kısayol sürgülü kapı animasyonu
    if (shortcutDoorGroup && currentColliders) {
      if (!cachedShortcutDoorBox) {
        for (let i = 0; i < currentColliders.length; i++) {
          if (currentColliders[i].id === 'shortcut-gate-door') {
            cachedShortcutDoorBox = currentColliders[i];
            break;
          }
        }
      }
      if (cachedShortcutDoorBox) {
        const doorTarget = cachedShortcutDoorBox.enabled === false ? 1 : 0;
        const doorAlpha = rawDt > 0 ? clamp(rawDt * 2.6, 0, 1) : 1;
        if (shortcutDoorProgress < doorTarget) {
          shortcutDoorProgress = Math.min(doorTarget, shortcutDoorProgress + doorAlpha);
        } else if (shortcutDoorProgress > doorTarget) {
          shortcutDoorProgress = Math.max(doorTarget, shortcutDoorProgress - doorAlpha);
        }
        shortcutDoorGroup.position.y = shortcutDoorProgress * 64;
      }
    }

    // 3) Etkileşim nesnelerini senkronize et
    for (let i = 0; i < interactVisuals.length; i++) {
      const vis = interactVisuals[i];
      const state = currentInteractables[i];
      if (!state) continue;

      if (vis.type === 'weapon_pickup') {
        const active = !state.consumed;
        vis.swordGroup.visible = active;
        vis.glowRing.visible = active;
        if (active) {
          const pulse = 0.65 + 0.35 * Math.sin(animTime * 3.4);
          vis.corpseMat.emissiveIntensity = 0.28 + pulse * 0.32;
          vis.bladeMat.emissiveIntensity = 0.52 + pulse * 0.45;
          vis.glowRingMat.opacity = 0.34 + pulse * 0.32;
          vis.glowRing.scale.setScalar(0.95 + pulse * 0.08);
        } else {
          vis.corpseMat.emissive.setHex(0x000000);
          vis.corpseMat.emissiveIntensity = 0;
        }
      } else if (vis.type === 'chest') {
        vis.lidPivot.rotation.x = -1.28 * clamp(state.openProgress, 0, 1);
        vis.chestRing.visible = !state.consumed;
        vis.goldMat.emissiveIntensity = state.consumed ? 0 : 0.42;
      } else if (vis.type === 'lever' || vis.type === 'shortcut_lever') {
        vis.leverPivot.rotation.z = state.toggled ? -0.58 : 0.52;
        if (vis.leverRing) vis.leverRing.visible = !state.consumed;
        if (vis.rodMat) vis.rodMat.emissiveIntensity = state.consumed ? 0.08 : 0.48;
      }
    }

    return occCount;
  }

  function getOccludedCount() {
    return lastOccludedCount;
  }

  function dispose() {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  }

  return {
    group,
    sync,
    getOccludedCount,
    dispose,
  };
}

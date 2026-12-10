import * as THREE from '../../vendor/three/three.module.js';

// Sıfır bellek tahsisli havuzlanmış 3B vuruş ve hareket efektleri:
// - Vuruş anı anlık PointLight parlaması
// - 48 havuzlu kıvılcım / toz parçacığı
// - 8 havuzlu genişleyen şok dalgası halkası

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

export function createVfxManager() {
  const group = new THREE.Group();
  group.name = 'CombatVfxRoot';

  // Vuruş anında karakteri, düşmanı ve zemini aydınlatan dinamik ışık
  const impactLight = new THREE.PointLight(0xffcf78, 0, 56, 1.5);
  group.add(impactLight);
  let lightTimer = 0;
  let lightDuration = 0.12;
  let lightPeakIntensity = 4;

  // Havuzlu kıvılcım / toz parçacıkları
  const SPARK_POOL_SIZE = 48;
  const sparkGeo = new THREE.BoxGeometry(0.36, 0.36, 1.85);
  const sparks = [];

  for (let i = 0; i < SPARK_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 4;
    group.add(mesh);
    sparks.push({
      mesh,
      mat,
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 48,
      elapsed: 0,
      duration: 0.3,
      baseScale: 1,
    });
  }

  // Havuzlu şok dalgası halkaları
  const RING_POOL_SIZE = 8;
  const ringGeo = new THREE.RingGeometry(0.62, 1.0, 28);
  const rings = [];

  for (let i = 0; i < RING_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 4;
    group.add(mesh);
    rings.push({
      mesh,
      mat,
      active: false,
      elapsed: 0,
      duration: 0.22,
      startScale: 2,
      endScale: 14,
      baseOpacity: 0.85,
    });
  }

  function acquireSpark() {
    for (let i = 0; i < sparks.length; i++) {
      if (!sparks[i].active) return sparks[i];
    }
    return sparks[0];
  }

  function acquireRing() {
    for (let i = 0; i < rings.length; i++) {
      if (!rings[i].active) return rings[i];
    }
    return rings[0];
  }

  function spawnRing(x, y, z, colorHex, startScale, endScale, duration, rotX = -Math.PI * 0.5) {
    const r = acquireRing();
    r.active = true;
    r.elapsed = 0;
    r.duration = duration;
    r.startScale = startScale;
    r.endScale = endScale;
    r.baseOpacity = 0.85;
    r.mat.color.setHex(colorHex);
    r.mat.opacity = r.baseOpacity;
    r.mesh.position.set(x, y, z);
    r.mesh.rotation.set(rotX, 0, Math.random() * Math.PI);
    r.mesh.scale.setScalar(startScale);
    r.mesh.visible = true;
  }

  function spawnHitSparks({ x, y, z, dirX = 0, dirZ = 1, isHeavy = false, isFinisher = false }) {
    const impactY = Math.max(y * 0.55, 8);
    const count = isHeavy ? 20 : (isFinisher ? 14 : 10);
    const baseSpeed = isHeavy ? 78 : (isFinisher ? 62 : 50);
    const colorHex = isHeavy ? 0xff7b3b : (isFinisher ? 0xffe082 : 0xf6cf78);

    // Anlık vuruş ışığı
    impactLight.position.set(x - dirX * 4, impactY + 2, z - dirZ * 4);
    impactLight.color.setHex(colorHex);
    lightPeakIntensity = isHeavy ? 7.5 : (isFinisher ? 5.2 : 3.8);
    lightDuration = isHeavy ? 0.16 : 0.11;
    lightTimer = lightDuration;
    impactLight.intensity = lightPeakIntensity;

    // Şok dalgası halkası (yatay + dikey eğimli darbe halkası)
    spawnRing(
      x,
      impactY,
      z,
      colorHex,
      isHeavy ? 2.5 : 1.8,
      isHeavy ? 18.5 : (isFinisher ? 14.0 : 11.0),
      isHeavy ? 0.25 : 0.18,
      -Math.PI * 0.35
    );

    const baseAng = Math.atan2(dirX, dirZ);
    for (let i = 0; i < count; i++) {
      const s = acquireSpark();
      const spread = (Math.random() - 0.5) * (isHeavy ? 2.3 : 1.75);
      const a = baseAng + spread;
      const spd = baseSpeed * (0.55 + Math.random() * 0.85);

      s.active = true;
      s.elapsed = 0;
      s.duration = (isHeavy ? 0.34 : 0.24) + Math.random() * 0.14;
      s.gravity = 54;
      s.baseScale = isHeavy ? 1.25 : 0.9;
      s.x = x + (Math.random() - 0.5) * 2.5;
      s.y = impactY + (Math.random() - 0.5) * 3.0;
      s.z = z + (Math.random() - 0.5) * 2.5;
      s.vx = Math.sin(a) * spd;
      s.vy = 14 + Math.random() * (isHeavy ? 34 : 22);
      s.vz = Math.cos(a) * spd;

      s.mat.color.setHex(Math.random() > 0.35 ? colorHex : 0xfff5db);
      s.mat.opacity = 1;
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.visible = true;
    }
  }

  function spawnDefeatBurst({ x, y = 10, z, isEnemy = false }) {
    const colorHex = isEnemy ? 0xebe3d3 : 0xb88644;
    const baseGroundY = Math.max(0, y - 8);
    spawnRing(x, baseGroundY + 1.5, z, colorHex, 2.5, 16, 0.28, -Math.PI * 0.5);

    for (let i = 0; i < 16; i++) {
      const s = acquireSpark();
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 28 + Math.random() * 38;

      s.active = true;
      s.elapsed = 0;
      s.duration = 0.38 + Math.random() * 0.18;
      s.gravity = 62;
      s.baseScale = 1.15;
      s.x = x;
      s.y = y + (Math.random() - 0.3) * 5;
      s.z = z;
      s.vx = Math.sin(a) * spd;
      s.vy = 20 + Math.random() * 26;
      s.vz = Math.cos(a) * spd;

      s.mat.color.setHex(colorHex);
      s.mat.opacity = 0.95;
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.visible = true;
    }
  }

  function spawnRollDust({ x, y = 0, z, dirX = 0, dirZ = -1 }) {
    const backAng = Math.atan2(-dirX, -dirZ);
    for (let i = 0; i < 6; i++) {
      const s = acquireSpark();
      const a = backAng + (Math.random() - 0.5) * 1.15;
      const spd = 16 + Math.random() * 18;

      s.active = true;
      s.elapsed = 0;
      s.duration = 0.24 + Math.random() * 0.1;
      s.gravity = 12;
      s.baseScale = 0.72;
      s.x = x + (Math.random() - 0.5) * 3.2;
      s.y = y + 1.2 + Math.random() * 1.2;
      s.z = z + (Math.random() - 0.5) * 3.2;
      s.vx = Math.sin(a) * spd;
      s.vy = 6 + Math.random() * 10;
      s.vz = Math.cos(a) * spd;

      s.mat.color.setHex(0x95a2b8);
      s.mat.opacity = 0.65;
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.visible = true;
    }
  }

  function spawnEvadeRing({ x, y = 0, z }) {
    spawnRing(x, y + 1.4, z, 0x7fd4ff, 3.5, 16.5, 0.26, -Math.PI * 0.5);
  }

  function spawnShieldBlock({ x, y = 10, z, dirX = 0, dirZ = 1 }) {
    const impactY = Math.max(y * 0.52, 8);
    impactLight.position.set(x - dirX * 4, impactY + 2, z - dirZ * 4);
    impactLight.color.setHex(0x88d8ff);
    lightPeakIntensity = 4.6;
    lightDuration = 0.11;
    lightTimer = lightDuration;
    impactLight.intensity = lightPeakIntensity;

    spawnRing(x - dirX * 2, impactY, z - dirZ * 2, 0x8fd6ff, 1.8, 10.5, 0.16, -Math.PI * 0.22);

    const backAng = Math.atan2(-dirX, -dirZ);
    for (let i = 0; i < 10; i++) {
      const s = acquireSpark();
      const a = backAng + (Math.random() - 0.5) * 1.9;
      const spd = 38 + Math.random() * 44;

      s.active = true;
      s.elapsed = 0;
      s.duration = 0.18 + Math.random() * 0.1;
      s.gravity = 58;
      s.baseScale = 0.85;
      s.x = x - dirX * 2.5 + (Math.random() - 0.5) * 1.8;
      s.y = impactY + (Math.random() - 0.5) * 2.8;
      s.z = z - dirZ * 2.5 + (Math.random() - 0.5) * 1.8;
      s.vx = Math.sin(a) * spd;
      s.vy = 16 + Math.random() * 22;
      s.vz = Math.cos(a) * spd;

      s.mat.color.setHex(Math.random() > 0.4 ? 0x99dcff : 0xf0f8ff);
      s.mat.opacity = 1;
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.visible = true;
    }
  }

  function spawnShieldBreak({ x, y = 10, z, dirX = 0, dirZ = 1 }) {
    const impactY = Math.max(y * 0.52, 8);
    impactLight.position.set(x - dirX * 4, impactY + 3, z - dirZ * 4);
    impactLight.color.setHex(0xffc864);
    lightPeakIntensity = 8.5;
    lightDuration = 0.18;
    lightTimer = lightDuration;
    impactLight.intensity = lightPeakIntensity;

    spawnRing(x, impactY, z, 0xffc45e, 2.8, 22, 0.28, -Math.PI * 0.38);
    spawnRing(x, 1.5, z, 0x9ec0e0, 2.5, 19, 0.24, -Math.PI * 0.5);

    const baseAng = Math.atan2(dirX, dirZ);
    for (let i = 0; i < 22; i++) {
      const s = acquireSpark();
      const a = baseAng + (Math.random() - 0.5) * Math.PI * 1.6;
      const spd = 46 + Math.random() * 62;

      s.active = true;
      s.elapsed = 0;
      s.duration = 0.34 + Math.random() * 0.16;
      s.gravity = 64;
      s.baseScale = 1.35;
      s.x = x + (Math.random() - 0.5) * 2.5;
      s.y = impactY + (Math.random() - 0.5) * 3.5;
      s.z = z + (Math.random() - 0.5) * 2.5;
      s.vx = Math.sin(a) * spd;
      s.vy = 22 + Math.random() * 34;
      s.vz = Math.cos(a) * spd;

      s.mat.color.setHex(i % 2 === 0 ? 0xffcb66 : 0x9db4cc);
      s.mat.opacity = 1;
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.visible = true;
    }
  }

  function update(rawDt, simDt) {
    // Hit-stop sırasında bile kıvılcımların anlık patlaması görünsün
    const vfxDt = Math.max(simDt, rawDt * 0.25);

    if (lightTimer > 0) {
      lightTimer = Math.max(0, lightTimer - rawDt);
      const t = lightTimer / Math.max(lightDuration, 1e-4);
      impactLight.intensity = lightPeakIntensity * t * t;
    } else {
      impactLight.intensity = 0;
    }

    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      if (!s.active) continue;

      s.elapsed += vfxDt;
      if (s.elapsed >= s.duration) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }

      s.vy -= s.gravity * vfxDt;
      s.x += s.vx * vfxDt;
      s.y = Math.max(0.3, s.y + s.vy * vfxDt);
      s.z += s.vz * vfxDt;

      const t = s.elapsed / s.duration;
      const scaleLen = s.baseScale * (1 - t * 0.65);
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      s.mesh.scale.set(scaleLen, scaleLen, scaleLen * (1.2 + Math.hypot(s.vx, s.vz) * 0.018));
      s.mat.opacity = clamp(1 - t * t, 0, 1);
    }

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!r.active) continue;

      r.elapsed += vfxDt;
      if (r.elapsed >= r.duration) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }

      const t = r.elapsed / r.duration;
      const ease = 1 - Math.pow(1 - t, 2.2);
      const sc = r.startScale + (r.endScale - r.startScale) * ease;
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = r.baseOpacity * (1 - t);
    }
  }

  function dispose() {
    sparkGeo.dispose();
    ringGeo.dispose();
    for (const s of sparks) s.mat.dispose();
    for (const r of rings) r.mat.dispose();
  }

  return {
    group,
    spawnHitSparks,
    spawnDefeatBurst,
    spawnRollDust,
    spawnEvadeRing,
    spawnShieldBlock,
    spawnShieldBreak,
    update,
    dispose,
  };
}

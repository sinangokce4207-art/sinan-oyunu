// Aşama 4A — Bölüm 1 İlk Yarı (Savaş Alanı, Yol, Kamp, Yan Yol ve Şehir Kapısı) Seviye Verisi
// Tüm harita ölçüleri, bölge zeminleri, engeller, tekrarlı süs nesneleri, kontrol noktaları,
// etkileşimli nesneler ve düşman yerleşimleri bu dosyadadır.
// Ölçek: 1 birim = 10 cm. (+X = doğu, -Z = kuzey, +Z = güney)

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

// Yolun S-kıvrımı merkez X konumu (z = 800 güney girişten z = -1200 şehir kapısına)
export function roadCenterX(z) {
  const t = clamp((800 - z) / 2000, 0, 1);
  return -Math.sin(t * Math.PI * 2) * 170;
}

// Yolun genişliği: normalde 350 (yarı 175), ortadaki kampta genişler, kapı önünde açılır
export function roadHalfWidth(z) {
  let hw = 175;

  // Orta kamp genişlemesi (z = -200 merkezi etrafında ~680 birim genişlik)
  if (z >= -420 && z <= 20) {
    const campT = clamp((z + 200) / 220, -1, 1);
    const campWeight = 0.5 * (1 + Math.cos(campT * Math.PI));
    hw += 165 * campWeight;
  }

  // Şehir kapısı önü meydanı
  if (z <= -1060) {
    const foreWeight = clamp((-1060 - z) / 140, 0, 1);
    hw = Math.max(hw, 175 + 85 * foreWeight);
  }

  return hw;
}

function makeOccluderBox(groupId, kind, x, z, width, height, depth, color, opts = {}) {
  return Object.freeze({
    id: opts.id || `${groupId}-${Math.round(x)}-${Math.round(z)}`,
    occluderGroupId: groupId,
    tag: 'engel',
    occluder: opts.occluder !== false,
    collidable: opts.collidable !== false,
    kind,
    x,
    yOffset: opts.yOffset || 0,
    z,
    width,
    height,
    depth,
    color,
    rotY: opts.rotY || 0,
  });
}

// Tekrarlı savaş alanı & yol süs nesneleri (InstancedMesh için konum/boyut listesi)
function buildDecorInstances() {
  const corpses = [];
  const spears = [];
  const rubble = [];

  // 1) Kılıç alındıktan sonra yerden çıkacak 3 iskeletin altındaki 3 ceset (açık ve belirgin)
  corpses.push(
    Object.freeze({ x: -55, z: 1185, rotY: 0.38, scaleX: 1.08, scaleZ: 1.0, ambushIndex: 0 }),
    Object.freeze({ x: 135, z: 1175, rotY: -0.72, scaleX: 1.05, scaleZ: 1.04, ambushIndex: 1 }),
    Object.freeze({ x: 25,  z: 1055, rotY: 1.42, scaleX: 1.10, scaleZ: 0.98, ambushIndex: 2 })
  );

  // 2) Savaş alanında 25 ek ceset (toplam 28 ceset) — doğuş (0,1400) etrafına dağınık
  const extraCorpseCoords = [
    [-125, 1490, 0.25], [105, 1465, 2.15], [-195, 1345, -1.10], [185, 1445, 0.85],
    [-95, 1295, 1.72],  [165, 1265, -0.44], [-315, 1390, 0.60], [345, 1495, -2.05],
    [-390, 1235, 1.28], [395, 1225, 2.55], [-185, 1625, -0.82], [95, 1690, 0.14],
    [-465, 1475, 2.40], [495, 1385, -1.55], [-595, 1425, 0.92], [625, 1465, -0.35],
    [-255, 1795, 1.88], [290, 1810, -2.42], [-635, 1095, 0.45], [585, 965, 1.65],
    [-215, 935, -0.95], [225, 950, 2.08],  [-65, 1845, 0.50],  [75, 1900, -1.35],
    [-345, 1630, 1.15],
  ];
  for (let i = 0; i < extraCorpseCoords.length; i++) {
    const [x, z, rotY] = extraCorpseCoords[i];
    corpses.push(Object.freeze({
      x,
      z,
      rotY,
      scaleX: 0.92 + (i % 4) * 0.08,
      scaleZ: 0.94 + (i % 3) * 0.06,
      ambushIndex: -1,
    }));
  }

  // 3) Kırık mızraklar (ince uzun kutular: yere saplı eğik ve yatık kırık parçalar)
  for (let i = 0; i < 34; i++) {
    const base = extraCorpseCoords[i % extraCorpseCoords.length];
    const angle = (i * 2.39996) % (Math.PI * 2);
    const offset = 16 + (i % 5) * 9;
    const planted = i % 3 !== 0;
    spears.push(Object.freeze({
      x: base[0] + Math.cos(angle) * offset,
      z: base[1] + Math.sin(angle) * offset,
      y: planted ? 4.8 : 0.65,
      rotX: planted ? (0.42 + (i % 4) * 0.14) : (Math.PI * 0.5 - 0.03),
      rotY: (i * 1.17) % (Math.PI * 2),
      rotZ: planted ? ((i % 2 === 0 ? 1 : -1) * 0.18) : 0,
      length: planted ? 19 + (i % 4) * 3 : 14 + (i % 3) * 3,
    }));
  }

  // 4) Tekrarlı küçük yer taşları ve moloz parçaları (Savaş alanı + Yol + Yan yol)
  for (let i = 0; i < 24; i++) {
    const ang = i * 1.71;
    const rad = 110 + (i % 7) * 85;
    rubble.push(Object.freeze({
      x: Math.cos(ang) * rad,
      z: 1400 + Math.sin(ang) * (rad * 0.72),
      sx: 5 + (i % 4) * 2.2,
      sy: 2.0 + (i % 3) * 1.1,
      sz: 4.5 + (i % 5) * 1.7,
      rotY: ang,
    }));
  }
  for (let i = 0; i < 14; i++) {
    const rz = 700 - i * 135;
    const side = i % 2 === 0 ? -1 : 1;
    const cx = roadCenterX(rz);
    const hw = roadHalfWidth(rz);
    rubble.push(Object.freeze({
      x: cx + side * (hw - 26 - (i % 3) * 10),
      z: rz,
      sx: 5.5 + (i % 3) * 2.0,
      sy: 2.4 + (i % 2) * 1.2,
      sz: 5.0 + (i % 4) * 1.5,
      rotY: i * 0.85,
    }));
  }

  return Object.freeze({
    corpses: Object.freeze(corpses),
    spears: Object.freeze(spears),
    rubble: Object.freeze(rubble),
  });
}

function buildStructures() {
  const boxes = [];

  // === 1. SAVAŞ ALANI DIŞ DUVARLARI (1600x1200, kuzeyde 350 birim kapı boşluğu) ===
  boxes.push(
    makeOccluderBox('bf-wall-s',  'wall', 0,    2022, 1688, 36, 44, 0x4b4f58),
    makeOccluderBox('bf-wall-w',  'wall', -822, 1400, 44,   36, 1244, 0x4b4f58),
    makeOccluderBox('bf-wall-e',  'wall', 822,  1400, 44,   36, 1244, 0x4b4f58),
    // Kuzey geçit: x in [-175, +175] açık (genişlik = 350)
    makeOccluderBox('bf-wall-nw', 'wall', -498, 778, 646,  36, 44, 0x4b4f58),
    makeOccluderBox('bf-wall-ne', 'wall', 498,  778, 646,  36, 44, 0x4b4f58),
    // Geçit sütunları
    makeOccluderBox('bf-gate-l',  'wall', -195, 795, 36,   52, 42, 0x5c606b),
    makeOccluderBox('bf-gate-r',  'wall', 195,  795, 36,   52, 42, 0x5c606b)
  );

  // === 2. SAVAŞ ALANI 4 DEVRİK ARABA / YIKIK KUTU YIĞINI ===
  const carts = [
    { id: 'bf-cart-1', x: -240, z: 1520, w: 68, d: 42 },
    { id: 'bf-cart-2', x: 270,  z: 1340, w: 66, d: 44 },
    { id: 'bf-cart-3', x: -290, z: 1070, w: 72, d: 40 },
    { id: 'bf-cart-4', x: 225,  z: 1665, w: 64, d: 42 },
  ];
  for (const c of carts) {
    // Ana çarpışma gövdesi + üstünde yıkık kutu detayı (tek occluderGroupId)
    boxes.push(
      makeOccluderBox(c.id, 'cart', c.x, c.z, c.w, 16, c.d, 0x5c4b3b),
      makeOccluderBox(c.id, 'cart', c.x - c.w * 0.2, c.z - c.d * 0.14, 24, 14, 22, 0x6b5744, {
        yOffset: 15,
        collidable: false,
      }),
      makeOccluderBox(c.id, 'cart', c.x + c.w * 0.22, c.z + c.d * 0.16, 18, 12, 18, 0x4d3f32, {
        yOffset: 15,
        collidable: false,
      })
    );
  }

  // === 3. SAVAŞ ALANI TAŞ YIĞINLARI ===
  const bfRocks = [
    [-540, 1620, 56, 36, 48], [-590, 1210, 62, 40, 52],
    [560, 1580, 58, 38, 48],  [530, 1080, 54, 34, 46],
    [-430, 1810, 66, 32, 54], [410, 1820, 64, 34, 52],
    [-480, 960, 52, 30, 44],  [450, 950, 50, 32, 42],
    [-135, 1740, 42, 26, 38], [175, 1020, 44, 28, 36],
  ];
  bfRocks.forEach(([x, z, w, h, d], idx) => {
    const gid = `bf-rock-${idx + 1}`;
    boxes.push(
      makeOccluderBox(gid, 'rock', x, z, w, h * 0.65, d, 0x555963),
      makeOccluderBox(gid, 'rock', x + 4, z - 2, w * 0.62, h * 0.48, d * 0.62, 0x626671, {
        yOffset: h * 0.56,
        collidable: false,
      })
    );
  });

  // === 4. ANA YOL (2000 birim, S-kıvrımı, kenar kaya/ağaç/alçak duvar) ===
  const sliceCount = 25;
  const sliceDepth = 80;
  for (let i = 0; i < sliceCount; i++) {
    const zc = 800 - (i + 0.5) * sliceDepth;
    const cx = roadCenterX(zc);
    const hw = roadHalfWidth(zc);
    const skipWestForSidePath = zc > 25 && zc < 235;

    const sides = skipWestForSidePath ? [1] : [-1, 1];
    for (const side of sides) {
      const bx = cx + side * (hw + 80);
      const variant = (i + (side > 0 ? 1 : 0)) % 3;
      const gid = `road-b-${i}-${side > 0 ? 'e' : 'w'}`;

      if (variant === 0) {
        // Alçak duvar
        boxes.push(makeOccluderBox(gid, 'low_wall', bx, zc, 160, 22, 92, 0x525761));
      } else if (variant === 1) {
        // Kaya kütlesi
        boxes.push(
          makeOccluderBox(gid, 'rock', bx, zc, 162, 34, 92, 0x494d57),
          makeOccluderBox(gid, 'rock', bx - side * 26, zc + 6, 48, 18, 48, 0x575b66, {
            yOffset: 30,
            collidable: false,
          })
        );
      } else {
        // Alçak set + ağaç gövdesi kutusu
        boxes.push(
          makeOccluderBox(gid, 'tree_trunk', bx, zc, 160, 18, 92, 0x454952),
          makeOccluderBox(gid, 'tree_trunk', bx - side * 32, zc, 22, 68, 22, 0x4b3d32, {
            yOffset: 16,
            collidable: false,
          })
        );
      }
    }
  }

  // === 5. KAMP YERİ YIKIK ÇADIR KUTULARI (z = -200 civarı genişleyen orta bölüm) ===
  const tents = [
    { id: 'camp-tent-1', x: -245, z: -275, w: 62, d: 46 },
    { id: 'camp-tent-2', x: 240,  z: -245, w: 60, d: 48 },
    { id: 'camp-tent-3', x: -235, z: -105, w: 58, d: 44 },
    { id: 'camp-tent-4', x: 245,  z: -115, w: 64, d: 46 },
  ];
  for (const t of tents) {
    boxes.push(
      makeOccluderBox(t.id, 'tent', t.x, t.z, t.w, 20, t.d, 0x62574a),
      makeOccluderBox(t.id, 'tent', t.x, t.z, t.w * 0.72, 13, t.d * 0.72, 0x716455, {
        yOffset: 19,
        collidable: false,
      })
    );
  }

  // === 6. BATI YAN YOLU (500 birim), AÇIKLIK VE YIKIK KULÜBE ===
  // Ana yolun batısına (z ~ 130) sızdırmaz bağlanan yan duvarlar
  boxes.push(
    makeOccluderBox('side-wall-n',    'rock', -558, 14,  566, 34, 48, 0x4b4f58),
    makeOccluderBox('side-wall-s',    'rock', -585, 246, 510, 34, 48, 0x4b4f58),
    makeOccluderBox('side-corner-nw', 'tree_trunk', -285, -14, 72, 28, 56, 0x484b53),
    makeOccluderBox('side-corner-nw', 'tree_trunk', -290, -14, 20, 66, 20, 0x4b3d32, {
      yOffset: 24,
      collidable: false,
    }),
    // Açıklık (x in [-1140, -820], z in [-30, 290]) çevre duvarları
    makeOccluderBox('clear-wall-n',  'wall', -980, -52, 364, 34, 44, 0x4b4f58),
    makeOccluderBox('clear-wall-s',  'wall', -980, 312, 364, 34, 44, 0x4b4f58),
    makeOccluderBox('clear-wall-w',  'wall', -1162, 130, 44, 34, 364, 0x4b4f58),
    makeOccluderBox('clear-wall-en', 'rock', -810, -2,   48, 32, 84, 0x4a4d56),
    makeOccluderBox('clear-wall-es', 'rock', -810, 262,  48, 32, 84, 0x4a4d56),
    // Yıkık Kulübe (açıklık batı tarafında, doğuya açık kapılı)
    makeOccluderBox('side-hut', 'hut', -1104, 130, 18,  34, 118, 0x574c42),
    makeOccluderBox('side-hut', 'hut', -1045, 79,  102, 28, 18,  0x574c42),
    makeOccluderBox('side-hut', 'hut', -1045, 181, 102, 28, 18,  0x574c42),
    makeOccluderBox('side-hut', 'hut', -1068, 130, 74,  7,  108, 0x483d33, {
      yOffset: 29,
      collidable: false,
    }),
    // Sandığın küçük çarpışma kutusu (sandık (-1020, 130) konumu etkileşimde kullanılır)
    makeOccluderBox('side-chest-box', 'chest', -1020, 130, 14, 10, 10, 0x6b5038, {
      occluder: false,
    })
  );

  // === 7. ŞEHİR KAPISI ÇERÇEVESİ VE ARKASI KAPALI DUVAR (z = -1220) ===
  boxes.push(
    makeOccluderBox('gate-tower-l', 'gate', -160, -1220, 84, 148, 78, 0x505560),
    makeOccluderBox('gate-tower-r', 'gate', 160,  -1220, 84, 148, 78, 0x505560),
    makeOccluderBox('gate-wing-l',  'wall', -235, -1212, 82, 56, 56, 0x4a4e58),
    makeOccluderBox('gate-wing-r',  'wall', 235,  -1212, 82, 56, 56, 0x4a4e58),
    // Kapı üst kemer kirişi (zeminde engel oluşturmaz, sadece yukarıda kapı çerçevesini tamamlar)
    makeOccluderBox('gate-lintel',  'gate', 0,    -1220, 404, 38, 62, 0x565c68, {
      yOffset: 102,
      collidable: false,
    }),
    // Şimdilik arkası kapalı duvar + yan kapatmalar
    makeOccluderBox('gate-seal-back', 'wall', 0,    -1305, 420, 118, 46, 0x3b3f48),
    makeOccluderBox('gate-seal-l',    'wall', -188, -1262, 44,  118, 86, 0x3f434d),
    makeOccluderBox('gate-seal-r',    'wall', 188,  -1262, 44,  118, 86, 0x3f434d)
  );

  return Object.freeze(boxes);
}

export const LEVEL_1_PART_A = Object.freeze({
  id: 'level-1-part-a',
  name: 'Bölüm 1 — Savaş Alanı ve Yol',
  playableBounds: Object.freeze({
    minX: -1500,
    maxX: 1500,
    minZ: -3000,
    maxZ: 3000,
  }),
  playerSpawn: Object.freeze({
    x: 0,
    z: 1400,
    yaw: Math.PI, // Kuzeye (-Z) bakar
  }),
  playerStartsArmed: false,
  dummies: Object.freeze([]),
  zones: Object.freeze({
    battlefield: Object.freeze({
      id: 'battlefield',
      label: 'Savaş Alanı',
      x: 0,
      z: 1400,
      width: 1600,
      depth: 1200,
      floorColor: 0x342d26, // Sıcak toprak-kahve tonu
    }),
    road: Object.freeze({
      id: 'road',
      label: 'Ana Yol',
      zStart: 800,
      zEnd: -1200,
      baseWidth: 350,
      floorColor: 0x3a3e46, // Soğuk taş grisi
    }),
    camp: Object.freeze({
      id: 'camp',
      label: 'Kamp Yeri',
      x: 0,
      z: -200,
      width: 650,
      depth: 380,
      floorColor: 0x42382e, // Kamp toprağı
    }),
    sidePath: Object.freeze({
      id: 'side-path',
      label: 'Yan Yol',
      xStart: -150,
      xEnd: -820,
      z: 130,
      depth: 188,
      clearing: Object.freeze({ x: -980, z: 130, width: 324, depth: 320 }),
      floorColor: 0x2e2c29, // Koyu toprak tonu
    }),
    gateForecourt: Object.freeze({
      id: 'gate-forecourt',
      label: 'Şehir Kapısı',
      x: 0,
      z: -1210,
      width: 520,
      depth: 180,
      floorColor: 0x454a54, // Açık taş döşeme
    }),
  }),
  colliders: buildStructures(),
  decorInstances: buildDecorInstances(),
  interactables: Object.freeze([
    Object.freeze({
      id: 'first-sword',
      type: 'weapon_pickup',
      x: 40,
      z: 1154,                 // Başlangıçtan (0,1400) ~249 birim uzaklıkta parlayan ceset
      radius: 26,
      promptY: 11,
      label: 'Kılıcı Al',
      message: 'Kılıç alındı',
      triggerGroup: 'battlefield_ambush',
    }),
    Object.freeze({
      id: 'side-chest',
      type: 'chest',
      x: -1020,
      z: 130,                  // Yan yolun sonundaki yıkık kulübe önündeki sandık
      radius: 28,
      promptY: 12,
      label: 'Sandığı Aç',
      message: 'Sandık boş (test)',
    }),
  ]),
  checkpoints: Object.freeze([
    Object.freeze({
      id: 'cp-battlefield-start',
      x: -42,
      z: 1418,
      spawnX: 0,
      spawnZ: 1400,
      label: 'Savaş Alanı',
      initialActive: true,
    }),
    Object.freeze({
      id: 'cp-road-camp',
      x: 0,
      z: -200,
      spawnX: 0,
      spawnZ: -200,
      label: 'Yol Kampı',
      initialActive: false,
    }),
    Object.freeze({
      id: 'cp-city-gate',
      x: 0,
      z: -1080,
      spawnX: 0,
      spawnZ: -1080,
      label: 'Şehir Kapısı',
      initialActive: false,
    }),
  ]),
  enemies: Object.freeze([
    // Kılıç alınınca yakındaki 3 cesetten yerden doğan iskeletler (1 sn doğma animasyonu)
    Object.freeze({
      id: 'ambush-skel-1',
      type: 'skeleton',
      x: -55,
      z: 1185,
      startDormant: true,
      triggerGroup: 'battlefield_ambush',
    }),
    Object.freeze({
      id: 'ambush-skel-2',
      type: 'skeleton',
      x: 135,
      z: 1175,
      startDormant: true,
      triggerGroup: 'battlefield_ambush',
    }),
    Object.freeze({
      id: 'ambush-skel-3',
      type: 'skeleton',
      x: 25,
      z: 1055,
      startDormant: true,
      triggerGroup: 'battlefield_ambush',
    }),
    // Yoldaki 1. grup: 2 iskelet
    Object.freeze({ id: 'road-skel-1',   type: 'skeleton', x: -168, z: 490 }),
    Object.freeze({ id: 'road-skel-2',   type: 'skeleton', x: -112, z: 460 }),
    // Yoldaki 2. grup: 1 zombi + 1 iskelet
    Object.freeze({ id: 'road-zombie-1', type: 'zombie',   x: 150,  z: -670 }),
    Object.freeze({ id: 'road-skel-3',   type: 'skeleton', x: 202,  z: -625 }),
    // Yan yolda sandığı koruyan 1 zombi
    Object.freeze({ id: 'side-zombie-1', type: 'zombie',   x: -915, z: 135 }),
  ]),
});

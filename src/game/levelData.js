// Aşama 4A + 4B — Bölüm 1 Tamamı (Savaş Alanı, Yol, Şehir, Pazar Meydanı, Kısayol, Kale ve Boss Arenası) Seviye Verisi
// Tüm harita ölçüleri, bölge zeminleri, engeller, tekrarlı süs nesneleri, kontrol noktaları,
// etkileşimli nesneler, devriye noktaları, boss arenası ve düşman yerleşimleri bu dosyadadır.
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

// Aşama 4B: 8 basamaklı kale rampası (z = -3260 -> -3580) ve kale/boss platosu (y = 24) yükseklik hesabı
export function getGroundHeightAt(x, z, level = null) {
  const elev = level?.elevation;
  if (!elev) return 0;

  if (z >= elev.rampStartZ) return 0;
  if (z <= elev.rampEndZ) return elev.castleY;

  if (Math.abs(x) <= elev.rampHalfWidth) {
    const t = (elev.rampStartZ - z) / Math.max(elev.rampStartZ - elev.rampEndZ, 1);
    return clamp(t, 0, 1) * elev.castleY;
  }
  return 0;
}

function makeOccluderBox(groupId, kind, x, z, width, height, depth, color, opts = {}) {
  return Object.freeze({
    id: opts.id || `${groupId}-${Math.round(x)}-${Math.round(z)}`,
    occluderGroupId: groupId,
    tag: opts.tag ?? 'engel',
    occluder: opts.occluder !== false,
    collidable: opts.collidable !== false,
    enabled: opts.enabled !== false,
    dynamicDoor: Boolean(opts.dynamicDoor),
    renderViaInstance: Boolean(opts.renderViaInstance),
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

function addHouseBlock(boxes, id, x1, x2, z1, z2, height, color, doorSide = 'east') {
  const cx = (x1 + x2) * 0.5;
  const cz = (z1 + z2) * 0.5;
  const w = Math.abs(x2 - x1);
  const d = Math.abs(z2 - z1);

  boxes.push(
    makeOccluderBox(id, 'house', cx, cz, w, height, d, color),
    makeOccluderBox(id, 'house', cx, cz, w + 4, 4.5, d + 4, 0x3b3838, {
      yOffset: height,
      collidable: false,
    })
  );

  // Kapalı ahşap ev kapısı (sokak yüzüne bakan kabartma kutu)
  const doorH = Math.min(24, height * 0.55);
  if (doorSide === 'east' || doorSide === 'west') {
    const sign = doorSide === 'east' ? 1 : -1;
    boxes.push(
      makeOccluderBox(id, 'house', cx + sign * (w * 0.5 + 0.8), cz, 2.2, doorH, 16, 0x3d2c20, {
        collidable: false,
      })
    );
  } else {
    const sign = doorSide === 'south' ? 1 : -1;
    boxes.push(
      makeOccluderBox(id, 'house', cx, cz + sign * (d * 0.5 + 0.8), 16, doorH, 2.2, 0x3d2c20, {
        collidable: false,
      })
    );
  }
}

// Tekrarlı savaş alanı, yol ve pazar meydanı süs/nesne verileri (InstancedMesh için)
function buildDecorInstances() {
  const corpses = [];
  const spears = [];
  const rubble = [];

  // 1) Kılıç alındıktan sonra yerden çıkacak 3 iskeletin altındaki 3 ceset
  corpses.push(
    Object.freeze({ x: -55, z: 1185, rotY: 0.38, scaleX: 1.08, scaleZ: 1.0, ambushIndex: 0 }),
    Object.freeze({ x: 135, z: 1175, rotY: -0.72, scaleX: 1.05, scaleZ: 1.04, ambushIndex: 1 }),
    Object.freeze({ x: 25,  z: 1055, rotY: 1.42, scaleX: 1.10, scaleZ: 0.98, ambushIndex: 2 })
  );

  // 2) Savaş alanında 25 ek ceset (toplam 28 ceset)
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

  // 3) Kırık mızraklar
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

  // 4) Tekrarlı küçük yer taşları ve moloz parçaları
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

  // 5) Pazar Meydanı: 9 parmaklıklı köle kafesi (InstancedMesh)
  const cages = Object.freeze([
    Object.freeze({ id: 'cage-1', x: -275, z: -2215, size: 28, height: 28 }),
    Object.freeze({ id: 'cage-2', x: -275, z: -2335, size: 28, height: 28 }),
    Object.freeze({ id: 'cage-3', x: -275, z: -2505, size: 28, height: 28 }),
    Object.freeze({ id: 'cage-4', x: -275, z: -2625, size: 28, height: 28 }),
    Object.freeze({ id: 'cage-5', x:  275, z: -2215, size: 28, height: 28 }),
    Object.freeze({ id: 'cage-6', x:  275, z: -2335, size: 28, height: 28 }),
    Object.freeze({ id: 'cage-7', x:  275, z: -2505, size: 28, height: 28 }),
    Object.freeze({ id: 'cage-8', x:  275, z: -2625, size: 28, height: 28 }),
    Object.freeze({ id: 'cage-9', x: -190, z: -2695, size: 28, height: 28 }),
  ]);

  // 6) Pazar Meydanı: 7 ahşap pazar tezgâhı (InstancedMesh)
  const stalls = Object.freeze([
    Object.freeze({ id: 'stall-1', x: -250, z: -2120, w: 46, d: 24, height: 24, canopyColor: 0x7c4f3d }),
    Object.freeze({ id: 'stall-2', x: -175, z: -2120, w: 46, d: 24, height: 24, canopyColor: 0x5c6648 }),
    Object.freeze({ id: 'stall-3', x:  175, z: -2120, w: 46, d: 24, height: 24, canopyColor: 0x7a5c3a }),
    Object.freeze({ id: 'stall-4', x:  250, z: -2120, w: 46, d: 24, height: 24, canopyColor: 0x4f5f70 }),
    Object.freeze({ id: 'stall-5', x:  175, z: -2710, w: 46, d: 24, height: 24, canopyColor: 0x7c4f3d }),
    Object.freeze({ id: 'stall-6', x:  250, z: -2710, w: 46, d: 24, height: 24, canopyColor: 0x6b5a44 }),
    Object.freeze({ id: 'stall-7', x: -275, z: -2710, w: 46, d: 24, height: 24, canopyColor: 0x546250 }),
  ]);

  // 7) 8 basamaklı kale rampası (z = -3260 -> -3580, her basamak 40 birim derinlik × 3 birim yükseklik)
  const rampSteps = [];
  const stepCount = 8;
  const stepDepth = 40;
  const stepRise = 3;
  for (let k = 0; k < stepCount; k++) {
    rampSteps.push(Object.freeze({
      index: k,
      x: 0,
      z: -3260 - (k + 0.5) * stepDepth,
      width: 240,
      height: (k + 1) * stepRise,
      depth: stepDepth + 0.5,
      color: k % 2 === 0 ? 0x4e535e : 0x484d58,
    }));
  }

  return Object.freeze({
    corpses: Object.freeze(corpses),
    spears: Object.freeze(spears),
    rubble: Object.freeze(rubble),
    cages,
    stalls,
    rampSteps: Object.freeze(rampSteps),
  });
}

function buildStructures(decor) {
  const boxes = [];

  // === 1. SAVAŞ ALANI DIŞ DUVARLARI (1600x1200, kuzeyde 350 birim kapı boşluğu) ===
  boxes.push(
    makeOccluderBox('bf-wall-s',  'wall', 0,    2022, 1688, 36, 44, 0x4b4f58),
    makeOccluderBox('bf-wall-w',  'wall', -822, 1400, 44,   36, 1244, 0x4b4f58),
    makeOccluderBox('bf-wall-e',  'wall', 822,  1400, 44,   36, 1244, 0x4b4f58),
    makeOccluderBox('bf-wall-nw', 'wall', -498, 778, 646,  36, 44, 0x4b4f58),
    makeOccluderBox('bf-wall-ne', 'wall', 498,  778, 646,  36, 44, 0x4b4f58),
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
    // Aşama 4B: Şehir dış kısayol patikasına bağlanmak için batı kısayol aralığını (i = 23, 24) açık bırak
    const skipWestForShortcutPath = i >= 23;

    const sides = (skipWestForSidePath || skipWestForShortcutPath) ? [1] : [-1, 1];
    for (const side of sides) {
      const bx = cx + side * (hw + 80);
      const variant = (i + (side > 0 ? 1 : 0)) % 3;
      const gid = `road-b-${i}-${side > 0 ? 'e' : 'w'}`;

      if (variant === 0) {
        boxes.push(makeOccluderBox(gid, 'low_wall', bx, zc, 160, 22, 92, 0x525761));
      } else if (variant === 1) {
        boxes.push(
          makeOccluderBox(gid, 'rock', bx, zc, 162, 34, 92, 0x494d57),
          makeOccluderBox(gid, 'rock', bx - side * 26, zc + 6, 48, 18, 48, 0x575b66, {
            yOffset: 30,
            collidable: false,
          })
        );
      } else {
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

  // === 5. KAMP YERİ YIKIK ÇADIR KUTULARI ===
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
  boxes.push(
    makeOccluderBox('side-wall-n',    'rock', -558, 14,  566, 34, 48, 0x4b4f58),
    makeOccluderBox('side-wall-s',    'rock', -585, 246, 510, 34, 48, 0x4b4f58),
    makeOccluderBox('side-corner-nw', 'tree_trunk', -285, -14, 72, 28, 56, 0x484b53),
    makeOccluderBox('side-corner-nw', 'tree_trunk', -290, -14, 20, 66, 20, 0x4b3d32, {
      yOffset: 24,
      collidable: false,
    }),
    makeOccluderBox('clear-wall-n',  'wall', -980, -52, 364, 34, 44, 0x4b4f58),
    makeOccluderBox('clear-wall-s',  'wall', -980, 312, 364, 34, 44, 0x4b4f58),
    makeOccluderBox('clear-wall-w',  'wall', -1162, 130, 44, 34, 364, 0x4b4f58),
    makeOccluderBox('clear-wall-en', 'rock', -810, -2,   48, 32, 84, 0x4a4d56),
    makeOccluderBox('clear-wall-es', 'rock', -810, 262,  48, 32, 84, 0x4a4d56),
    makeOccluderBox('side-hut', 'hut', -1104, 130, 18,  34, 118, 0x574c42),
    makeOccluderBox('side-hut', 'hut', -1045, 79,  102, 28, 18,  0x574c42),
    makeOccluderBox('side-hut', 'hut', -1045, 181, 102, 28, 18,  0x574c42),
    makeOccluderBox('side-hut', 'hut', -1068, 130, 74,  7,  108, 0x483d33, {
      yOffset: 29,
      collidable: false,
    }),
    makeOccluderBox('side-chest-box', 'chest', -1020, 130, 14, 10, 10, 0x6b5038, {
      occluder: false,
    })
  );

  // === 7. ŞEHİR ANA KAPISI (AÇIK) VE DIŞ KISAYOL PATİKASI (z = -1220) ===
  boxes.push(
    makeOccluderBox('gate-tower-l', 'gate', -160, -1220, 84, 148, 78, 0x505560),
    makeOccluderBox('gate-tower-r', 'gate', 160,  -1220, 84, 148, 78, 0x505560),
    makeOccluderBox('gate-lintel',  'gate', 0,    -1220, 404, 38, 62, 0x565c68, {
      yOffset: 102,
      collidable: false,
    }),
    // Dış kısayol patikası güney ve batı sınır duvarları (ana yola sızdırmaz bağlı)
    makeOccluderBox('shortcut-path-s', 'rock', -300, -1028, 390, 34, 48, 0x4b4f58),
    makeOccluderBox('shortcut-path-w', 'rock', -484, -1120, 56, 36, 210, 0x4b4f58)
  );

  // === 8. AŞAMA 4B: 2400x2400 ŞEHİR SUR DUVARLARI VE KISAYOL KAPISI ===
  boxes.push(
    // Güney sur: kısayol kapısı boşluğu x in [-460, -380] (~420 birim ana kapı batısında)
    makeOccluderBox('city-wall-s-w1', 'wall', -856, -1220, 792,  88, 56, 0x474c56),
    makeOccluderBox('city-wall-s-w2', 'wall', -289, -1220, 182,  88, 56, 0x474c56),
    makeOccluderBox('city-wall-s-e',  'wall',  725, -1220, 1054, 88, 56, 0x474c56),
    // Kısayol kapı söveleri + üst kiriş + başlangıçta kapalı dinamik kapı
    makeOccluderBox('shortcut-gate-pl',     'gate', -468, -1220, 24,  98, 64, 0x585d68),
    makeOccluderBox('shortcut-gate-pr',     'gate', -372, -1220, 24,  98, 64, 0x585d68),
    makeOccluderBox('shortcut-gate-lintel', 'gate', -420, -1220, 120, 24, 56, 0x5c616e, {
      yOffset: 66,
      collidable: false,
    }),
    makeOccluderBox('shortcut-gate-door', 'shortcut_door', -420, -1220, 88, 66, 24, 0x634832, {
      id: 'shortcut-gate-door',
      occluder: false,
      enabled: true,
      dynamicDoor: true,
    }),
    // Batı ve Doğu sur duvarları
    makeOccluderBox('city-wall-w', 'wall', -1224, -2420, 56, 88, 2456, 0x474c56),
    makeOccluderBox('city-wall-e', 'wall',  1224, -2420, 56, 88, 2456, 0x474c56)
  );

  // === 9. ŞEHİR EV BLOKLARI (iki yanda, aralarında 150 birimlik dar sokaklar) ===
  // Sıra 1 (z = -1680 .. -1244): Güney kısayol sokağı ([-500,-350]) ana caddeden (-150..+150) sızdırmaz ayrılır
  addHouseBlock(boxes, 'house-r1-w1', -350, -150, -1680, -1244, 44, 0x4d4a46, 'east');
  addHouseBlock(boxes, 'house-r1-e1',  150,  350, -1680, -1244, 46, 0x4a494d, 'west');
  addHouseBlock(boxes, 'house-r1-w2', -800, -500, -1680, -1244, 48, 0x494b50, 'east');
  addHouseBlock(boxes, 'house-r1-e2',  500,  800, -1680, -1244, 45, 0x504a45, 'west');
  addHouseBlock(boxes, 'house-r1-w3', -1196, -950, -1680, -1244, 42, 0x46484e, 'east');
  addHouseBlock(boxes, 'house-r1-e3',   950, 1196, -1680, -1244, 44, 0x4b4846, 'west');

  // Ara Sokak S1: z in [-1830, -1680] (150 birim)
  // Sıra 2 (z = -2070 .. -1830)
  addHouseBlock(boxes, 'house-r2-w1', -350, -150, -2070, -1830, 46, 0x514d48, 'east');
  addHouseBlock(boxes, 'house-r2-e1',  150,  350, -2070, -1830, 44, 0x4b4c52, 'west');
  addHouseBlock(boxes, 'house-r2-w2', -800, -500, -2070, -1830, 50, 0x484a50, 'north');
  addHouseBlock(boxes, 'house-r2-e2',  500,  800, -2070, -1830, 48, 0x4d4945, 'north');
  addHouseBlock(boxes, 'house-r2-w3', -1196, -950, -2070, -1830, 42, 0x4a4b4f, 'east');
  addHouseBlock(boxes, 'house-r2-e3',   950, 1196, -2070, -1830, 44, 0x484a4f, 'west');

  // Sıra 3a & 3b: Pazar Meydanı (x in [-350, +350], z in [-2770, -2070]) yan ev blokları
  // Aralarında z in [-2495, -2345] (150 birim) Pazar Yan Sokağı bulunur
  addHouseBlock(boxes, 'house-r3a-w2', -800, -500, -2345, -2070, 48, 0x4c4a47, 'east');
  addHouseBlock(boxes, 'house-r3a-e2',  500,  800, -2345, -2070, 50, 0x484b52, 'west');
  addHouseBlock(boxes, 'house-r3a-w3', -1196, -950, -2345, -2070, 44, 0x46484e, 'east');
  addHouseBlock(boxes, 'house-r3a-e3',   950, 1196, -2345, -2070, 44, 0x4b4846, 'west');

  addHouseBlock(boxes, 'house-r3b-w2', -800, -500, -2770, -2495, 50, 0x494b51, 'east');
  addHouseBlock(boxes, 'house-r3b-e2',  500,  800, -2770, -2495, 48, 0x4e4a44, 'west');
  addHouseBlock(boxes, 'house-r3b-w3', -1196, -950, -2770, -2495, 44, 0x49494c, 'east');
  addHouseBlock(boxes, 'house-r3b-e3',   950, 1196, -2770, -2495, 44, 0x464a4f, 'west');

  // Sıra 4 (z = -3040 .. -2770)
  addHouseBlock(boxes, 'house-r4-w1', -350, -150, -3040, -2770, 46, 0x4a4c52, 'east');
  addHouseBlock(boxes, 'house-r4-e1',  150,  350, -3040, -2770, 46, 0x504b46, 'west');
  addHouseBlock(boxes, 'house-r4-w2', -800, -500, -3040, -2770, 52, 0x47494f, 'south');
  addHouseBlock(boxes, 'house-r4-e2',  500,  800, -3040, -2770, 50, 0x4b4947, 'south');
  addHouseBlock(boxes, 'house-r4-w3', -1196, -950, -3040, -2770, 42, 0x484a50, 'east');
  addHouseBlock(boxes, 'house-r4-e3',   950, 1196, -3040, -2770, 42, 0x4b4947, 'west');

  // Ara Sokak N1: z in [-3190, -3040] (150 birim, rampa dibine bağlanır)
  // Sıra 5 (z = -3590 .. -3190): Rampanın yan duvarlarına (+-148) sızdırmaz yaslanır
  addHouseBlock(boxes, 'house-r5-w1', -350, -148, -3590, -3190, 48, 0x464a51, 'west');
  addHouseBlock(boxes, 'house-r5-e1',  148,  350, -3590, -3190, 48, 0x4a4948, 'east');
  addHouseBlock(boxes, 'house-r5-w2', -800, -500, -3590, -3190, 52, 0x484a50, 'east');
  addHouseBlock(boxes, 'house-r5-e2',  500,  800, -3590, -3190, 52, 0x4d4944, 'west');
  addHouseBlock(boxes, 'house-r5-w3', -1196, -950, -3590, -3190, 44, 0x45484e, 'east');
  addHouseBlock(boxes, 'house-r5-e3',   950, 1196, -3590, -3190, 44, 0x484746, 'west');

  // === 10. PAZAR MEYDANI PROPLARI (Satış Platformu + 9 Kafes + 7 Tezgâh Çarpışma Kutuları) ===
  boxes.push(
    // Ortadaki satış platformu
    makeOccluderBox('market-platform', 'platform', 0, -2420, 104, 11, 82, 0x635243),
    makeOccluderBox('market-platform', 'platform', 0, -2420, 114, 4,  92, 0x52453a, {
      collidable: false,
    }),
    makeOccluderBox('market-platform', 'platform', -42, -2454, 6, 28, 6, 0x4a3b2e, {
      yOffset: 11,
      collidable: false,
    }),
    makeOccluderBox('market-platform', 'platform', 42, -2454, 6, 28, 6, 0x4a3b2e, {
      yOffset: 11,
      collidable: false,
    }),
    makeOccluderBox('market-platform', 'platform', 0, -2454, 94, 5, 6, 0x574636, {
      yOffset: 37,
      collidable: false,
    })
  );

  for (const c of decor.cages) {
    boxes.push(
      makeOccluderBox(c.id, 'cage', c.x, c.z, c.size, c.height, c.size, 0x434852, {
        occluder: false,
        renderViaInstance: true,
      })
    );
  }
  for (const st of decor.stalls) {
    boxes.push(
      makeOccluderBox(st.id, 'stall', st.x, st.z, st.w, st.height, st.d, 0x6e543d, {
        occluder: false,
        renderViaInstance: true,
      })
    );
  }

  // === 11. KALE RAMPASI KORKULUKLARI VE KALE / BOSS ARENASI (y = 24 platosu) ===
  boxes.push(
    // 8 basamaklı rampanın yan korkulukları (rampayı z=-3590'da kale kapısına bağlar)
    makeOccluderBox('castle-ramp-w', 'wall', -134, -3420, 28, 44, 340, 0x4c515c),
    makeOccluderBox('castle-ramp-e', 'wall',  134, -3420, 28, 44, 340, 0x4c515c),
    // Rampadan kale kapısı eşiğine görsel taş zemin bağlantısı
    makeOccluderBox('castle-ramp-sill', 'floor', 0, -3600, 240, 24, 44, 0x464b56, {
      occluder: false,
      collidable: false,
    }),

    // Şehri kaleye bağlayan güney kale suru (2400 birim) + sis kapısı kemer kuleleri
    makeOccluderBox('castle-wall-s-w', 'wall', -682, -3620, 1140, 116, 56, 0x434853),
    makeOccluderBox('castle-wall-s-e', 'wall',  682, -3620, 1140, 116, 56, 0x434853),
    makeOccluderBox('castle-gate-l',   'gate', -142, -3620, 64,   152, 76, 0x525763),
    makeOccluderBox('castle-gate-r',   'gate',  142, -3620, 64,   152, 76, 0x525763),
    makeOccluderBox('castle-gate-lintel', 'gate', 0, -3620, 348,  34, 64, 0x595f6c, {
      yOffset: 112,
      collidable: false,
    }),

    // Dinamik Sis Kapısı çarpışma duvarı (arena kilitlenince enabled=true olur, görseli bossVisual çizer)
    makeOccluderBox('boss-fog-gate', 'fog_gate', 0, -3620, 224, 92, 24, 0x9ac6e8, {
      id: 'boss-fog-gate',
      yOffset: 24,
      occluder: false,
      enabled: false,
      dynamicDoor: true,
    }),

    // 2400x700 Kale dış surları (y = 24 üstünde)
    makeOccluderBox('castle-wall-n', 'wall', 0,     -4348, 2504, 112, 56,  0x3e424d, { yOffset: 24 }),
    makeOccluderBox('castle-wall-w', 'wall', -1224, -3970, 56,   112, 756, 0x3e424d, { yOffset: 24 }),
    makeOccluderBox('castle-wall-e', 'wall',  1224, -3970, 56,   112, 756, 0x3e424d, { yOffset: 24 }),

    // Kalenin yan kanatlarındaki gri kutu burç yapıları (blockout ölçek için)
    makeOccluderBox('castle-keep-w', 'wall', -760, -3970, 420, 96, 360, 0x424650, { yOffset: 24 }),
    makeOccluderBox('castle-keep-e', 'wall',  760, -3970, 420, 96, 360, 0x424650, { yOffset: 24 }),

    // 600x600 Kapalı Boss Arenası (x in [-300, +300], z in [-4260, -3660])
    makeOccluderBox('arena-wall-w', 'wall', -324, -3960, 48,  100, 696, 0x484d58, { yOffset: 24 }),
    makeOccluderBox('arena-wall-e', 'wall',  324, -3960, 48,  100, 696, 0x484d58, { yOffset: 24 }),
    makeOccluderBox('arena-wall-n', 'wall',  0,   -4284, 696, 100, 48,  0x484d58, { yOffset: 24 }),

    // Boss arenası içi köşe sütunları (savaş alanı hissiyatı için)
    makeOccluderBox('arena-pil-sw', 'wall', -276, -3700, 24, 92, 24, 0x545966, { yOffset: 24 }),
    makeOccluderBox('arena-pil-se', 'wall',  276, -3700, 24, 92, 24, 0x545966, { yOffset: 24 }),
    makeOccluderBox('arena-pil-nw', 'wall', -276, -4220, 24, 92, 24, 0x545966, { yOffset: 24 }),
    makeOccluderBox('arena-pil-ne', 'wall',  276, -4220, 24, 92, 24, 0x545966, { yOffset: 24 })
  );

  return Object.freeze(boxes);
}

const DECOR_INSTANCES = buildDecorInstances();

export const LEVEL_1_PART_A = Object.freeze({
  id: 'level-1-part-b',
  name: 'Bölüm 1 — Savaş Alanı, Yol, Şehir ve Kale',
  playableBounds: Object.freeze({
    minX: -1500,
    maxX: 1500,
    minZ: -4600,
    maxZ: 2200,
  }),
  elevation: Object.freeze({
    rampStartZ: -3260,
    rampEndZ: -3580,
    rampHalfWidth: 155,
    castleY: 24,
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
      floorColor: 0x342d26,
    }),
    road: Object.freeze({
      id: 'road',
      label: 'Ana Yol',
      zStart: 800,
      zEnd: -1200,
      baseWidth: 350,
      floorColor: 0x3a3e46,
    }),
    camp: Object.freeze({
      id: 'camp',
      label: 'Kamp Yeri',
      x: 0,
      z: -200,
      width: 650,
      depth: 380,
      floorColor: 0x42382e,
    }),
    sidePath: Object.freeze({
      id: 'side-path',
      label: 'Yan Yol',
      xStart: -150,
      xEnd: -820,
      z: 130,
      depth: 188,
      clearing: Object.freeze({ x: -980, z: 130, width: 324, depth: 320 }),
      floorColor: 0x2e2c29,
    }),
    shortcutPath: Object.freeze({
      id: 'shortcut-path',
      label: 'Kısayol Patikası',
      x: -300,
      z: -1120,
      width: 340,
      depth: 156,
      floorColor: 0x35373d,
    }),
    gateForecourt: Object.freeze({
      id: 'gate-forecourt',
      label: 'Şehir Kapısı',
      x: 0,
      z: -1210,
      width: 520,
      depth: 180,
      floorColor: 0x454a54,
    }),
    city: Object.freeze({
      id: 'city',
      label: 'Şehir',
      x: 0,
      z: -2420,
      width: 2400,
      depth: 2400,
      floorColor: 0x383a41,
    }),
    mainAvenue: Object.freeze({
      id: 'main-avenue',
      label: 'Ana Cadde',
      x: 0,
      z: -2420,
      width: 300,
      depth: 2380,
      floorColor: 0x464a53,
    }),
    marketSquare: Object.freeze({
      id: 'market-square',
      label: 'Pazar Meydanı',
      x: 0,
      z: -2420,
      width: 700,
      depth: 700,
      floorColor: 0x4f473d,
    }),
    castle: Object.freeze({
      id: 'castle',
      label: 'Kale',
      x: 0,
      z: -3970,
      width: 2400,
      depth: 700,
      y: 24,
      floorColor: 0x343843,
    }),
    bossArena: Object.freeze({
      id: 'boss-arena',
      label: 'Boss Arenası',
      x: 0,
      z: -3960,
      width: 600,
      depth: 600,
      y: 24,
      floorColor: 0x414652,
    }),
  }),
  colliders: buildStructures(DECOR_INSTANCES),
  decorInstances: DECOR_INSTANCES,
  interactables: Object.freeze([
    Object.freeze({
      id: 'first-sword',
      type: 'weapon_pickup',
      x: 40,
      z: 1154,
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
      z: 130,
      radius: 28,
      promptY: 12,
      label: 'Sandığı Aç',
      message: 'Sandık boş (test)',
    }),
    Object.freeze({
      id: 'shortcut-lever',
      type: 'shortcut_lever',
      x: -374,
      z: -1288,
      maxInteractZ: -1242, // Yalnızca surların içerisinden (sokak tarafından) çekilebilir
      radius: 26,
      promptY: 13,
      label: 'Kolu Çek (Kısayol)',
      message: 'Kısayol kapısı açıldı',
      opensColliderId: 'shortcut-gate-door',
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
      label: 'Şehir Kapısı Önü',
      initialActive: false,
    }),
    Object.freeze({
      id: 'cp-city-inside',
      x: 0,
      z: -1285,
      spawnX: 0,
      spawnZ: -1285,
      label: 'Şehir İçi',
      initialActive: false,
    }),
    Object.freeze({
      id: 'cp-castle-ramp',
      x: 0,
      z: -3150,
      spawnX: 0,
      spawnZ: -3150,
      label: 'Kale Rampası',
      initialActive: false,
    }),
  ]),
  boss: Object.freeze({
    id: 'havari-boss',
    name: 'Havari Lordu',
    x: 0,
    y: 24,
    z: -4040, // 4 muhafız askerin arkasında başlar
    maxHp: 120,
    radius: 4.1,
    height: 22,
    defeatMessage: '1. Aşama bitti (test)',
    arena: Object.freeze({
      minX: -300,
      maxX: 300,
      minZ: -4260,
      maxZ: -3660,
      gateZ: -3620,
      triggerZ: -3648, // Sis kapısından içeride — geçilince kapı arkadan kapanır
      gateWidth: 220,
      gateHeight: 92,
      floorY: 24,
      gateColliderId: 'boss-fog-gate',
    }),
  }),
  enemies: Object.freeze([
    // --- AŞAMA 4A DÜŞMANLARI (Savaş alanı & Yol) ---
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
    Object.freeze({ id: 'road-skel-1',   type: 'skeleton', x: -168, z: 490 }),
    Object.freeze({ id: 'road-skel-2',   type: 'skeleton', x: -112, z: 460 }),
    Object.freeze({ id: 'road-zombie-1', type: 'zombie',   x: 150,  z: -670 }),
    Object.freeze({ id: 'road-skel-3',   type: 'skeleton', x: 202,  z: -625 }),
    Object.freeze({ id: 'side-zombie-1', type: 'zombie',   x: -915, z: 135 }),

    // --- AŞAMA 4B DÜŞMANLARI (Sadece Asker: iskelet/zombi yok) ---
    // Şehir kapısında 2 asker
    Object.freeze({ id: 'city-gate-sol-1', type: 'soldier', x: -68, z: -1460 }),
    Object.freeze({ id: 'city-gate-sol-2', type: 'soldier', x:  68, z: -1460 }),
    // Ana caddede 2 devriye asker
    Object.freeze({
      id: 'city-ave-patrol-1',
      type: 'soldier',
      x: -62,
      z: -1660,
      patrolPoints: Object.freeze([
        Object.freeze({ x: -62, z: -1620 }),
        Object.freeze({ x: -62, z: -1990 }),
      ]),
    }),
    Object.freeze({
      id: 'city-ave-patrol-2',
      type: 'soldier',
      x: 62,
      z: -1950,
      patrolPoints: Object.freeze([
        Object.freeze({ x: 62, z: -1990 }),
        Object.freeze({ x: 62, z: -1620 }),
      ]),
    }),
    // Pazar meydanında 3 asker (2 yerinde bekler, 1 devriye)
    Object.freeze({ id: 'city-mkt-guard-1', type: 'soldier', x: -95, z: -2490 }),
    Object.freeze({ id: 'city-mkt-guard-2', type: 'soldier', x:  95, z: -2490 }),
    Object.freeze({
      id: 'city-mkt-patrol-1',
      type: 'soldier',
      x: -150,
      z: -2255,
      patrolPoints: Object.freeze([
        Object.freeze({ x: -155, z: -2255 }),
        Object.freeze({ x:  155, z: -2255 }),
      ]),
    }),
    // Kale rampasında 2 asker
    Object.freeze({ id: 'castle-ramp-sol-1', type: 'soldier', x: -55, z: -3390 }),
    Object.freeze({ id: 'castle-ramp-sol-2', type: 'soldier', x:  55, z: -3490 }),

    // --- AŞAMA 5A BOSS ARENASI MUHAFIZLARI (4 asker) ---
    Object.freeze({ id: 'boss-guard-1', type: 'soldier', x: -110, z: -3850, isBossGuard: true }),
    Object.freeze({ id: 'boss-guard-2', type: 'soldier', x:  110, z: -3850, isBossGuard: true }),
    Object.freeze({ id: 'boss-guard-3', type: 'soldier', x: -145, z: -3965, isBossGuard: true }),
    Object.freeze({ id: 'boss-guard-4', type: 'soldier', x:  145, z: -3965, isBossGuard: true }),
  ]),
});

export const LEVEL_1_DATA = LEVEL_1_PART_A;

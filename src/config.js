// Tüm oyun, dünya, karakter, kamera ve kontrol ayarları tek merkezde toplanmıştır.
// Ölçek kuralı: 1 birim = 10 cm (10 birim = 1 metre).

export const CONFIG = Object.freeze({
  world: Object.freeze({
    unitCm: 10,
    width: 10800,
    depth: 10800,
    gridMinorStep: 100,   // Her 100 birimde (10 m) ince çizgi
    gridMajorStep: 1000,  // Her 1000 birimde (100 m) belirgin çizgi
    boundaryVisualWidth: 24,
  }),

  character: Object.freeze({
    height: 20,           // ~2.0 m
    radius: 4.2,          // ~84 cm genişlik
    moveSpeed: 50,        // birim/saniye (5 m/s)
    turnSpeed: 14,        // Hareket yönüne yumuşak dönüş katsayısı (1/sn)
    spawnX: 0,
    spawnZ: 0,
    initialYaw: Math.PI,  // Ekran yukarısına (-Z) dönük başlangıç
  }),

  camera: Object.freeze({
    fov: 30,              // Dar perspektif görüş açısı (derece)
    anglesDeg: Object.freeze([56, 64]), // Zemin düzlemine göre yükseklik açıları
    defaultAngleIndex: 0, // Başlangıç açısı: 56°
    angleSmoothness: 8,   // Açı değişimi yumuşak geçiş katsayısı
    followSmoothness: 9,  // Karakter takip yumuşaklığı
    zoom: Object.freeze({
      // Varsayılan yakınlık: 30° FOV ve 56°/64° açılarda 20 birimlik karakter ekran yüksekliğinin ~1/6'sı görünür.
      defaultDistance: 165,
      minDistance: 80,
      maxDistance: 420,
      wheelStep: 18,
      pinchSensitivity: 0.75,
      smoothness: 12,
    }),
    near: 5,
    far: 10000,
  }),

  controls: Object.freeze({
    joystickZoneRatio: 0.5,   // Dokunmatik sol yarı alanı
    joystickMaxRadius: 54,    // px
    joystickDeadzone: 0.08,   // 0..1 arası ölü bölge
    pinchDragThresholdPx: 10, // İkinci parmak pinch algılama eşiği
  }),

  // Mesafeyi hissetmek için merkezden 500, 2000 ve 5000 birim uzaklıkta farklı renkli büyük kutular
  landmarks: Object.freeze([
    Object.freeze({
      distance: 500,
      size: Object.freeze([26, 48, 26]),
      color: 0xc98a38, // Sıcak kehribar / altın
      label: '500',
      directions: Object.freeze([[0, -1], [1, 0], [-1, 0], [0, 1]]),
    }),
    Object.freeze({
      distance: 2000,
      size: Object.freeze([50, 96, 50]),
      color: 0xa63434, // Koyu kızıl
      label: '2000',
      directions: Object.freeze([[0, -1], [1, 0], [-1, 0], [0, 1]]),
    }),
    Object.freeze({
      distance: 5000,
      size: Object.freeze([90, 175, 90]),
      color: 0x3b8091, // Soğuk çelik camgöbeği
      label: '5000',
      directions: Object.freeze([[0, -1], [1, 0], [-1, 0], [0, 1]]),
    }),
  ]),

  // Çarpışma testi için başlangıç çevresindeki engel kutuları (karakter içinden geçemez)
  obstacles: Object.freeze([
    Object.freeze({ x: -65,  z: -85,  width: 32, height: 26, depth: 32 }),
    Object.freeze({ x: 75,   z: -70,  width: 48, height: 22, depth: 20 }),
    Object.freeze({ x: 0,    z: -145, width: 56, height: 30, depth: 22 }),
    // Dar geçit testi
    Object.freeze({ x: -120, z: 30,   width: 28, height: 28, depth: 54 }),
    Object.freeze({ x: -68,  z: 30,   width: 28, height: 28, depth: 54 }),
    // L-şekilli köşe testi
    Object.freeze({ x: 110,  z: 55,   width: 50, height: 24, depth: 20 }),
    Object.freeze({ x: 125,  z: 90,   width: 20, height: 24, depth: 50 }),
    // Güney bölgesi engelleri
    Object.freeze({ x: -35,  z: 120,  width: 36, height: 18, depth: 28 }),
    Object.freeze({ x: 55,   z: 145,  width: 24, height: 34, depth: 24 }),
  ]),

  renderer: Object.freeze({
    maxPixelRatio: 2,
    shadowMapSize: 1024,
    shadowFrustumHalf: 190,
    backgroundColor: 0x11141a,
    groundColor: 0x222731,
    gridMinorColor: 0x52607a,
    gridMajorColor: 0xc78f46,
    boundaryColor: 0xa13b3b,
    obstacleColor: 0x4b5568,
    characterBodyColor: 0x4a556a,
    characterTrimColor: 0x8d99b0,
    characterFrontColor: 0xf2bf63,
    fogNear: 1800,
    fogFar: 7500,
  }),

  hud: Object.freeze({
    fpsVisibleByDefault: true,
    fpsSampleWindowMs: 250,
  }),

  // --- AŞAMA 2: DÖVÜŞ, YUVARLANMA, STAMİNA VE TEST KUKLALARI ---
  stamina: Object.freeze({
    max: 100,
    regenDelayMs: 700,      // Kullanım sonrası bekleme süresi (ms)
    regenPerSec: 35,        // Saniyede dolum miktarı
  }),

  dodge: Object.freeze({
    durationMs: 400,        // Toplam yuvarlanma süresi (ms)
    invulnerableMs: 250,    // İlk 250 ms dokunulmazlık (i-frame)
    distance: 30,           // Yaklaşık ileri gidilen mesafe (birim)
    staminaCost: 20,
  }),

  combat: Object.freeze({
    inputBufferMs: 150,     // Toparlanma sonundaki girdi tamponu (ms)
    attackMoveSpeedRatio: 0.20, // Saldırırken karakter hızı (%20)
    assistRange: 25,        // Hafif yardımcı nişan menzili (birim)
    assistConeDeg: 60,      // Hafif yardımcı nişan koni açısı (derece)
    hitStop: Object.freeze({
      lightMs: 50,          // Hafif vuruş duraksaması (ms)
      heavyMs: 110,         // Ağır vuruş duraksaması (ms)
      timeScale: 0.04,      // Duraksama sırasındaki zaman ölçeği
    }),
    cameraShake: Object.freeze({
      lightIntensity: 1.4,  // Hafif vuruş kamera sarsıntısı
      heavyIntensity: 3.6,  // Ağır vuruş kamera sarsıntısı
      decayRate: 18,        // Sarsıntı sönümlenme hızı (1/sn)
    }),
    lightCombo: Object.freeze([
      Object.freeze({
        windupMs: 120,
        activeMs: 80,
        recoveryMs: 220,
        damage: 10,
        staminaCost: 12,
        range: 14,
        arcDeg: 115,
        knockback: 7,
      }),
      Object.freeze({
        windupMs: 120,
        activeMs: 80,
        recoveryMs: 220,
        damage: 10,
        staminaCost: 12,
        range: 14,
        arcDeg: 120,
        knockback: 8,
      }),
      Object.freeze({
        windupMs: 135,
        activeMs: 90,
        recoveryMs: 250,
        damage: 14,
        staminaCost: 12,
        range: 15,
        arcDeg: 135,
        knockback: 12,
      }),
    ]),
    heavyAttack: Object.freeze({
      windupMs: 350,
      activeMs: 100,
      recoveryMs: 450,
      damage: 28,
      staminaCost: 28,
      range: 16,
      arcDeg: 135,
      knockback: 22,
    }),
  }),

  dummies: Object.freeze({
    maxHp: 100,
    radius: 5,
    height: 20,
    respawnMs: 4000,
    knockbackDecay: 12,
    spawns: Object.freeze([
      Object.freeze({ id: 'dummy-1', x: -32, z: -48 }),
      Object.freeze({ id: 'dummy-2', x: 34,  z: -42 }),
      Object.freeze({ id: 'dummy-3', x: 0,   z: -74 }),
    ]),
  }),
});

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
    swordBladeColor: 0xcbd3e0,
    swordGuardColor: 0xd8a454,
    swordGripColor: 0x3b2c24,
    trailLightColor: 0xf5d693,
    trailHeavyColor: 0xf07846,
    dummyBodyColor: 0x6b5344,
    dummyTrimColor: 0x454e5e,
    fogNear: 1800,
    fogFar: 7500,
  }),

  hud: Object.freeze({
    fpsVisibleByDefault: true,
    fpsSampleWindowMs: 250,
  }),

  // Aşama 2: Dövüş hissi, saldırılar, yuvarlanma, stamina, kuklalar, sarsıntı ve ses ayarları
  combat: Object.freeze({
    stamina: Object.freeze({
      max: 100,
      regenDelayMs: 700,      // Harcama sonrası bekleme süresi (ms)
      regenPerSecond: 35,     // Dolum hızı (birim/saniye)
    }),

    attackMoveSpeedMultiplier: 0.2, // Saldırırken normal hızın %20'si
    inputBufferMs: 150,             // Toparlanma sonu girdi tamponu (ms)
    comboWindowMs: 280,             // Kombo zinciri bekleme penceresi (ms)

    aimAssist: Object.freeze({
      range: 25,              // Yardımcı nişan menzili (birim)
      coneAngleDeg: 60,       // Toplam koni açısı (±30°)
      turnStrength: 0.72,     // Hedefe yumuşak yönelme oranı (0..1)
    }),

    light: Object.freeze({
      comboCount: 3,
      windupMs: 120,          // Hazırlık (ms)
      activeMs: 80,           // Vuruş / aktif (ms)
      recoveryMs: 220,        // Toparlanma (ms)
      damage: 10,
      staminaCost: 12,
      range: 14,              // Vuruş yayı menzili (birim)
      arcAngleDeg: 118,       // Vuruş yayı açısı (derece)
      knockback: 6.5,         // Kukla geri itilme mesafesi (birim)
      swings: Object.freeze([
        Object.freeze({ startDeg: -76, endDeg: 82,  tiltRad: 0.08 }),
        Object.freeze({ startDeg: 82,  endDeg: -76, tiltRad: -0.08 }),
        Object.freeze({ startDeg: -96, endDeg: 104, tiltRad: 0.18 }),
      ]),
    }),

    heavy: Object.freeze({
      windupMs: 350,          // Hazırlık (ms)
      activeMs: 100,          // Vuruş / aktif (ms)
      recoveryMs: 450,        // Toparlanma (ms)
      damage: 28,
      staminaCost: 28,
      range: 16,              // Vuruş yayı menzili (birim)
      arcAngleDeg: 138,       // Vuruş yayı açısı (derece)
      knockback: 16.0,        // Ağır saldırı geri itilme mesafesi (birim)
      swing: Object.freeze({ startDeg: -108, endDeg: 112, tiltRad: 0.24 }),
    }),

    roll: Object.freeze({
      durationMs: 400,        // Toplam yuvarlanma süresi (ms)
      distance: 30,           // İleri gidilen mesafe (birim)
      staminaCost: 20,
      invulnerableMs: 250,    // İlk 250 ms dokunulmazlık (i-frame)
      flashFrequencyHz: 18,   // Dokunulmazlık yanıp sönme frekansı
    }),

    hitStop: Object.freeze({
      lightMs: 50,
      heavyMs: 110,
      timeScale: 0,           // 0 = tam donma
    }),

    cameraShake: Object.freeze({
      lightIntensity: 1.6,
      lightDurationMs: 115,
      heavyIntensity: 4.2,
      heavyDurationMs: 215,
      frequencyHz: 38,
    }),

    dummies: Object.freeze({
      radius: 5,
      height: 20,
      maxHp: 100,
      respawnDelayMs: 4000,   // Ölünce yeniden doğma süresi (ms)
      flashDurationMs: 110,   // Vurulunca beyaz parlama süresi (ms)
      wobbleDurationMs: 380,  // Sallanma animasyonu süresi (ms)
      wobbleMaxAngleRad: 0.30,
      knockbackDecay: 14,     // Geri itilme sönümleme katsayısı
      spawns: Object.freeze([
        Object.freeze({ id: 'dummy-1', x: 0,   z: -42 }),
        Object.freeze({ id: 'dummy-2', x: -38, z: -26 }),
        Object.freeze({ id: 'dummy-3', x: 40,  z: -22 }),
      ]),
    }),

    audio: Object.freeze({
      masterVolume: 0.34,
    }),
  }),
});

import { ENEMY_TYPES } from './game/enemyTypes.js';

// Tüm oyun, dünya, karakter, kamera, kontrol, dövüş, düşman ve hata ayıklama ayarları tek merkezdedir.
// Ölçek kuralı: 1 birim = 10 cm (10 birim = 1 metre).

const ENEMY_GROUP_BASE_DISTANCE = 160; // Test grupları temel mesafesi (x, 2x, 4x)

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
    height: 20,           // ~2.0 m iri yapılı ana karakter
    radius: 4.2,          // ~84 cm genişlik
    moveSpeed: 50,        // birim/saniye (5 m/s)
    turnSpeed: 14,        // Hareket yönüne yumuşak dönüş katsayısı (1/sn)
    spawnX: 0,
    spawnZ: 0,
    initialYaw: Math.PI,  // Ekran yukarısına (-Z) dönük başlangıç
  }),

  camera: Object.freeze({
    fov: 30,              // Dar perspektif görüş açısı (derece)
    anglesDeg: Object.freeze([30, 45, 56, 64]), // Zemin düzlemine göre yükseklik açıları
    defaultAngleIndex: 2, // Başlangıç açısı: 56° (döngü: 56° -> 64° -> 30° -> 45°)
    angleSmoothness: 8,   // Açı değişimi yumuşak geçiş katsayısı
    followSmoothness: 9,  // Karakter takip yumuşaklığı
    zoom: Object.freeze({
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
    characterSkinColor: 0xb98a6b,
    characterHairColor: 0x1a1c22,
    characterPantsColor: 0x2a2f3a,
    characterBootColor: 0x211b18,
    characterWrapColor: 0xc9beaa,
    characterBeltColor: 0x4b3324,
    swordBladeColor: 0xcbd3e0,
    swordGuardColor: 0xd8a454,
    swordGripColor: 0x3b2c24,
    trailLightColor: 0xf5d693,
    trailHeavyColor: 0xf07846,
    dummyBodyColor: 0x6b5344,
    dummyTrimColor: 0x454e5e,
    checkpointIdleColor: 0x6ea8c9,
    checkpointActiveColor: 0xf2bf63,
    fogNear: 1800,
    fogFar: 7500,
  }),

  hud: Object.freeze({
    fpsVisibleByDefault: true,
    fpsSampleWindowMs: 250,
  }),

  // Aşama 2 + 3A + 3B: Dövüş hissi, odaklanma, oyuncu canı, ölüm/doğma, stamina ve kuklalar
  combat: Object.freeze({
    playerHealth: Object.freeze({
      maxHp: 100,
      hitFlashDurationMs: 170,
      hitKnockback: 7.5,      // Düşman vurunca hafif geri itilme (birim)
      knockbackDecay: 16,
      hitShakeIntensity: 2.9,
      hitShakeDurationMs: 160,
      hitStopMs: 45,
    }),

    death: Object.freeze({
      fadeDurationMs: 1000,   // Ölünce ekranın kararma süresi (ms)
      respawnFadeInMs: 360,   // Doğunca ekranın açılma süresi (ms)
      respawnEnemiesOnPlayerDeath: true, // true: ölü düşmanlar doğar, false: ölü kalır
    }),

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

    lockOn: Object.freeze({
      maxRange: 210,            // Odaklanma başlatma mesafesi (birim)
      breakRange: 270,          // Hedef bu mesafeyi aşarsa odak bozulur (birim)
      autoSwitchOnKill: true,   // Odaklanan düşman ölünce yakındaki yeni düşmana geç
      autoSwitchRange: 170,     // Ölüm sonrası otomatik geçiş menzili (birim)
      facingWeight: 0.42,       // Karakterin baktığı yöne öncelik ağırlığı (0..1)
      threatBonus: 0.18,        // Saldırıdaki/kovalayan düşmana öncelik bonusu
      cameraLeadStrength: 0.18, // Kameranın hedefe doğru hafif kayma oranı
      cameraMaxLead: 24,        // Kameranın hedefe en fazla kayma mesafesi (birim)
      strafeFaceTarget: true,   // Odaklıyken hareket sırasında hedefe dönük kal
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
      knockback: 6.5,         // Geri itilme mesafesi (birim)
      lungeSpeeds: Object.freeze([52, 62, 88]), // Vuruş anında öne atılma hızı (birim/sn)
      swings: Object.freeze([
        Object.freeze({ startDeg: -82,  endDeg: 90,   tiltRad: 0.10 }),
        Object.freeze({ startDeg: 90,   endDeg: -84,  tiltRad: -0.10 }),
        Object.freeze({ startDeg: -102, endDeg: 118,  tiltRad: 0.22 }),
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
      lungeSpeed: 102,        // Ağır vuruşta ileri hamle hızı (birim/sn)
      swing: Object.freeze({ startDeg: -118, endDeg: 126, tiltRad: 0.26 }),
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
      lightFinisherMs: 75,    // 3. kombo bitiriş vuruşu duraksaması (ms)
      heavyMs: 110,
      timeScale: 0,           // 0 = tam donma
    }),

    cameraShake: Object.freeze({
      lightIntensity: 2.0,
      lightDurationMs: 125,
      finisherIntensity: 2.6,
      finisherDurationMs: 150,
      heavyIntensity: 5.0,
      heavyDurationMs: 235,
      heavySwingKickIntensity: 0.75,
      heavySwingKickDurationMs: 80,
      frequencyHz: 40,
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
      masterVolume: 0.38,
    }),
  }),

  // Kontrol noktaları (başlangıç noktası ilk kontrol noktasıdır; 15 birim yaklaşınca aktifleşir)
  checkpoints: Object.freeze({
    activationRadius: 15,
    points: Object.freeze([
      Object.freeze({ id: 'cp-near-spawn', x: -28, z: 22,   label: 'Başlangıç Kampı' }),
      Object.freeze({ id: 'cp-north-camp', x: 0,   z: -210, label: 'Kuzey Kampı' }),
      Object.freeze({ id: 'cp-east-camp',  x: 455, z: -36,  label: 'Doğu Kampı' }),
    ]),
  }),

  // Düşman ayarları ve Aşama 3B test yerleşimi (x = 160 birim: x, 2x, 4x)
  enemies: Object.freeze({
    types: ENEMY_TYPES,
    interruptWindupOnLightHit: true, // true: hafif vuruş (izin veren tiplerde) hazırlığı bozar
    maxSimultaneousAttackers: 2,     // Aynı anda en fazla saldırabilecek düşman sayısı
    waitOrbitMinDist: 30,            // Sıra bekleyen düşmanların en yakın mesafesi (birim)
    waitOrbitMaxDist: 50,            // Sıra bekleyen düşmanların en uzak mesafesi (birim)
    sleepDistance: 1500,             // Bu mesafeden uzak düşmanların YZ ve animasyonu durur
    groupBaseDistance: ENEMY_GROUP_BASE_DISTANCE, // Test grupları temel mesafesi (x)
    spawns: Object.freeze([
      // x (~160 birim): 3 İskelet
      Object.freeze({ id: 'skeleton-1', type: 'skeleton', x: ENEMY_GROUP_BASE_DISTANCE - 4,  z: -22 }),
      Object.freeze({ id: 'skeleton-2', type: 'skeleton', x: ENEMY_GROUP_BASE_DISTANCE + 6,  z: 12 }),
      Object.freeze({ id: 'skeleton-3', type: 'skeleton', x: ENEMY_GROUP_BASE_DISTANCE + 22, z: -5 }),
      // 2x (~320 birim): 2 Zombi + 1 İskelet
      Object.freeze({ id: 'zombie-1',   type: 'zombie',   x: ENEMY_GROUP_BASE_DISTANCE * 2 - 5,  z: -24 }),
      Object.freeze({ id: 'zombie-2',   type: 'zombie',   x: ENEMY_GROUP_BASE_DISTANCE * 2 + 4,  z: 18 }),
      Object.freeze({ id: 'skeleton-4', type: 'skeleton', x: ENEMY_GROUP_BASE_DISTANCE * 2 + 24, z: -3 }),
      // 4x (~640 birim): 2 Asker + 2 İskelet
      Object.freeze({ id: 'soldier-1',  type: 'soldier',  x: ENEMY_GROUP_BASE_DISTANCE * 4 - 12, z: -22 }),
      Object.freeze({ id: 'soldier-2',  type: 'soldier',  x: ENEMY_GROUP_BASE_DISTANCE * 4 - 8,  z: 18 }),
      Object.freeze({ id: 'skeleton-5', type: 'skeleton', x: ENEMY_GROUP_BASE_DISTANCE * 4 + 18, z: -16 }),
      Object.freeze({ id: 'skeleton-6', type: 'skeleton', x: ENEMY_GROUP_BASE_DISTANCE * 4 + 20, z: 14 }),
    ]),
  }),

  debug: Object.freeze({
    enabledByDefault: false,
  }),
});

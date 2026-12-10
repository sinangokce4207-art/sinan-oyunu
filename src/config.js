import { ENEMY_TYPES } from './game/enemyTypes.js';
import { LEVEL_1_PART_A } from './game/levelData.js';
import { HAVARI_BOSS_DATA } from './game/bossData.js';

// Tüm oyun, dünya, karakter, kamera, kontrol, dövüş, düşman ve hata ayıklama ayarları tek merkezdedir.
// Harita ölçüleri, nesne yerleşimi ve düşman yerleri ./game/levelData.js içinden okunur.
// Ölçek kuralı: 1 birim = 10 cm (10 birim = 1 metre).

export const CONFIG = Object.freeze({
  world: Object.freeze({
    unitCm: 10,
    width: 10800,
    depth: 10800,
    playableBounds: LEVEL_1_PART_A.playableBounds, // ~3000 (D-B) x 6000 (G-K) görünmez dış sınır
    gridMinorStep: 100,   // Her 100 birimde (10 m) ince çizgi
    gridMajorStep: 1000,  // Her 1000 birimde (100 m) belirgin çizgi
    boundaryVisualWidth: 24,
  }),

  character: Object.freeze({
    height: 20,           // ~2.0 m iri yapılı ana karakter
    radius: 4.2,          // ~84 cm genişlik
    moveSpeed: 50,        // birim/saniye (5 m/s)
    turnSpeed: 14,        // Hareket yönüne yumuşak dönüş katsayısı (1/sn)
    spawnX: LEVEL_1_PART_A.playerSpawn.x,
    spawnZ: LEVEL_1_PART_A.playerSpawn.z,
    initialYaw: LEVEL_1_PART_A.playerSpawn.yaw, // Ekran yukarısına (-Z / kuzeye) dönük başlangıç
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
    occlusion: Object.freeze({
      targetOpacity: 0.35, // %65 saydam (opacity = 0.35)
      fadeSmoothness: 12,
      padXZ: 3.5,
      charTargetHeight: 11,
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

  landmarks: Object.freeze([]),
  obstacles: Object.freeze([]),
  level: LEVEL_1_PART_A,

  renderer: Object.freeze({
    maxPixelRatio: 2,
    shadowMapSize: 1024,
    shadowFrustumHalf: 190,
    backgroundColor: 0x11141a,
    groundColor: 0x222731,
    gridMinorColor: 0x454d5e,
    gridMajorColor: 0x8b6a3c,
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

  // Aşama 2 + 3A + 3B + 4A: Dövüş hissi, silahsız başlangıç, odaklanma, oyuncu canı, ölüm/doğma, stamina
  combat: Object.freeze({
    playerStartsArmed: LEVEL_1_PART_A.playerStartsArmed,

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
      spawns: LEVEL_1_PART_A.dummies,
    }),

    audio: Object.freeze({
      masterVolume: 0.38,
    }),
  }),

  // Kontrol noktaları (Başlangıç, Kamp, Yol Sonu, Şehir İçi, Kale Rampası)
  checkpoints: Object.freeze({
    activationRadius: 18,
    points: LEVEL_1_PART_A.checkpoints,
  }),

  // Düşman ayarları ve Aşama 4A + 4B seviye yerleşimi
  enemies: Object.freeze({
    types: ENEMY_TYPES,
    interruptWindupOnLightHit: true, // true: hafif vuruş (izin veren tiplerde) hazırlığı bozar
    maxSimultaneousAttackers: 2,     // Aynı anda en fazla saldırabilecek düşman sayısı
    waitOrbitMinDist: 30,            // Sıra bekleyen düşmanların en yakın mesafesi (birim)
    waitOrbitMaxDist: 50,            // Sıra bekleyen düşmanların en uzak mesafesi (birim)
    sleepDistance: 1500,             // Bu mesafeden uzak düşmanların YZ ve animasyonu durur
    emergeDurationMs: 1000,          // Kılıç alınınca yerden doğma animasyon süresi (ms)
    patrolSpeedRatio: 0.58,          // Devriye yürüyüş hızı oranı (moveSpeed * 0.58)
    patrolWaitMs: 650,               // Devriye noktasında dönmeden önce kısa bekleme (ms)
    spawns: LEVEL_1_PART_A.enemies,
  }),

  // Aşama 5A: Sis kapısı, boss çerçevesi ve Havari Lordu (1. Aşama) ayarları
  boss: Object.freeze({
    data: HAVARI_BOSS_DATA,
    arenaCameraDistance: 245,        // Sis kapısından girince kameranın arenayı göstermek için uzaklaştığı mesafe
    defeatMessage: '1. Aşama bitti (test)',
    deathFadeMs: 1350,
    finalBlowHitStopMs: 200,         // Boss ölüm ve son vuruşuna özel hit stop (ms)
    deathSlowMoMs: 650,              // Son vuruş sonrası kısa yavaşlama süresi (ms)
    deathSlowMoScale: 0.28,          // Yavaşlama zaman çarpanı
    flashDurationMs: 120,
    bodyColor: 0x353240,
    trimColor: 0xc99c4a,
    pendantColor: 0xffe27a,          // Göğüsteki parlayan küçük küre (kolye)
    telegraphColor: 0xff3b30,
    warningEmissiveColor: 0xff2b22,
    fogGateColor: 0xbfe2ff,
  }),

  debug: Object.freeze({
    enabledByDefault: false,
    mapVisibleByDefault: false,
  }),
});

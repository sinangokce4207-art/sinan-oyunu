// Aşama 5A Boss Veri Tablosu ve Faz Çerçevesi:
// - Faz sistemi: yeni faz veya saldırı eklemek için ilgili tabloya yeni satır eklemek yeterlidir.
// - Şekiller: 'cone' (koni), 'circle' (daire), 'line' (çizgi)

export const BOSS_STATE_LABELS = Object.freeze({
  idle: 'Bekleme',
  reposition: 'Geride duruyor',
  approach: 'Yaklaşma',
  chooseAttack: 'Saldırı seçme',
  windup: 'Uyarı',
  active: 'Aktif',
  hitGap: 'Kombo arası',
  recovery: 'Toparlanma',
  strafe: 'Yan yürüme',
  dying: 'Yeniliyor',
  dead: 'Yenildi',
});

export const HAVARI_BOSS_DATA = Object.freeze({
  id: 'havari-boss',
  phaseOrder: Object.freeze(['phase1_lord']),

  phases: Object.freeze({
    // 1. Aşama — Havari Lordu (insan formu + 4 muhafız asker)
    phase1_lord: Object.freeze({
      id: 'phase1_lord',
      name: 'Havari Lordu',
      maxHp: 120,
      radius: 4.1,                  // Askerden (3.7) biraz daha iri insan kapsülü
      height: 22,                   // ~2.2 m boy (22 birim)
      moveSpeed: 42,
      strafeSpeed: 28,
      repositionMinDist: 125,       // Geride dururken oyuncudan tutmak istediği en az mesafe
      repositionMaxDist: 185,       // Geride dururken oyuncudan en uzak mesafe
      engageGuardThreshold: 2,      // Asker sayısı <= 2 olunca (veya hasar alınca) dövüşe girer
      protectMinHpWithGuards: true, // Hayatta asker varken can 1'in altına inmez
      interruptibleByLight: false,  // Hafif vuruşlarla sendelemez
      interruptibleByHeavy: false,
      maxConsecutiveSameAttack: 2,  // Aynı saldırı üst üste 3 kez seçilmesin (en fazla 2)
      strafeMinMs: 520,
      strafeMaxMs: 880,
      phaseCompleteMessage: '1. Aşama bitti (test)',

      // Saldırı tablosu: yeni saldırı eklemek için yeni bir satır ekle
      attacks: Object.freeze([
        Object.freeze({
          id: 'double_slash',
          name: 'Çift Kesik',
          windupMs: 400,            // Uyarı süresi (ms)
          activeMs: 80,             // Her vuruş aktif süresi (ms)
          hits: 2,                  // 2 vuruşluk kombo
          hitGapMs: 200,            // İki vuruş arası bekleme (ms)
          recoveryMs: 700,          // Toparlanma / oyuncuya vuruş fırsatı (ms)
          damage: 12,               // Her vuruşta 12 hasar
          shape: 'cone',            // 'cone' | 'circle' | 'line'
          arcAngleDeg: 90,          // 90 derece koni
          range: 16,                // Menzil 16 birim
          engageRange: 17.5,        // Bu mesafeye girince saldırıyı başlatır
          moveDistance: 0,          // Ek atılma yok
          lineWidth: 0,
          weight: 55,               // Seçilme ağırlığı
          trackRatio: 0.48,         // Uyarı ilk %48'inde hafif yön düzeltir, sonra kilitlenir
        }),
        Object.freeze({
          id: 'lunge_thrust',
          name: 'Atılıp Saplama',
          windupMs: 500,            // Uyarı süresi (ms)
          activeMs: 200,            // 40 birim ileri atılma süresi (ms)
          hits: 1,
          hitGapMs: 0,
          recoveryMs: 900,          // Toparlanma / oyuncuya vuruş fırsatı (ms)
          damage: 18,
          shape: 'line',            // Çizgi şekli
          arcAngleDeg: 0,
          range: 46,                // Yerdeki çizgi uzunluğu
          engageRange: 48,
          moveDistance: 40,         // 40 birim ileri atılma
          lineWidth: 8.5,           // Çizgi genişliği
          weight: 45,               // Seçilme ağırlığı
          trackRatio: 0.56,         // Uyarı ilk %56'sında döner, sonra çizgi kilitlenir
        }),
      ]),
    }),
  }),
});

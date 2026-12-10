// Düşman tipleri veri tablosu:
// Yeni bir düşman tipi eklemek için bu tabloya yeni bir satır eklemek yeterlidir.

export const ENEMY_TYPES = Object.freeze({
  skeleton: Object.freeze({
    id: 'skeleton',
    name: 'İskelet',
    visualKind: 'skeleton',
    radius: 3.2,
    height: 19,
    maxHp: 30,
    moveSpeed: 45,               // birim/sn
    detectRange: 120,            // fark etme mesafesi (birim)
    leashRange: 250,             // takip sınırı (birim)
    windupMs: 350,               // saldırı hazırlığı (ms)
    activeMs: 80,                // saldırı aktif süresi (ms)
    comboGapMs: 0,               // tek vuruşluk saldırı
    comboHits: 1,
    recoveryMs: 500,             // toparlanma süresi (ms)
    damage: 8,
    attackRange: 13,             // saldırı menzili (birim)
    attackArcDeg: 105,           // ön vuruş yayı genişliği (derece)
    alertDurationMs: 300,        // fark etme tepki süresi (ms)
    retreatDurationMs: 750,      // geri çekilme / yan yürüme süresi (ms)
    strafeSpeedRatio: 0.58,
    staggerDurationMs: 280,      // hazırlık bozulunca kısa sendeleme (ms)
    interruptibleByLight: true,
    interruptibleByHeavy: true,
    interruptibleDuringWindup: true,
    hasShield: false,
    shieldArcDeg: 0,
    shieldLightDamageMultiplier: 1,
    shieldBreakStaggerMs: 0,
    shieldBreakKnockbackMultiplier: 1,
    knockbackLight: 7.5,
    knockbackHeavy: 17.0,
    knockbackDecay: 14,
    flashDurationMs: 110,
    deathFadeMs: 1000,           // ölünce yere yıkılıp 1 sn'de kaybolur
    color: 0xeae5db,             // ince beyaz kemik kapsül
    trimColor: 0x3b3d46,
    swordColor: 0xbcc4d1,
    shieldColor: 0x000000,
    warnPulseStrength: 1.0,
  }),

  zombie: Object.freeze({
    id: 'zombie',
    name: 'Zombi',
    visualKind: 'zombie',
    radius: 4.8,
    height: 21.5,
    maxHp: 80,
    moveSpeed: 22,               // yavaş, ağır
    detectRange: 100,
    leashRange: 200,
    windupMs: 600,               // çok belirgin uyarı süresi
    activeMs: 120,
    comboGapMs: 0,
    comboHits: 1,
    recoveryMs: 800,
    damage: 20,
    attackRange: 15,
    attackArcDeg: 124,
    alertDurationMs: 360,
    retreatDurationMs: 850,
    strafeSpeedRatio: 0.52,
    staggerDurationMs: 480,      // ağır saldırı ile bölününce uzun sendeleme
    interruptibleByLight: false, // hafif saldırılarla bölünmez
    interruptibleByHeavy: true,  // sadece ağır saldırıyla bölünür
    interruptibleDuringWindup: false,
    hasShield: false,
    shieldArcDeg: 0,
    shieldLightDamageMultiplier: 1,
    shieldBreakStaggerMs: 0,
    shieldBreakKnockbackMultiplier: 1,
    knockbackLight: 2.8,
    knockbackHeavy: 13.5,
    knockbackDecay: 15,
    flashDurationMs: 120,
    deathFadeMs: 1000,
    color: 0x5c8252,             // yeşilimsi geniş kapsül
    trimColor: 0x2f422b,
    swordColor: 0x455841,
    shieldColor: 0x000000,
    warnPulseStrength: 1.7,
  }),

  soldier: Object.freeze({
    id: 'soldier',
    name: 'Asker',
    visualKind: 'soldier',
    radius: 3.7,
    height: 19.8,
    maxHp: 60,
    moveSpeed: 38,
    detectRange: 140,
    leashRange: 260,
    windupMs: 300,
    activeMs: 80,
    comboGapMs: 250,             // iki vuruş arası (ms)
    comboHits: 2,                // 2 vuruşluk kombo
    recoveryMs: 600,
    damage: 12,                  // her vuruş 12 hasar
    attackRange: 14,
    attackArcDeg: 108,
    alertDurationMs: 280,
    retreatDurationMs: 700,
    strafeSpeedRatio: 0.62,
    staggerDurationMs: 340,
    interruptibleByLight: true,  // kalkansız veya arkadan vuruşta
    interruptibleByHeavy: true,
    interruptibleDuringWindup: true,
    hasShield: true,
    shieldArcDeg: 140,           // ön kalkan koruma açısı (derece)
    shieldLightDamageMultiplier: 0.30, // önden hafif saldırıda %70 azaltma (%30 hasar geçer)
    shieldBreakStaggerMs: 950,   // ağır saldırı kalkanı kırınca sendeleme (ms)
    shieldBreakKnockbackMultiplier: 1.15,
    knockbackLight: 6.0,
    knockbackHeavy: 15.0,
    knockbackDecay: 14,
    flashDurationMs: 110,
    deathFadeMs: 1000,
    color: 0x7c8594,             // gri kapsül
    trimColor: 0x3b4250,
    swordColor: 0xc9d2df,
    shieldColor: 0x5d697e,       // düz kutu kalkan rengi
    warnPulseStrength: 1.15,
  }),
});

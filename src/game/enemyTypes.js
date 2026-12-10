// Düşman tipleri veri tablosu:
// Yeni bir düşman tipi eklemek için bu tabloya yeni bir satır eklemek yeterlidir.

export const ENEMY_TYPES = Object.freeze({
  skeleton: Object.freeze({
    id: 'skeleton',
    name: 'İskelet',
    radius: 3.2,
    height: 19,
    maxHp: 30,
    moveSpeed: 45,               // birim/sn
    detectRange: 120,            // fark etme mesafesi (birim)
    leashRange: 250,             // takip sınırı (birim)
    windupMs: 350,               // saldırı hazırlığı (ms)
    activeMs: 80,                // saldırı aktif süresi (ms)
    recoveryMs: 500,             // toparlanma süresi (ms)
    damage: 8,
    attackRange: 13,             // saldırı menzili (birim)
    attackArcDeg: 105,           // ön vuruş yayı genişliği (derece)
    alertDurationMs: 300,        // fark etme tepki süresi (ms)
    retreatDurationMs: 750,      // geri çekilme / yan yürüme süresi (ms)
    strafeSpeedRatio: 0.58,
    staggerDurationMs: 280,      // hazırlık bozulunca kısa sendeleme (ms)
    interruptibleDuringWindup: true,
    knockbackLight: 7.5,
    knockbackHeavy: 17.0,
    knockbackDecay: 14,
    flashDurationMs: 110,
    deathFadeMs: 1000,           // ölünce yere yıkılıp 1 sn'de kaybolur
    color: 0xeae5db,             // ince beyaz kemik kapsül
    trimColor: 0x3b3d46,
    swordColor: 0xbcc4d1,
  }),
});

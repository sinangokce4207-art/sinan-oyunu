import { roadCenterX, roadHalfWidth } from '../game/levelData.js';

// Hata ayıklama F2 üstten harita görünümü (Aşama 4A + 4B tam bölge planı):
// - Savaş alanı, S-yol, yan yol, dış kısayol patikası, surlu şehir, ev blokları,
//   pazar meydanı (kafesler/tezgâhlar), kısayol kapısı, kale rampası, sis kapısı,
//   boss arenası, kontrol noktaları, düşmanlar, boss ve oyuncu yönünü çizer.

export function createMapOverlay({ canvas, panel, config }) {
  const ctx = canvas ? canvas.getContext('2d') : null;
  let visible = Boolean(config.debug.mapVisibleByDefault);

  // Tüm Bölüm 1 haritasını (Batı x=-1320 .. Doğu x=+1320, Kale Kuzey z=-4420 .. Savaş Alanı Güney z=+2120) kaplar
  const VIEW_MIN_X = -1320;
  const VIEW_MAX_X = 1320;
  const VIEW_MIN_Z = -4420;
  const VIEW_MAX_Z = 2120;
  const VIEW_W = VIEW_MAX_X - VIEW_MIN_X;
  const VIEW_D = VIEW_MAX_Z - VIEW_MIN_Z;

  function setVisible(next) {
    visible = Boolean(next);
    if (panel) {
      panel.classList.toggle('is-visible', visible);
      panel.setAttribute('aria-hidden', visible ? 'false' : 'true');
    }
    return visible;
  }

  function isVisible() {
    return visible;
  }

  function render(worldState, combatState) {
    if (!visible || !ctx || !canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rectW = Math.max(160, canvas.clientWidth || 228);
    const rectH = Math.max(200, canvas.clientHeight || 316);
    const targetW = Math.round(rectW * dpr);
    const targetH = Math.round(rectH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rectW, rectH);

    // Arka plan
    ctx.fillStyle = '#0c0f15';
    ctx.fillRect(0, 0, rectW, rectH);

    const pad = 8;
    const scale = Math.min((rectW - pad * 2) / VIEW_W, (rectH - pad * 2) / VIEW_D);
    const offsetX = (rectW - VIEW_W * scale) * 0.5;
    const offsetY = (rectH - VIEW_D * scale) * 0.5;

    const toPxX = (wx) => offsetX + (wx - VIEW_MIN_X) * scale;
    const toPxY = (wz) => offsetY + (wz - VIEW_MIN_Z) * scale;

    const level = config.level;
    if (level) {
      const bf = level.zones.battlefield;
      const rd = level.zones.road;
      const cpZ = level.zones.camp;
      const sd = level.zones.sidePath;
      const sp = level.zones.shortcutPath;
      const fc = level.zones.gateForecourt;
      const city = level.zones.city;
      const ave = level.zones.mainAvenue;
      const mkt = level.zones.marketSquare;
      const castle = level.zones.castle;
      const arena = level.zones.bossArena;

      // 1A) Şehir, Ana Cadde, Pazar Meydanı, Kale ve Boss Arenası zeminleri
      if (city) {
        ctx.fillStyle = 'rgba(60, 64, 74, 0.72)';
        ctx.fillRect(
          toPxX(city.x - city.width * 0.5),
          toPxY(city.z - city.depth * 0.5),
          city.width * scale,
          city.depth * scale
        );
      }
      if (ave) {
        ctx.fillStyle = 'rgba(84, 90, 102, 0.78)';
        ctx.fillRect(
          toPxX(ave.x - ave.width * 0.5),
          toPxY(ave.z - ave.depth * 0.5),
          ave.width * scale,
          ave.depth * scale
        );
      }
      if (mkt) {
        ctx.fillStyle = 'rgba(94, 83, 70, 0.82)';
        ctx.fillRect(
          toPxX(mkt.x - mkt.width * 0.5),
          toPxY(mkt.z - mkt.depth * 0.5),
          mkt.width * scale,
          mkt.depth * scale
        );
      }
      if (castle) {
        ctx.fillStyle = 'rgba(54, 58, 70, 0.82)';
        ctx.fillRect(
          toPxX(castle.x - castle.width * 0.5),
          toPxY(castle.z - castle.depth * 0.5),
          castle.width * scale,
          castle.depth * scale
        );
      }
      if (arena) {
        ctx.fillStyle = 'rgba(78, 86, 102, 0.88)';
        ctx.fillRect(
          toPxX(arena.x - arena.width * 0.5),
          toPxY(arena.z - arena.depth * 0.5),
          arena.width * scale,
          arena.depth * scale
        );
      }

      // 1B) Savaş alanı, yan yol, dış kısayol patikası, S-kıvrımlı yol, kamp
      ctx.fillStyle = 'rgba(72, 61, 50, 0.72)';
      ctx.fillRect(
        toPxX(bf.x - bf.width * 0.5),
        toPxY(bf.z - bf.depth * 0.5),
        bf.width * scale,
        bf.depth * scale
      );

      ctx.fillStyle = 'rgba(62, 58, 52, 0.75)';
      ctx.fillRect(
        toPxX(sd.xEnd),
        toPxY(sd.z - sd.depth * 0.5),
        Math.abs(sd.xStart - sd.xEnd) * scale,
        sd.depth * scale
      );
      ctx.fillRect(
        toPxX(sd.clearing.x - sd.clearing.width * 0.5),
        toPxY(sd.clearing.z - sd.clearing.depth * 0.5),
        sd.clearing.width * scale,
        sd.clearing.depth * scale
      );

      if (sp) {
        ctx.fillStyle = 'rgba(72, 76, 88, 0.78)';
        ctx.fillRect(
          toPxX(sp.x - sp.width * 0.5),
          toPxY(sp.z - sp.depth * 0.5),
          sp.width * scale,
          sp.depth * scale
        );
      }

      ctx.fillStyle = 'rgba(74, 80, 92, 0.78)';
      ctx.beginPath();
      const segs = 36;
      for (let i = 0; i <= segs; i++) {
        const z = rd.zStart + (rd.zEnd - rd.zStart) * (i / segs);
        const x = roadCenterX(z) - roadHalfWidth(z);
        if (i === 0) ctx.moveTo(toPxX(x), toPxY(z));
        else ctx.lineTo(toPxX(x), toPxY(z));
      }
      for (let i = segs; i >= 0; i--) {
        const z = rd.zStart + (rd.zEnd - rd.zStart) * (i / segs);
        const x = roadCenterX(z) + roadHalfWidth(z);
        ctx.lineTo(toPxX(x), toPxY(z));
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(92, 76, 58, 0.65)';
      ctx.beginPath();
      ctx.ellipse(
        toPxX(cpZ.x),
        toPxY(cpZ.z),
        cpZ.width * 0.45 * scale,
        cpZ.depth * 0.48 * scale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.fillStyle = 'rgba(92, 98, 114, 0.75)';
      ctx.fillRect(
        toPxX(fc.x - fc.width * 0.5),
        toPxY(fc.z - fc.depth * 0.5),
        fc.width * scale,
        fc.depth * scale
      );

      // Kale rampa basamak çizgisi
      if (level.elevation) {
        const el = level.elevation;
        ctx.fillStyle = 'rgba(130, 140, 160, 0.52)';
        ctx.fillRect(
          toPxX(-120),
          toPxY(el.rampEndZ),
          240 * scale,
          (el.rampStartZ - el.rampEndZ) * scale
        );
      }

      // Bölge etiketleri
      ctx.fillStyle = 'rgba(232, 226, 213, 0.48)';
      ctx.font = '700 7px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SAVAŞ ALANI', toPxX(0), toPxY(1640));
      ctx.fillText('KAMP', toPxX(0), toPxY(-200) - 4);
      ctx.fillText('PAZAR', toPxX(0), toPxY(-2580));
      ctx.fillText('ŞEHİR', toPxX(-650), toPxY(-1420));
      ctx.fillText('BOSS', toPxX(0), toPxY(-4140));
    }

    // 2) Duvarlar, ev blokları ve açık/kapalı kapılar
    for (let i = 0; i < worldState.colliders.length; i++) {
      const b = worldState.colliders[i];
      if (b.enabled === false) continue;

      if (b.kind === 'fog_gate') {
        ctx.fillStyle = '#a8ddff';
      } else if (b.kind === 'shortcut_door') {
        ctx.fillStyle = '#d89b44';
      } else if (b.kind === 'gate') {
        ctx.fillStyle = '#adb7c8';
      } else if (b.kind === 'house') {
        ctx.fillStyle = '#5f6473';
      } else if (b.kind === 'wall') {
        ctx.fillStyle = '#7e8698';
      } else if (b.kind === 'cage') {
        ctx.fillStyle = '#8b96ab';
      } else if (b.kind === 'stall' || b.kind === 'platform') {
        ctx.fillStyle = '#997a58';
      } else if (b.kind === 'tent' || b.kind === 'cart' || b.kind === 'hut') {
        ctx.fillStyle = '#8b735a';
      } else if (b.kind === 'tree_trunk') {
        ctx.fillStyle = '#6b5744';
      } else {
        ctx.fillStyle = '#686e7c';
      }

      ctx.fillRect(
        toPxX(b.minX),
        toPxY(b.minZ),
        Math.max(1.2, b.width * scale),
        Math.max(1.2, b.depth * scale)
      );
    }

    // Açık Sis Kapısı işareti (arena kilitli değilken bile görünür parıltı)
    const bs = combatState.bossState;
    if (bs?.arena?.fogVisible && !bs.arena.locked) {
      const ar = bs.arena;
      ctx.strokeStyle = 'rgba(170, 224, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(toPxX(-ar.gateWidth * 0.48), toPxY(ar.gateZ));
      ctx.lineTo(toPxX(ar.gateWidth * 0.48), toPxY(ar.gateZ));
      ctx.stroke();
    }

    // 3) Etkileşim nesneleri (Kılıç / Sandık / Kısayol Kolu)
    for (let i = 0; i < combatState.interactables.length; i++) {
      const it = combatState.interactables[i];
      if (it.consumed) continue;
      const ix = toPxX(it.x);
      const iy = toPxY(it.z);

      ctx.fillStyle = it.type === 'weapon_pickup' ? '#ffe074' : (it.type === 'shortcut_lever' ? '#f7b249' : '#e8a246');
      ctx.strokeStyle = '#11141a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(ix, iy, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 4) Kontrol noktaları
    for (let i = 0; i < combatState.checkpoints.length; i++) {
      const cp = combatState.checkpoints[i];
      const cx = toPxX(cp.x);
      const cy = toPxY(cp.z);
      const isAct = cp.id === combatState.activeCheckpoint.id || cp.activated;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = isAct ? '#f7cb5e' : '#6ea8c9';
      ctx.strokeStyle = '#0c0f15';
      ctx.lineWidth = 1.1;
      ctx.fillRect(-3.0, -3.0, 6.0, 6.0);
      ctx.strokeRect(-3.0, -3.0, 6.0, 6.0);
      ctx.restore();
    }

    // 5) Düşmanlar (gizli/ölü hariç)
    for (let i = 0; i < combatState.enemies.length; i++) {
      const e = combatState.enemies[i];
      if (!e.alive || e.state === 'dormant' || e.state === 'dead') continue;

      const ex = toPxX(e.x);
      const ey = toPxY(e.z);
      if (e.state === 'emerging') ctx.fillStyle = '#ff9848';
      else if (e.typeId === 'zombie') ctx.fillStyle = '#6ec964';
      else if (e.typeId === 'soldier') ctx.fillStyle = '#72a7e6';
      else ctx.fillStyle = '#f2ede2';

      ctx.strokeStyle = '#11141a';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(ex, ey, e.typeId === 'zombie' ? 3.2 : 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 6) Boss ("Havari") işareti
    if (bs?.boss?.alive) {
      const bx = toPxX(bs.boss.x);
      const by = toPxY(bs.boss.z);
      ctx.fillStyle = '#ff4757';
      ctx.strokeStyle = '#ffd25a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(bx, by, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 7) Oyuncu (Sinan) konum ve bakış oku
    if (!combatState.player.dead) {
      const ch = worldState.character;
      const px = toPxX(ch.x);
      const py = toPxY(ch.z);
      const dirX = Math.sin(ch.yaw);
      const dirY = Math.cos(ch.yaw);
      const angle = Math.atan2(dirY, dirX);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.fillStyle = '#ffd25a';
      ctx.strokeStyle = '#11141a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(6.0, 0);
      ctx.lineTo(-3.8, -3.8);
      ctx.lineTo(-2.0, 0);
      ctx.lineTo(-3.8, 3.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  setVisible(visible);

  return {
    setVisible,
    isVisible,
    render,
  };
}

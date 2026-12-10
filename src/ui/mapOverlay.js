import { roadCenterX, roadHalfWidth } from '../game/levelData.js';

// Hata ayıklama F2 üstten harita görünümü:
// - Duvarlar, bölgeler, etkileşimli nesneler, kontrol noktaları, düşmanlar ve oyuncu yönünü düz 2B planda çizer.

export function createMapOverlay({ canvas, panel, config }) {
  const ctx = canvas ? canvas.getContext('2d') : null;
  let visible = Boolean(config.debug.mapVisibleByDefault);

  // Tüm aktif seviye alanını (Yan Yol x=-1180 .. Savaş Alanı x=+860, Şehir Kapısı z=-1360 .. Güney z=+2080) kaplar
  const VIEW_MIN_X = -1300;
  const VIEW_MAX_X = 960;
  const VIEW_MIN_Z = -1420;
  const VIEW_MAX_Z = 2160;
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

    const pad = 10;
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
      const fc = level.zones.gateForecourt;

      // 1) Bölge zemin poligonları
      ctx.fillStyle = 'rgba(72, 61, 50, 0.72)';
      ctx.fillRect(
        toPxX(bf.x - bf.width * 0.5),
        toPxY(bf.z - bf.depth * 0.5),
        bf.width * scale,
        bf.depth * scale
      );

      // Yan yol & açıklık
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

      // S-kıvrımlı Ana Yol poligonu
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

      // Kamp & Şehir kapısı önü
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

      // Bölge etiketleri
      ctx.fillStyle = 'rgba(232, 226, 213, 0.44)';
      ctx.font = '700 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SAVAŞ ALANI', toPxX(0), toPxY(1560));
      ctx.fillText('KAMP', toPxX(0), toPxY(-200) - 8);
      ctx.fillText('YAN YOL', toPxX(-980), toPxY(265));
      ctx.fillText('KAPI', toPxX(0), toPxY(-1360));
    }

    // 2) Duvarlar ve engeller (worldState.colliders)
    for (let i = 0; i < worldState.colliders.length; i++) {
      const b = worldState.colliders[i];
      if (b.kind === 'gate') ctx.fillStyle = '#adb7c8';
      else if (b.kind === 'wall') ctx.fillStyle = '#7c8496';
      else if (b.kind === 'tent' || b.kind === 'cart' || b.kind === 'hut') ctx.fillStyle = '#8b735a';
      else if (b.kind === 'tree_trunk') ctx.fillStyle = '#6b5744';
      else ctx.fillStyle = '#686e7c';

      ctx.fillRect(
        toPxX(b.minX),
        toPxY(b.minZ),
        Math.max(1.5, b.width * scale),
        Math.max(1.5, b.depth * scale)
      );
    }

    // 3) Etkileşim nesneleri (Kılıç / Sandık)
    for (let i = 0; i < combatState.interactables.length; i++) {
      const it = combatState.interactables[i];
      if (it.consumed) continue;
      const ix = toPxX(it.x);
      const iy = toPxY(it.z);

      ctx.fillStyle = it.type === 'weapon_pickup' ? '#ffe074' : '#e8a246';
      ctx.strokeStyle = '#11141a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(ix, iy, 3.6, 0, Math.PI * 2);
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
      ctx.lineWidth = 1.2;
      ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
      ctx.strokeRect(-3.6, -3.6, 7.2, 7.2);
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
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(ex, ey, e.typeId === 'zombie' ? 3.8 : 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 6) Oyuncu (Sinan) konum ve bakış oku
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
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(6.8, 0);
      ctx.lineTo(-4.4, -4.4);
      ctx.lineTo(-2.4, 0);
      ctx.lineTo(-4.4, 4.4);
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

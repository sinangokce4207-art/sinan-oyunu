// Saf dövüş, yuvarlanma, stamina ve test kuklası mantığı (DOM ve Three.js bağımsız).

function normalizeAngleDelta(angle) {
  let diff = angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function createCombatState(config) {
  const dummies = config.dummies.spawns.map((s) => ({
    id: s.id,
    spawnX: s.x,
    spawnZ: s.z,
    x: s.x,
    z: s.z,
    radius: config.dummies.radius,
    height: config.dummies.height,
    hp: config.dummies.maxHp,
    maxHp: config.dummies.maxHp,
    alive: true,
    respawnTimerMs: 0,
    knockbackVx: 0,
    knockbackVz: 0,
    flashTimerMs: 0,
    wobbleTimerMs: 0,
    wobbleDirX: 0,
    wobbleDirZ: 1,
  }));

  return {
    stamina: {
      current: config.stamina.max,
      max: config.stamina.max,
      regenDelayTimerMs: 0,
    },
    attack: {
      phase: 'idle', // 'idle' | 'windup' | 'active' | 'recovery'
      kind: null,    // 'light' | 'heavy'
      comboIndex: 0,
      phaseElapsedMs: 0,
      phaseDurationMs: 0,
      spec: null,
      hitIds: new Set(),
      bufferedKind: null,
    },
    dodge: {
      active: false,
      elapsedMs: 0,
      invulnerable: false,
      dirX: 0,
      dirZ: -1,
    },
    hitStopTimerMs: 0,
    dummies,
  };
}

function trySpendStamina(stamina, cost, config) {
  if (stamina.current < cost) return false;
  stamina.current = Math.max(0, stamina.current - cost);
  stamina.regenDelayTimerMs = config.stamina.regenDelayMs;
  return true;
}

function applyAimAssist(character, dummies, config) {
  const maxRange = config.combat.assistRange;
  const halfConeRad = (config.combat.assistConeDeg * 0.5 * Math.PI) / 180;
  const fx = Math.sin(character.yaw);
  const fz = Math.cos(character.yaw);

  let bestDummy = null;
  let bestScore = Infinity;

  for (const d of dummies) {
    if (!d.alive) continue;
    const dx = d.x - character.x;
    const dz = d.z - character.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4 || dist > maxRange + d.radius) continue;

    const dot = Math.max(-1, Math.min(1, (dx * fx + dz * fz) / dist));
    const angle = Math.acos(dot);
    if (angle <= halfConeRad && dist < bestScore) {
      bestScore = dist;
      bestDummy = d;
    }
  }

  if (bestDummy) {
    const targetYaw = Math.atan2(bestDummy.x - character.x, bestDummy.z - character.z);
    const delta = normalizeAngleDelta(targetYaw - character.yaw);
    // Hafif yardımcı nişan: hedefe doğru yumuşakça %65 hizalan
    character.yaw += delta * 0.65;
  }
}

function startAttack(combatState, character, kind, comboIndex, config, events) {
  const spec =
    kind === 'heavy'
      ? config.combat.heavyAttack
      : config.combat.lightCombo[comboIndex];

  if (!trySpendStamina(combatState.stamina, spec.staminaCost, config)) {
    return false;
  }

  applyAimAssist(character, combatState.dummies, config);

  const atk = combatState.attack;
  atk.phase = 'windup';
  atk.kind = kind;
  atk.comboIndex = comboIndex;
  atk.phaseElapsedMs = 0;
  atk.phaseDurationMs = spec.windupMs;
  atk.spec = spec;
  atk.hitIds.clear();
  atk.bufferedKind = null;

  events.swings.push({ kind, comboIndex });
  return true;
}

function startDodge(combatState, character, inputMove, config, events) {
  if (combatState.dodge.active) return false;
  if (combatState.attack.phase !== 'idle') return false;
  if (!trySpendStamina(combatState.stamina, config.dodge.staminaCost, config)) {
    return false;
  }

  let dx = inputMove.x || 0;
  let dz = -(inputMove.y || 0);
  const mag = Math.hypot(dx, dz);
  if (mag > 0.1) {
    dx /= mag;
    dz /= mag;
    character.yaw = Math.atan2(dx, dz);
  } else {
    dx = Math.sin(character.yaw);
    dz = Math.cos(character.yaw);
  }

  combatState.dodge.active = true;
  combatState.dodge.elapsedMs = 0;
  combatState.dodge.invulnerable = true;
  combatState.dodge.dirX = dx;
  combatState.dodge.dirZ = dz;
  events.dodged = true;
  return true;
}

export function stepCombat(combatState, character, actions, inputMove, rawDt, config) {
  const events = {
    swings: [],
    hits: [],
    dodged: false,
  };

  const rawDtMs = rawDt * 1000;

  // Vuruş duraksaması (hit-stop) aktifse oyun zamanını yavaşlat/dondur
  let effectiveDt = rawDt;
  if (combatState.hitStopTimerMs > 0) {
    combatState.hitStopTimerMs = Math.max(0, combatState.hitStopTimerMs - rawDtMs);
    effectiveDt = rawDt * config.combat.hitStop.timeScale;
  }

  const dtMs = effectiveDt * 1000;

  // Stamina yenilenmesi
  const stam = combatState.stamina;
  if (stam.regenDelayTimerMs > 0) {
    stam.regenDelayTimerMs = Math.max(0, stam.regenDelayTimerMs - dtMs);
  } else if (stam.current < stam.max) {
    stam.current = Math.min(stam.max, stam.current + config.stamina.regenPerSec * effectiveDt);
  }

  // Yuvarlanma güncellemesi
  const dodge = combatState.dodge;
  if (dodge.active) {
    dodge.elapsedMs += dtMs;
    dodge.invulnerable = dodge.elapsedMs < config.dodge.invulnerableMs;
    if (dodge.elapsedMs >= config.dodge.durationMs) {
      dodge.active = false;
      dodge.invulnerable = false;
    }
  }

  // Girdi işleme: Yuvarlanma > Saldırı > Girdi Tamponu
  if (actions.dodgePressed) {
    startDodge(combatState, character, inputMove, config, events);
  }

  const atk = combatState.attack;
  if (!dodge.active) {
    if (atk.phase === 'idle') {
      if (actions.heavyPressed) {
        startAttack(combatState, character, 'heavy', 0, config, events);
      } else if (actions.lightPressed) {
        startAttack(combatState, character, 'light', 0, config, events);
      }
    } else if (atk.phase === 'recovery') {
      const remainingMs = atk.phaseDurationMs - atk.phaseElapsedMs;
      if (remainingMs <= config.combat.inputBufferMs) {
        if (actions.heavyPressed) {
          atk.bufferedKind = 'heavy';
        } else if (actions.lightPressed) {
          atk.bufferedKind = 'light';
        }
      }
    }
  }

  // Saldırı evreleri (hazırlık -> aktif -> toparlanma)
  if (atk.phase !== 'idle') {
    atk.phaseElapsedMs += dtMs;

    if (atk.phase === 'windup' && atk.phaseElapsedMs >= atk.phaseDurationMs) {
      atk.phase = 'active';
      atk.phaseElapsedMs -= atk.phaseDurationMs;
      atk.phaseDurationMs = atk.spec.activeMs;
    }

    if (atk.phase === 'active') {
      // Yay şeklinde vuruş alanı kontrolü
      const spec = atk.spec;
      const halfArcRad = (spec.arcDeg * 0.5 * Math.PI) / 180;
      const fx = Math.sin(character.yaw);
      const fz = Math.cos(character.yaw);

      for (const d of combatState.dummies) {
        if (!d.alive || atk.hitIds.has(d.id)) continue;

        const dx = d.x - character.x;
        const dz = d.z - character.z;
        const dist = Math.hypot(dx, dz);
        if (dist > spec.range + d.radius) continue;

        let inArc = true;
        if (dist > 1e-4) {
          const dot = Math.max(-1, Math.min(1, (dx * fx + dz * fz) / dist));
          inArc = Math.acos(dot) <= halfArcRad;
        }

        if (inArc) {
          atk.hitIds.add(d.id);
          d.hp = Math.max(0, d.hp - spec.damage);
          d.flashTimerMs = 130;
          d.wobbleTimerMs = 320;

          const nx = dist > 1e-4 ? dx / dist : fx;
          const nz = dist > 1e-4 ? dz / dist : fz;
          d.wobbleDirX = nx;
          d.wobbleDirZ = nz;
          d.knockbackVx = nx * spec.knockback * 4.5;
          d.knockbackVz = nz * spec.knockback * 4.5;

          if (d.hp <= 0) {
            d.alive = false;
            d.respawnTimerMs = config.dummies.respawnMs;
          }

          // Vuruş duraksaması (hit-stop)
          combatState.hitStopTimerMs =
            atk.kind === 'heavy'
              ? config.combat.hitStop.heavyMs
              : config.combat.hitStop.lightMs;

          events.hits.push({
            dummyId: d.id,
            x: d.x,
            y: d.height * 0.85,
            z: d.z,
            damage: spec.damage,
            kind: atk.kind,
          });
        }
      }

      if (atk.phaseElapsedMs >= atk.phaseDurationMs) {
        atk.phase = 'recovery';
        atk.phaseElapsedMs -= atk.phaseDurationMs;
        atk.phaseDurationMs = atk.spec.recoveryMs;
      }
    }

    if (atk.phase === 'recovery' && atk.phaseElapsedMs >= atk.phaseDurationMs) {
      const buffered = atk.bufferedKind;
      const prevKind = atk.kind;
      const prevCombo = atk.comboIndex;
      atk.phase = 'idle';
      atk.kind = null;
      atk.spec = null;
      atk.bufferedKind = null;

      if (buffered === 'heavy') {
        startAttack(combatState, character, 'heavy', 0, config, events);
      } else if (buffered === 'light') {
        const nextCombo = prevKind === 'light' ? (prevCombo + 1) % config.combat.lightCombo.length : 0;
        startAttack(combatState, character, 'light', nextCombo, config, events);
      }
    }
  }

  // Test kuklalarının geri itme, parlama, sallanma ve yeniden doğma güncellemesi
  const kbDecay = Math.exp(-config.dummies.knockbackDecay * effectiveDt);
  for (const d of combatState.dummies) {
    if (d.flashTimerMs > 0) d.flashTimerMs = Math.max(0, d.flashTimerMs - rawDtMs);
    if (d.wobbleTimerMs > 0) d.wobbleTimerMs = Math.max(0, d.wobbleTimerMs - rawDtMs);

    if (d.alive) {
      d.x += d.knockbackVx * effectiveDt;
      d.z += d.knockbackVz * effectiveDt;
      d.knockbackVx *= kbDecay;
      d.knockbackVz *= kbDecay;
    } else {
      d.respawnTimerMs -= rawDtMs;
      if (d.respawnTimerMs <= 0) {
        d.alive = true;
        d.hp = d.maxHp;
        d.x = d.spawnX;
        d.z = d.spawnZ;
        d.knockbackVx = 0;
        d.knockbackVz = 0;
        d.flashTimerMs = 0;
        d.wobbleTimerMs = 0;
      }
    }
  }

  return {
    effectiveDt,
    events,
  };
}

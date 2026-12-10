// Genel etkileşim sistemi:
// Yeni bir etkileşimli nesne tipi eklemek için INTERACTABLE_TYPES tablosuna yeni bir satır eklemek yeterlidir.

export const INTERACTABLE_TYPES = Object.freeze({
  weapon_pickup: Object.freeze({
    id: 'weapon_pickup',
    defaultLabel: 'Al',
    defaultRadius: 26,
    repeatable: false,
    onInteract(item, ctx) {
      ctx.combatState.player.hasWeapon = true;
      item.consumed = true;
      const spawnedEnemies =
        item.triggerGroup && ctx.triggerDormantFn
          ? ctx.triggerDormantFn(ctx.combatState.enemies, item.triggerGroup, ctx.config)
          : [];
      return {
        success: true,
        kind: 'weapon_pickup',
        itemId: item.id,
        toast: item.message || 'Kılıç alındı',
        toastVariant: 'pickup',
        sound: 'pickup',
        spawnedEnemies,
      };
    },
  }),

  chest: Object.freeze({
    id: 'chest',
    defaultLabel: 'Aç',
    defaultRadius: 26,
    repeatable: false,
    onInteract(item) {
      item.opened = true;
      item.consumed = true;
      return {
        success: true,
        kind: 'chest',
        itemId: item.id,
        toast: item.message || 'Sandık boş (test)',
        toastVariant: 'interact',
        sound: 'chest',
        spawnedEnemies: [],
      };
    },
  }),

  lever: Object.freeze({
    id: 'lever',
    defaultLabel: 'Kolu Çek',
    defaultRadius: 24,
    repeatable: true,
    onInteract(item) {
      item.toggled = !item.toggled;
      return {
        success: true,
        kind: 'lever',
        itemId: item.id,
        toggled: item.toggled,
        toast: item.toggled ? (item.onMessage || 'Kol açıldı') : (item.offMessage || 'Kol kapatıldı'),
        toastVariant: 'interact',
        sound: 'interact',
        spawnedEnemies: [],
      };
    },
  }),
});

export function createInteractablesState(levelData) {
  const list = levelData?.interactables || [];
  return list.map((def) => {
    const spec = INTERACTABLE_TYPES[def.type];
    if (!spec) {
      throw new Error(`Bilinmeyen etkileşim nesne tipi: ${def.type}`);
    }
    return {
      id: def.id,
      type: spec.id,
      spec,
      x: def.x,
      z: def.z,
      radius: def.radius ?? spec.defaultRadius,
      promptY: def.promptY ?? 12,
      label: def.label || spec.defaultLabel,
      message: def.message || '',
      onMessage: def.onMessage || '',
      offMessage: def.offMessage || '',
      triggerGroup: def.triggerGroup || null,
      consumed: false,
      opened: false,
      toggled: false,
      openProgress: 0,
    };
  });
}

export function findNearestInteractable(char, interactables) {
  if (!interactables || interactables.length === 0) return null;

  let best = null;
  let bestDistSq = Infinity;

  for (let i = 0; i < interactables.length; i++) {
    const item = interactables[i];
    if (item.consumed) continue;

    const dx = item.x - char.x;
    const dz = item.z - char.z;
    const r = item.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq <= r * r && distSq < bestDistSq) {
      bestDistSq = distSq;
      best = item;
    }
  }

  return best;
}

export function performInteraction(combatState, worldState, config, triggerDormantFn) {
  if (combatState.player.dead) return null;

  const target = findNearestInteractable(worldState.character, combatState.interactables);
  if (!target) return null;

  return target.spec.onInteract(target, {
    combatState,
    worldState,
    config,
    triggerDormantFn,
  });
}

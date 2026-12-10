import { CONFIG } from './config.js';
import { createWorldState, stepWorld } from './game/worldLogic.js';
import { createCombatState, stepCombat } from './game/combatLogic.js';
import { createSoundEngine } from './audio/soundEngine.js';
import { createInputManager } from './input/inputManager.js';
import { createCameraController } from './render/cameraController.js';
import { createSceneRenderer } from './render/sceneRenderer.js';
import { createHud } from './ui/hud.js';

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const worldState = createWorldState(CONFIG);
  const combatState = createCombatState(CONFIG);
  const sound = createSoundEngine();

  const initialWidth = Math.max(1, window.innerWidth);
  const initialHeight = Math.max(1, window.innerHeight);

  const cameraController = createCameraController(CONFIG, initialWidth / initialHeight);
  const sceneRenderer = createSceneRenderer(canvas, CONFIG, worldState, combatState);

  let hud = null;

  function handleToggleCameraAngle() {
    const nextAngle = cameraController.toggleAngle();
    hud?.setCameraAngle(nextAngle);
    return nextAngle;
  }

  hud = createHud({
    config: CONFIG,
    initialAngleDeg: cameraController.getState().targetAngleDeg,
    onToggleCameraAngle: handleToggleCameraAngle,
  });

  const input = createInputManager({
    canvas,
    config: CONFIG,
    onToggleCameraAngle: handleToggleCameraAngle,
    onZoomDelta: (delta) => cameraController.adjustZoom(delta),
    actionButtons: {
      attack: document.getElementById('btn-attack'),
      heavy: document.getElementById('btn-heavy'),
      dodge: document.getElementById('btn-dodge'),
    },
  });

  function onResize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    cameraController.resize(w, h);
    sceneRenderer.resize(w, h);
  }

  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  // Mobil PWA tam ekran modunda mümkünse yatay yönlendirmeyi kilitle (desteklemeyen tarayıcılarda sessizce geç).
  function tryLockLandscape() {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      screen.orientation.lock('landscape').catch(() => {});
    }
  }
  window.addEventListener('pointerdown', tryLockLandscape, { once: true, passive: true });

  // Salt okunur durum denetimi (test ve doğrulama kolaylığı için)
  Object.defineProperty(window, '__GAME_STATE__', {
    configurable: true,
    get() {
      const cam = cameraController.getState();
      const fpsInfo = hud.getFpsState();
      return {
        character: {
          x: worldState.character.x,
          z: worldState.character.z,
          yaw: worldState.character.yaw,
          radius: worldState.character.radius,
          height: worldState.character.height,
          speed: worldState.character.speed,
        },
        combat: {
          stamina: combatState.stamina.current,
          attackPhase: combatState.attack.phase,
          attackKind: combatState.attack.kind,
          comboIndex: combatState.attack.comboIndex,
          dodging: combatState.dodge.active,
          invulnerable: combatState.dodge.invulnerable,
          dummies: combatState.dummies.map((d) => ({
            id: d.id,
            hp: d.hp,
            alive: d.alive,
            x: d.x,
            z: d.z,
          })),
        },
        camera: cam,
        world: {
          width: CONFIG.world.width,
          depth: CONFIG.world.depth,
          colliderCount: worldState.colliders.length,
        },
        fps: fpsInfo,
      };
    },
  });

  let lastTimeMs = performance.now();

  function frame(nowMs) {
    const rawDt = Math.min(Math.max((nowMs - lastTimeMs) / 1000, 0), 0.05);
    lastTimeMs = nowMs;

    const moveVector = input.getMoveVector();
    const actions = input.consumeActionInputs();

    const { effectiveDt, events } = stepCombat(
      combatState,
      worldState.character,
      actions,
      moveVector,
      rawDt,
      CONFIG
    );

    stepWorld(worldState, moveVector, effectiveDt, CONFIG, combatState);
    cameraController.update(worldState.character.x, worldState.character.z, rawDt);

    if (events.dodged) {
      sound.playDodge();
    }
    for (const swing of events.swings) {
      sound.playSwing(swing.kind === 'heavy');
    }
    if (events.hits.length > 0) {
      const hasHeavy = events.hits.some((h) => h.kind === 'heavy');
      sound.playHit(hasHeavy);
      cameraController.addShake(
        hasHeavy
          ? CONFIG.combat.cameraShake.heavyIntensity
          : CONFIG.combat.cameraShake.lightIntensity
      );
      hud.spawnDamageNumbers(events.hits, cameraController.camera);
    }

    sceneRenderer.render(cameraController.camera, worldState.character, combatState);

    hud.updateFps(nowMs);
    hud.updateJoystick(input.getJoystickVisualState());
    hud.updateStamina(combatState.stamina);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './', updateViaCache: 'none' })
        .catch((err) => {
          console.warn('Service Worker kaydı başarısız:', err);
        });
    });
  }
}

bootstrap();

import { CONFIG } from './config.js';
import { createSoundEngine } from './audio/soundEngine.js';
import {
  createCombatState,
  getLockedEnemy,
  queueCombatAction,
  stepCombat,
  switchLockTarget,
  toggleLockOn,
  tryInteract,
} from './game/combatLogic.js';
import { createWorldState, stepWorld } from './game/worldLogic.js';
import { createInputManager } from './input/inputManager.js';
import { createCameraController } from './render/cameraController.js';
import {
  createSceneRenderer,
  projectWorldToScreen,
} from './render/sceneRenderer.js';
import { createHud } from './ui/hud.js';
import { createMapOverlay } from './ui/mapOverlay.js';

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const worldState = createWorldState(CONFIG);
  const combatState = createCombatState(CONFIG);
  const soundEngine = createSoundEngine(CONFIG);

  let viewWidth = Math.max(1, window.innerWidth);
  let viewHeight = Math.max(1, window.innerHeight);
  let debugMode = Boolean(CONFIG.debug.enabledByDefault);

  const cameraController = createCameraController(CONFIG, viewWidth / viewHeight);
  const sceneRenderer = createSceneRenderer(canvas, CONFIG, worldState, combatState);

  const mapOverlay = createMapOverlay({
    canvas: document.getElementById('debug-map-canvas'),
    panel: document.getElementById('debug-map-panel'),
    config: CONFIG,
  });

  let hud = null;

  function handleToggleCameraAngle() {
    const nextAngle = cameraController.toggleAngle();
    hud?.setCameraAngle(nextAngle);
    return nextAngle;
  }

  function handleToggleDebug() {
    debugMode = !debugMode;
    hud?.setDebugMode(debugMode);
    return debugMode;
  }

  function handleToggleMap() {
    const next = mapOverlay.setVisible(!mapOverlay.isVisible());
    hud?.setMapMode(next);
    return next;
  }

  function handleUserGesture() {
    soundEngine.unlock();
  }

  function handleCombatAction(actionType) {
    soundEngine.unlock();
    queueCombatAction(combatState, actionType, CONFIG);
  }

  function handleInteract() {
    soundEngine.unlock();
    const res = tryInteract(combatState, worldState, CONFIG);
    if (!res) return null;

    if (res.sound === 'pickup') soundEngine.playPickup();
    else if (res.sound === 'chest') soundEngine.playChestOpen();
    else soundEngine.playInteract();

    if (res.toast) {
      hud?.showToast(res.toast, res.toastVariant || 'interact', 1.8);
    }

    if (res.spawnedEnemies && res.spawnedEnemies.length > 0) {
      soundEngine.playAmbushRise();
      for (let i = 0; i < res.spawnedEnemies.length; i++) {
        const sk = res.spawnedEnemies[i];
        sceneRenderer.vfx.spawnDefeatBurst({
          x: sk.x,
          y: 2,
          z: sk.z,
          isEnemy: true,
        });
      }
    }

    return res;
  }

  function handleToggleLockOn() {
    soundEngine.unlock();
    const res = toggleLockOn(combatState, worldState, CONFIG);
    if (res.action === 'locked') {
      soundEngine.playLockOn('lock');
    } else if (res.action === 'cleared') {
      soundEngine.playLockOn('clear');
    } else {
      hud?.showToast('Yakında düşman yok', 'lock', 0.9);
    }
    return res;
  }

  function handleSwitchLockTarget() {
    soundEngine.unlock();
    const res = switchLockTarget(combatState, worldState, CONFIG);
    if (res.action === 'switched' || res.action === 'locked') {
      soundEngine.playLockOn('switch');
    }
    return res;
  }

  hud = createHud({
    config: CONFIG,
    initialAngleDeg: cameraController.getState().targetAngleDeg,
    initialDebugMode: debugMode,
    initialMapVisible: mapOverlay.isVisible(),
    onToggleCameraAngle: handleToggleCameraAngle,
    onToggleDebug: handleToggleDebug,
    onToggleMap: handleToggleMap,
    onCombatAction: handleCombatAction,
    onInteract: handleInteract,
    onToggleLockOn: handleToggleLockOn,
    onSwitchLockTarget: handleSwitchLockTarget,
    onUserGesture: handleUserGesture,
  });

  const input = createInputManager({
    canvas,
    config: CONFIG,
    onToggleCameraAngle: handleToggleCameraAngle,
    onToggleDebug: handleToggleDebug,
    onToggleMap: handleToggleMap,
    onZoomDelta: (delta) => cameraController.adjustZoom(delta),
    onCombatAction: handleCombatAction,
    onInteract: handleInteract,
    onToggleLockOn: handleToggleLockOn,
    onSwitchLockTarget: handleSwitchLockTarget,
    onUserGesture: handleUserGesture,
  });

  function onResize() {
    viewWidth = Math.max(1, window.innerWidth);
    viewHeight = Math.max(1, window.innerHeight);
    cameraController.resize(viewWidth, viewHeight);
    sceneRenderer.resize(viewWidth, viewHeight);
  }

  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  // Mobil PWA tam ekran modunda mümkünse yatay yönlendirmeyi kilitle.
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
        debugMode,
        mapVisible: mapOverlay.isVisible(),
        occludedCount: sceneRenderer.getOccludedCount(),
        character: {
          x: worldState.character.x,
          z: worldState.character.z,
          yaw: worldState.character.yaw,
          radius: worldState.character.radius,
          height: worldState.character.height,
          speed: worldState.character.speed,
        },
        player: {
          hp: combatState.player.hp,
          maxHp: combatState.player.maxHp,
          hasWeapon: combatState.player.hasWeapon,
          dead: combatState.player.dead,
          activeCheckpoint: combatState.activeCheckpoint,
        },
        camera: cam,
        world: {
          width: CONFIG.world.width,
          depth: CONFIG.world.depth,
          playableBounds: worldState.playableBounds,
          colliderCount: worldState.colliders.length,
        },
        combat: {
          stamina: combatState.stamina.current,
          actionType: combatState.action.type,
          actionPhase: combatState.action.phase,
          comboIndex: combatState.action.comboIndex,
          isInvulnerable: combatState.action.isInvulnerable,
          hitStopTimer: combatState.hitStopTimer,
        },
        lockOn: {
          targetId: combatState.lockOn.targetId,
        },
        nearestInteractableId: combatState.nearestInteractableId,
        interactables: combatState.interactables.map((it) => ({
          id: it.id,
          type: it.type,
          x: it.x,
          z: it.z,
          consumed: it.consumed,
          opened: it.opened,
        })),
        dummies: combatState.dummies.map((d) => ({
          id: d.id,
          x: d.x,
          z: d.z,
          hp: d.hp,
          alive: d.alive,
          respawnTimer: d.respawnTimer,
        })),
        enemies: combatState.enemies.map((e) => ({
          id: e.id,
          typeId: e.typeId,
          name: e.name,
          x: e.x,
          z: e.z,
          hp: e.hp,
          alive: e.alive,
          sleeping: e.sleeping,
          hasShield: e.hasShield,
          shieldBroken: e.shieldBroken,
          hasAttackToken: e.hasAttackToken,
          comboHitIndex: e.comboHitIndex,
          emergeProgress: e.emergeProgress,
          state: e.state,
          hasTakenDamage: e.hasTakenDamage,
        })),
        fps: fpsInfo,
      };
    },
  });

  function projectToView(x, y, z, out) {
    return projectWorldToScreen(x, y, z, cameraController.camera, viewWidth, viewHeight, out);
  }

  let lastTimeMs = performance.now();

  function frame(nowMs) {
    const rawDt = Math.min(Math.max((nowMs - lastTimeMs) / 1000, 0), 0.05);
    lastTimeMs = nowMs;

    // Kılıç alındıysa ve saldırı butonu/sol tık basılıysa hafif saldırıya devam et
    const lightHeld = input.isLightAttackHeld() || hud.isLightButtonHeld();
    if (
      lightHeld &&
      combatState.player.hasWeapon &&
      !combatState.player.dead &&
      combatState.action.type !== 'roll' &&
      !combatState.bufferedAction &&
      combatState.stamina.current >= CONFIG.combat.light.staminaCost
    ) {
      if (combatState.action.type === 'idle') {
        queueCombatAction(combatState, 'light', CONFIG);
      } else if (combatState.action.type === 'light' && combatState.action.phase === 'recovery') {
        const remainingRec = CONFIG.combat.light.recoveryMs / 1000 - combatState.action.phaseElapsed;
        if (remainingRec <= CONFIG.combat.inputBufferMs / 1000) {
          queueCombatAction(combatState, 'light', CONFIG);
        }
      }
    }

    const moveVector = input.getMoveVector();
    const { simDt, motionOptions, events } = stepCombat(
      combatState,
      worldState,
      moveVector,
      rawDt,
      CONFIG
    );

    stepWorld(worldState, moveVector, simDt, CONFIG, motionOptions);

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'windup') {
        if (ev.attackType === 'heavy') {
          soundEngine.playHeavyCharge();
        }
      } else if (ev.type === 'swing') {
        soundEngine.playSwing(ev.attackType === 'heavy', ev.comboIndex);
        if (ev.attackType === 'heavy') {
          const shakeCfg = CONFIG.combat.cameraShake;
          const yaw = worldState.character.yaw;
          cameraController.addShake(
            shakeCfg.heavySwingKickIntensity,
            shakeCfg.heavySwingKickDurationMs,
            Math.sin(yaw),
            Math.cos(yaw)
          );
        }
      } else if (ev.type === 'hit') {
        if (ev.blocked) {
          soundEngine.playShieldBlock();
          cameraController.addShake(0.95, 95, ev.dirX, ev.dirZ);
          sceneRenderer.vfx.spawnShieldBlock({
            x: ev.x,
            y: ev.y,
            z: ev.z,
            dirX: ev.dirX,
            dirZ: ev.dirZ,
          });
          hud.spawnDamageNumber(ev.x, ev.y + 2.4, ev.z, ev.damage, 'blocked');
        } else if (ev.shieldBroken) {
          soundEngine.playShieldBreak();
          cameraController.addShake(5.8, 260, ev.dirX, ev.dirZ);
          sceneRenderer.vfx.spawnShieldBreak({
            x: ev.x,
            y: ev.y,
            z: ev.z,
            dirX: ev.dirX,
            dirZ: ev.dirZ,
          });
          hud.spawnDamageNumber(ev.x, ev.y + 2.6, ev.z, ev.damage, 'shieldBreak');
          hud.showToast('KALKAN KIRILDI!', 'shield-break', 1.25);
        } else {
          soundEngine.playHit(ev.isHeavy, ev.isFinisher);
          const shakeCfg = CONFIG.combat.cameraShake;
          const shakeIntensity = ev.isHeavy
            ? shakeCfg.heavyIntensity
            : (ev.isFinisher ? shakeCfg.finisherIntensity : shakeCfg.lightIntensity);
          const shakeDur = ev.isHeavy
            ? shakeCfg.heavyDurationMs
            : (ev.isFinisher ? shakeCfg.finisherDurationMs : shakeCfg.lightDurationMs);
          cameraController.addShake(shakeIntensity, shakeDur, ev.dirX, ev.dirZ);

          sceneRenderer.vfx.spawnHitSparks({
            x: ev.x,
            y: ev.y,
            z: ev.z,
            dirX: ev.dirX,
            dirZ: ev.dirZ,
            isHeavy: ev.isHeavy,
            isFinisher: ev.isFinisher,
          });
          hud.spawnDamageNumber(
            ev.x,
            ev.y + 2.4,
            ev.z,
            ev.damage,
            ev.isHeavy || ev.isFinisher ? 'heavy' : 'normal'
          );
        }
      } else if (ev.type === 'dummyDefeated' || ev.type === 'enemyDefeated') {
        soundEngine.playDummyDefeat();
        sceneRenderer.vfx.spawnDefeatBurst({
          x: ev.x,
          y: ev.y || 10,
          z: ev.z,
          isEnemy: ev.type === 'enemyDefeated',
        });
      } else if (ev.type === 'roll') {
        soundEngine.playRoll();
        sceneRenderer.vfx.spawnRollDust({
          x: ev.x ?? worldState.character.x,
          z: ev.z ?? worldState.character.z,
          dirX: ev.dirX ?? Math.sin(worldState.character.yaw),
          dirZ: ev.dirZ ?? Math.cos(worldState.character.yaw),
        });
      } else if (ev.type === 'staminaEmpty') {
        soundEngine.playStaminaEmpty();
      } else if (ev.type === 'enemySwing') {
        soundEngine.playEnemySwing();
      } else if (ev.type === 'enemyEvaded') {
        soundEngine.playEvade();
        sceneRenderer.vfx.spawnEvadeRing({
          x: worldState.character.x,
          z: worldState.character.z,
        });
        hud.showToast('SIYRILDI', 'evade', 1.0);
      } else if (ev.type === 'playerHit') {
        soundEngine.playPlayerHurt();
        const ph = CONFIG.combat.playerHealth;
        cameraController.addShake(ph.hitShakeIntensity, ph.hitShakeDurationMs, ev.dirX, ev.dirZ);
      } else if (ev.type === 'playerDied') {
        soundEngine.playPlayerDeath();
      } else if (ev.type === 'playerRespawned') {
        cameraController.snapTo(ev.x, ev.z);
      } else if (ev.type === 'checkpointActivated') {
        soundEngine.playCheckpoint();
        hud.showToast('Kontrol Noktası Kaydedildi', 'checkpoint', 1.5);
      } else if (ev.type === 'lockSwitched') {
        soundEngine.playLockOn('switch');
      } else if (ev.type === 'lockCleared') {
        soundEngine.playLockOn('clear');
      }
    }

    // Odaklanılan düşmana doğru hafif kamera kayması
    let camTargetX = worldState.character.x;
    let camTargetZ = worldState.character.z;
    const lockedEnemy = getLockedEnemy(combatState);
    if (lockedEnemy) {
      const lockCfg = CONFIG.combat.lockOn;
      let leadX = (lockedEnemy.x - camTargetX) * lockCfg.cameraLeadStrength;
      let leadZ = (lockedEnemy.z - camTargetZ) * lockCfg.cameraLeadStrength;
      const leadLen = Math.hypot(leadX, leadZ);
      if (leadLen > lockCfg.cameraMaxLead && leadLen > 1e-4) {
        const s = lockCfg.cameraMaxLead / leadLen;
        leadX *= s;
        leadZ *= s;
      }
      camTargetX += leadX;
      camTargetZ += leadZ;
    }

    cameraController.update(camTargetX, camTargetZ, simDt, rawDt);
    sceneRenderer.render(cameraController.camera, worldState.character, combatState, debugMode, simDt, rawDt);

    hud.updateFps(nowMs);
    hud.updateJoystick(input.getJoystickVisualState());
    hud.updatePlayerHealth(combatState.player, CONFIG, rawDt);
    hud.updateStamina(combatState.stamina, combatState, CONFIG, rawDt);
    hud.updateComboDots(combatState, rawDt);
    hud.updateWorldOverlay(
      combatState.dummies,
      combatState.enemies,
      debugMode,
      projectToView,
      viewWidth,
      viewHeight,
      rawDt,
      combatState.lockOn.targetId,
      combatState.interactables,
      combatState.nearestInteractableId
    );
    mapOverlay.render(worldState, combatState);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloading = false;

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && !reloading) {
          reloading = true;
          window.location.reload();
        }
      });

      navigator.serviceWorker
        .register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch((err) => {
          console.warn('Service Worker kaydı başarısız:', err);
        });
    });
  }
}

bootstrap();

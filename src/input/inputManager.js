// Girdi yönetimi: dokunmatik çoklu dokunuş sanal joystick, iki parmakla yakınlaştırma,
// klavye (WASD / ok tuşları / C) ve fare tekerleği yakınlaştırmasını yönetir.

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

export function createInputManager({
  canvas,
  config,
  onToggleCameraAngle,
  onToggleDebug,
  onToggleMap,
  onZoomDelta,
  onCombatAction,
  onInteract,
  onToggleLockOn,
  onSwitchLockTarget,
  onUserGesture,
}) {
  const keys = new Set();
  let leftMouseHeld = false;

  // Dokunma durumları: pointerId -> { x, y, startX, startY }
  const activeTouches = new Map();

  const joystick = {
    pointerId: null,
    active: false,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
    moveX: 0,
    moveY: 0,
    magnitude: 0,
  };

  let pinchIds = null;
  let lastPinchDist = 0;
  let pendingPinchStartDist = 0;

  function resetJoystick() {
    joystick.pointerId = null;
    joystick.active = false;
    joystick.moveX = 0;
    joystick.moveY = 0;
    joystick.magnitude = 0;
  }

  function updateJoystickFromPointer(clientX, clientY) {
    const maxR = config.controls.joystickMaxRadius;
    const deadzone = config.controls.joystickDeadzone;

    const dx = clientX - joystick.originX;
    const dy = clientY - joystick.originY;
    const dist = Math.hypot(dx, dy);

    const clampedDist = Math.min(dist, maxR);
    const scale = dist > 1e-4 ? clampedDist / dist : 0;
    const clampedDx = dx * scale;
    const clampedDy = dy * scale;

    joystick.knobX = joystick.originX + clampedDx;
    joystick.knobY = joystick.originY + clampedDy;

    const rawMag = clampedDist / maxR;
    if (rawMag <= deadzone) {
      joystick.moveX = 0;
      joystick.moveY = 0;
      joystick.magnitude = 0;
      return;
    }

    const rescaled = (rawMag - deadzone) / (1 - deadzone);
    const dirX = dist > 1e-4 ? dx / dist : 0;
    const dirY = dist > 1e-4 ? dy / dist : 0;

    joystick.moveX = dirX * rescaled;
    // Ekran yukarı (-clientY) = +Y hareket yönü (kameranın baktığı yön)
    joystick.moveY = -dirY * rescaled;
    joystick.magnitude = rescaled;
  }

  function getTouchPairDistance(idA, idB) {
    const a = activeTouches.get(idA);
    const b = activeTouches.get(idB);
    if (!a || !b) return 0;
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function beginPinch(idA, idB) {
    pinchIds = [idA, idB];
    lastPinchDist = getTouchPairDistance(idA, idB);
  }

  function tryStartTwoFingerPinchForExtraTouches() {
    if (pinchIds) return;
    const nonJoystickIds = [];
    for (const id of activeTouches.keys()) {
      if (id !== joystick.pointerId) {
        nonJoystickIds.push(id);
      }
    }
    if (nonJoystickIds.length >= 2) {
      beginPinch(nonJoystickIds[0], nonJoystickIds[1]);
    }
  }

  function isTouchLikePointer(event) {
    return event.pointerType === 'touch' || event.pointerType === 'pen';
  }

  function onPointerDown(event) {
    onUserGesture?.();

    if (event.pointerType === 'mouse') {
      if (event.target && event.target.closest && event.target.closest('[data-ui="true"]')) {
        return;
      }
      if (event.button === 0) {
        leftMouseHeld = true;
        onCombatAction?.('light');
      } else if (event.button === 1) {
        event.preventDefault();
        onToggleLockOn?.();
      } else if (event.button === 2) {
        event.preventDefault();
        onCombatAction?.('heavy');
      }
      return;
    }

    if (!isTouchLikePointer(event)) return;
    if (event.target && event.target.closest && event.target.closest('[data-ui="true"]')) {
      return;
    }

    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Bazı tarayıcılar sentetik pointer event'lerde capture fırlatabilir; görmezden gel.
    }

    activeTouches.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
    });

    if (activeTouches.size === 1) {
      const zoneLimitX = window.innerWidth * config.controls.joystickZoneRatio;
      if (event.clientX <= zoneLimitX) {
        joystick.pointerId = event.pointerId;
        joystick.active = true;
        joystick.originX = event.clientX;
        joystick.originY = event.clientY;
        joystick.knobX = event.clientX;
        joystick.knobY = event.clientY;
        joystick.moveX = 0;
        joystick.moveY = 0;
        joystick.magnitude = 0;
      }
      return;
    }

    if (activeTouches.size === 2) {
      const ids = Array.from(activeTouches.keys());
      if (joystick.pointerId === null) {
        beginPinch(ids[0], ids[1]);
      } else {
        // İlk parmak solda hafifçe dokunduysa iki parmak pinch niyeti olabilir; başlangıç mesafesini kaydet.
        pendingPinchStartDist = getTouchPairDistance(ids[0], ids[1]);
      }
      return;
    }

    // 3+ parmak (ör. sol başparmak joystick'teyken sağ iki parmakla yakınlaştırma)
    tryStartTwoFingerPinchForExtraTouches();
  }

  function onPointerMove(event) {
    if (!isTouchLikePointer(event)) return;
    const tracked = activeTouches.get(event.pointerId);
    if (!tracked) return;

    event.preventDefault();
    tracked.x = event.clientX;
    tracked.y = event.clientY;

    if (pinchIds) {
      const [idA, idB] = pinchIds;
      if (activeTouches.has(idA) && activeTouches.has(idB)) {
        const dist = getTouchPairDistance(idA, idB);
        const deltaDist = lastPinchDist - dist;
        if (Math.abs(deltaDist) > 0.01 && onZoomDelta) {
          onZoomDelta(deltaDist * config.camera.zoom.pinchSensitivity);
        }
        lastPinchDist = dist;
      }
    } else if (activeTouches.size === 2 && joystick.pointerId !== null) {
      const ids = Array.from(activeTouches.keys());
      const otherId = ids[0] === joystick.pointerId ? ids[1] : ids[0];
      const other = activeTouches.get(otherId);
      const otherMove = other ? Math.hypot(other.x - other.startX, other.y - other.startY) : 0;
      const distChange = Math.abs(getTouchPairDistance(ids[0], ids[1]) - pendingPinchStartDist);

      if (joystick.magnitude < 0.28 && (otherMove >= config.controls.pinchDragThresholdPx || distChange >= config.controls.pinchDragThresholdPx)) {
        resetJoystick();
        beginPinch(ids[0], ids[1]);
      }
    }

    if (event.pointerId === joystick.pointerId) {
      updateJoystickFromPointer(event.clientX, event.clientY);
    }
  }

  function onPointerEnd(event) {
    if (event.pointerType === 'mouse') {
      if (event.button === 0) {
        leftMouseHeld = false;
      }
      return;
    }

    if (!isTouchLikePointer(event)) return;
    if (!activeTouches.has(event.pointerId)) return;

    activeTouches.delete(event.pointerId);

    if (event.pointerId === joystick.pointerId) {
      resetJoystick();
    }

    if (pinchIds && (pinchIds[0] === event.pointerId || pinchIds[1] === event.pointerId)) {
      pinchIds = null;
      lastPinchDist = 0;
      tryStartTwoFingerPinchForExtraTouches();
    }
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onKeyDown(event) {
    onUserGesture?.();
    const code = event.code;
    if (code === 'F1' || event.key === 'F1') {
      event.preventDefault();
      if (!event.repeat) {
        onToggleDebug?.();
      }
      return;
    }

    if (code === 'F2' || event.key === 'F2') {
      event.preventDefault();
      if (!event.repeat) {
        onToggleMap?.();
      }
      return;
    }

    if (code === 'KeyC' && !event.repeat) {
      onToggleCameraAngle?.();
      return;
    }

    if (code === 'KeyE' && !event.repeat) {
      onInteract?.();
      return;
    }

    if (code === 'KeyQ' && !event.repeat) {
      onToggleLockOn?.();
      return;
    }

    if (code === 'Tab') {
      event.preventDefault();
      if (!event.repeat) {
        onSwitchLockTarget?.();
      }
      return;
    }

    if (code === 'KeyR' && !event.repeat) {
      onSwitchLockTarget?.();
      return;
    }

    if (code === 'KeyJ' && !event.repeat) {
      onCombatAction?.('light');
      return;
    }
    if (code === 'KeyK' && !event.repeat) {
      onCombatAction?.('heavy');
      return;
    }
    if (code === 'Space') {
      event.preventDefault();
      if (!event.repeat) {
        onCombatAction?.('roll');
      }
      return;
    }

    if (
      code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight'
    ) {
      keys.add(code);
    }
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function clearInputs() {
    keys.clear();
    leftMouseHeld = false;
    activeTouches.clear();
    pinchIds = null;
    lastPinchDist = 0;
    resetJoystick();
  }

  function onVisibilityChange() {
    if (document.hidden) clearInputs();
  }

  function onWheel(event) {
    event.preventDefault();
    let rawY = event.deltaY;
    if (event.deltaMode === 1) rawY *= 33;
    else if (event.deltaMode === 2) rawY *= window.innerHeight;

    const factor = clamp(rawY / 100, -1.5, 1.5);
    if (factor !== 0 && onZoomDelta) {
      onZoomDelta(factor * config.camera.zoom.wheelStep);
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearInputs);
  document.addEventListener('visibilitychange', onVisibilityChange);

  function getKeyboardVector() {
    let kx = 0;
    let ky = 0;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) ky += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) ky -= 1;

    const mag = Math.hypot(kx, ky);
    if (mag > 1) {
      kx /= mag;
      ky /= mag;
    }
    return { x: kx, y: ky };
  }

  function getMoveVector() {
    if (joystick.active && joystick.magnitude > 0) {
      return { x: joystick.moveX, y: joystick.moveY };
    }
    return getKeyboardVector();
  }

  function getJoystickVisualState() {
    return {
      active: joystick.active,
      originX: joystick.originX,
      originY: joystick.originY,
      knobX: joystick.knobX,
      knobY: joystick.knobY,
      maxRadius: config.controls.joystickMaxRadius,
    };
  }

  function isLightAttackHeld() {
    return leftMouseHeld;
  }

  function dispose() {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerEnd);
    window.removeEventListener('pointercancel', onPointerEnd);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', clearInputs);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  return {
    getMoveVector,
    getJoystickVisualState,
    isLightAttackHeld,
    dispose,
  };
}

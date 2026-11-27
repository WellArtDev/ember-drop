// Ember Drop — keyboard and mouse input. One object owns every control so
// the flight model, the camera and the HUD all read the same intentions.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    pitch: 0, // -1 (push nose down) .. +1 (pull nose up)
    roll: 0, // -1 (bank right) .. +1 (bank left)
    throttleUp: false,
    throttleDown: false,
    drop: false, // edge-triggered by the game loop
    restart: false,
    pause: false,
    mute: false,
    camera: false,
    wheel: 0, // accumulated mouse-wheel delta for throttle
    dragX: 0, // mouse-drag orbit offset, chase camera (radians)
    dragY: 0,
    pointerDown: false,
    anyGesture: false, // first key/mouse press: unlocks audio
  };

  const KEYMAP = {
    ArrowUp: 'pitchUp',
    ArrowDown: 'pitchDown',
    ArrowLeft: 'rollLeft',
    ArrowRight: 'rollRight',
    KeyW: 'throttleUp',
    KeyS: 'throttleDown',
    ShiftLeft: 'throttleUp',
    ControlLeft: 'throttleDown',
    Space: 'drop',
    KeyR: 'restart',
    KeyP: 'pause',
    KeyM: 'mute',
    KeyC: 'camera',
  };

  function refresh() {
    state.pitch =
      (keys.has('pitchUp') ? 1 : 0) - (keys.has('pitchDown') ? 1 : 0);
    state.roll =
      (keys.has('rollLeft') ? 1 : 0) - (keys.has('rollRight') ? 1 : 0);
    state.throttleUp = keys.has('throttleUp');
    state.throttleDown = keys.has('throttleDown');
  }

  function markGesture() {
    state.anyGesture = true;
  }

  window.addEventListener('keydown', (event) => {
    const action = KEYMAP[event.code];
    if (!action) return;
    if (event.code === 'Space') event.preventDefault();
    markGesture();
    if (action === 'drop' && !event.repeat) state.drop = true;
    if (action === 'restart' && !event.repeat) state.restart = true;
    if (action === 'pause' && !event.repeat) state.pause = true;
    if (action === 'mute' && !event.repeat) state.mute = true;
    if (action === 'camera' && !event.repeat) state.camera = true;
    keys.add(action);
    refresh();
  });
  window.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (!action) return;
    keys.delete(action);
    refresh();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    refresh();
  });

  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (event) => {
    state.pointerDown = true;
    lastX = event.clientX;
    lastY = event.clientY;
    markGesture();
  });
  window.addEventListener('pointermove', (event) => {
    if (!state.pointerDown) return;
    state.dragX += (event.clientX - lastX) * 0.004;
    state.dragY += (event.clientY - lastY) * 0.003;
    state.dragY = Math.max(-0.5, Math.min(0.6, state.dragY));
    lastX = event.clientX;
    lastY = event.clientY;
  });
  window.addEventListener('pointerup', () => {
    state.pointerDown = false;
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    state.wheel += event.deltaY;
    markGesture();
  }, { passive: false });

  // Clickable HUD buttons (camera / restart / mute) feed the same edges.
  document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
      markGesture();
      const action = button.getAttribute('data-action');
      if (action === 'camera') state.camera = true;
      if (action === 'restart') state.restart = true;
      if (action === 'mute') state.mute = true;
      if (action === 'pause') state.pause = true;
    });
  });

  return {
    state,
    /** Clear one-frame edges after the game loop has consumed them. */
    consumeEdges() {
      state.drop = false;
      state.restart = false;
      state.pause = false;
      state.mute = false;
      state.camera = false;
      state.wheel = 0;
    },
  };
}

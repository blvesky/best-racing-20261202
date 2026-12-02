// Keyboard and pointer input. Held keys steer and drive; one-shot presses
// (start, restart, pause, mute) are queued as flags and taken once by the
// loop, so a press between two frames is never lost or counted twice.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const THROTTLE = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const DRIFT = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let left = false;
  let right = false;
  let throttle = false;
  let brake = false;
  let drift = false;
  let actions = 0;
  let pointerSteer = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (THROTTLE.has(event.code)) throttle = true;
    else if (BRAKE.has(event.code)) brake = true;
    else if (DRIFT.has(event.code)) { drift = true; if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (CONFIRM.has(event.code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (PAUSE.has(event.code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else if (RESTART.has(event.code)) { if (!event.repeat) actions |= ACTION_RESTART; }
    else if (MUTE.has(event.code)) { if (!event.repeat) actions |= ACTION_MUTE; }
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (THROTTLE.has(event.code)) throttle = false;
    else if (BRAKE.has(event.code)) brake = false;
    else if (DRIFT.has(event.code)) drift = false;
  });
  window.addEventListener('blur', () => {
    left = right = throttle = brake = drift = false;
    pointerSteer = 0;
  });
  // Mouse: press left third to steer left, right third to steer right,
  // centre to confirm; hold both halves and the car drives itself forward.
  target.addEventListener('pointerdown', (event) => {
    const x = event.clientX / window.innerWidth;
    if (x < 0.33) pointerSteer = -1;
    else if (x > 0.67) pointerSteer = 1;
    else actions |= ACTION_CONFIRM;
  });
  target.addEventListener('pointerup', () => { pointerSteer = 0; });

  return {
    drive() {
      const steer = (right ? 1 : 0) - (left ? 1 : 0) + pointerSteer;
      return {
        steer: Math.max(-1, Math.min(1, steer)),
        throttle: throttle || pointerSteer !== 0,
        brake,
        drift,
      };
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

// The spec replaces src/main.ts, which is the only module that loads the
// stylesheet. Import it here so the controls have their real size, layout and
// touch-action; unstyled, the stick has no height and cannot be pressed.
import '../src/styles.css';
import { Vector2 } from 'three';
import { InputController } from '../src/core/InputController';
import { Hud } from '../src/systems/Hud';

function createFixture() {
  const element = (id: string) => document.getElementById(id)!;
  const input = new InputController(element('touch-stick'), element('touch-knob'), element('dash-button'));
  const hud = new Hud();
  const move = new Vector2();
  return {
    input,
    hud,
    state(delta = 0) {
      input.readMovement(move);
      return { x: move.x, y: move.y, dash: input.readDash(delta) };
    },
  };
}

declare global {
  interface Window {
    inputHudFixture: ReturnType<typeof createFixture>;
  }
}

// Use the real scaffold DOM and modules, without needing a running WebGL loop.
window.inputHudFixture = createFixture();

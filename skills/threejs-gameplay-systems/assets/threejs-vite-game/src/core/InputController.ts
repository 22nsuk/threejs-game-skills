import * as THREE from 'three';

type PointerState = {
  active: boolean;
  id: number | null;
  centerX: number;
  centerY: number;
  radius: number;
};

const DASH_ACTIVATION_SECONDS = 0.18;
// Text entry, value, list and group-navigation controls own every key, and so
// does anything inside a dialog. An explicit role wins over the native tag.
const KEY_OWNER_SELECTOR = [
  'textarea', 'select', 'dialog', '[aria-modal="true"]',
  '[role~="dialog"]', '[role~="alertdialog"]',
  '[role~="textbox"]', '[role~="searchbox"]', '[role~="combobox"]', '[role~="slider"]',
  '[role~="spinbutton"]', '[role~="listbox"]', '[role~="radio"]', '[role~="option"]',
  '[role~="menuitem"]', '[role~="menuitemcheckbox"]', '[role~="menuitemradio"]', '[role~="tab"]',
].join(',');
// Controls that only activate own Space/Enter, like the Dash button, so a
// focused HUD button does not take movement or Shift away from the game.
const ACTIVATION_SELECTOR = [
  'button', 'a[href]', 'summary',
  'input[type="button"]', 'input[type="submit"]', 'input[type="reset"]', 'input[type="checkbox"]',
  '[role~="button"]', '[role~="link"]', '[role~="checkbox"]', '[role~="switch"]',
].join(',');

type KeyOwner = 'none' | 'activation' | 'all';

function keyOwnerOf(target: EventTarget): KeyOwner {
  if (!(target instanceof Element)) return 'none';
  if (target.matches(KEY_OWNER_SELECTOR) ||
    (target instanceof HTMLElement && target.isContentEditable)) return 'all';
  if (target.matches(ACTIVATION_SELECTOR)) return 'activation';
  return target.matches('input') ? 'all' : 'none';
}

function isFocusedElement(target: EventTarget | undefined): boolean {
  return target instanceof Element && target !== document.body && target !== document.documentElement;
}

export class InputController {
  private readonly keys = new Set<string>();
  private readonly pointer = new THREE.Vector2();
  private readonly keyVector = new THREE.Vector2();
  private readonly pointerState: PointerState = {
    active: false,
    id: null,
    centerX: 0,
    centerY: 0,
    radius: 1,
  };

  private dashPointerId: number | null = null;
  private dashPulseRemaining = 0;

  private readonly onKeyDown = (event: KeyboardEvent) => {
    // Repeats must not re-arm keys cleared by a focus change.
    if (event.isComposing || event.repeat) return;
    const path = event.composedPath();
    const owner = this.keyOwner(path);
    if (owner === 'all') return;
    if (owner === 'activation') {
      // Native activation owns Space/Enter; movement and Shift still work.
      if (event.code === 'Space' || event.code === 'Enter') return;
    } else if (event.defaultPrevented && isFocusedElement(path[0])) {
      // A focused custom widget consumed its own shortcut before this bubbling
      // listener ran. With nothing focused, a prevented default is page-scroll
      // prevention, not key ownership.
      return;
    }
    this.keys.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent) => {
    // Release regardless of current focus or whether UI consumes keyup.
    this.keys.delete(event.code);
  };

  private readonly onFocusIn = (event: FocusEvent) => {
    const owner = this.keyOwner(event.composedPath());
    if (owner === 'all') {
      // Only keyboard holds lose ownership here; pointer holds remain independent.
      this.keys.clear();
    } else if (owner === 'activation') {
      this.keys.delete('Space');
      this.keys.delete('Enter');
    }
  };

  private readonly onStickDown = (event: PointerEvent) => {
    event.preventDefault();
    const rect = this.stick.getBoundingClientRect();
    this.pointerState.active = true;
    this.pointerState.id = event.pointerId;
    this.pointerState.centerX = rect.left + rect.width / 2;
    this.pointerState.centerY = rect.top + rect.height / 2;
    this.pointerState.radius = rect.width * 0.42;
    try {
      this.stick.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic test events do not always have a capturable pointer id.
    }
    this.updatePointer(event.clientX, event.clientY);
  };

  private readonly onStickMove = (event: PointerEvent) => {
    if (!this.pointerState.active || event.pointerId !== this.pointerState.id) return;
    event.preventDefault();
    this.updatePointer(event.clientX, event.clientY);
  };

  private readonly onStickUp = (event: PointerEvent) => {
    if (event.pointerId !== this.pointerState.id) return;
    event.preventDefault();
    this.releaseStick();
  };

  // Losing focus never delivers the matching keyup or pointerup, so drop every
  // held input rather than leave movement or dash stuck on.
  private readonly onReleaseAll = () => {
    this.keys.clear();
    this.dashPointerId = null;
    this.dashPulseRemaining = 0;
    this.releaseStick();
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) this.onReleaseAll();
  };

  private readonly onDashDown = (event: PointerEvent) => {
    if (event.button !== 0 || this.dashPointerId !== null) return;
    event.preventDefault();
    this.dashPointerId = event.pointerId;
  };

  private readonly onDashUp = (event: PointerEvent) => {
    if (event.pointerId !== this.dashPointerId) return;
    event.preventDefault();
    this.dashPointerId = null;
  };

  private readonly onDashClick = (event: MouseEvent) => {
    // Pointer clicks already used the hold path, even when a touch-generated
    // click has detail 0. Native keyboard/programmatic activation has no
    // pointer type and no click count.
    if (event.detail === 0 && !(event instanceof PointerEvent && event.pointerType)) {
      this.dashPulseRemaining = DASH_ACTIVATION_SECONDS;
    }
  };

  constructor(
    private readonly stick: HTMLElement,
    private readonly knob: HTMLElement,
    private readonly dashButton: HTMLElement,
  ) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp, true);
    document.addEventListener('focusin', this.onFocusIn, true);
    window.addEventListener('blur', this.onReleaseAll);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.stick.addEventListener('pointerdown', this.onStickDown);
    this.stick.addEventListener('pointermove', this.onStickMove);
    this.stick.addEventListener('pointerup', this.onStickUp);
    this.stick.addEventListener('pointercancel', this.onStickUp);
    this.stick.addEventListener('lostpointercapture', this.onStickUp);
    this.dashButton.addEventListener('pointerdown', this.onDashDown);
    this.dashButton.addEventListener('pointerup', this.onDashUp);
    this.dashButton.addEventListener('pointercancel', this.onDashUp);
    this.dashButton.addEventListener('pointerleave', this.onDashUp);
    this.dashButton.addEventListener('lostpointercapture', this.onDashUp);
    this.dashButton.addEventListener('click', this.onDashClick);
  }

  readMovement(target: THREE.Vector2): THREE.Vector2 {
    this.keyVector.set(0, 0);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.keyVector.x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.keyVector.x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.keyVector.y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.keyVector.y += 1;

    target.copy(this.keyVector).add(this.pointer);
    if (target.lengthSq() > 1) target.normalize();
    return target;
  }

  // Read once per simulation update. A non-pointer button activation lasts
  // long enough to be consumed across frames, not just during the click event.
  readDash(delta: number): boolean {
    const active = this.dashPulseRemaining > 0 || this.dashPointerId !== null ||
      this.keys.has('Space') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.dashPulseRemaining = Math.max(0, this.dashPulseRemaining - delta);
    return active;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp, true);
    document.removeEventListener('focusin', this.onFocusIn, true);
    window.removeEventListener('blur', this.onReleaseAll);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.stick.removeEventListener('pointerdown', this.onStickDown);
    this.stick.removeEventListener('pointermove', this.onStickMove);
    this.stick.removeEventListener('pointerup', this.onStickUp);
    this.stick.removeEventListener('pointercancel', this.onStickUp);
    this.stick.removeEventListener('lostpointercapture', this.onStickUp);
    this.dashButton.removeEventListener('pointerdown', this.onDashDown);
    this.dashButton.removeEventListener('pointerup', this.onDashUp);
    this.dashButton.removeEventListener('pointercancel', this.onDashUp);
    this.dashButton.removeEventListener('pointerleave', this.onDashUp);
    this.dashButton.removeEventListener('lostpointercapture', this.onDashUp);
    this.dashButton.removeEventListener('click', this.onDashClick);
    this.onReleaseAll();
  }

  // The Dash button is activation-only whatever element a game makes it.
  // Otherwise the strongest owner between the event target and the root wins.
  private keyOwner(path: EventTarget[]): KeyOwner {
    if (path.includes(this.dashButton)) return 'activation';
    let owner: KeyOwner = 'none';
    for (const target of path) {
      const own = keyOwnerOf(target);
      if (own === 'all') return 'all';
      if (own === 'activation') owner = 'activation';
    }
    return owner;
  }

  private releaseStick(): void {
    this.pointerState.active = false;
    this.pointerState.id = null;
    this.pointer.set(0, 0);
    this.updateKnob();
  }

  private updatePointer(clientX: number, clientY: number): void {
    const dx = clientX - this.pointerState.centerX;
    const dy = clientY - this.pointerState.centerY;
    this.pointer.set(dx / this.pointerState.radius, dy / this.pointerState.radius);
    if (this.pointer.lengthSq() > 1) this.pointer.normalize();
    this.updateKnob();
  }

  private updateKnob(): void {
    const distance = 38;
    this.knob.style.transform = `translate(calc(-50% + ${this.pointer.x * distance}px), calc(-50% + ${this.pointer.y * distance}px))`;
  }
}

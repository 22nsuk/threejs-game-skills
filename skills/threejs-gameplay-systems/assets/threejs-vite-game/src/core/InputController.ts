import * as THREE from 'three';

type PointerState = {
  active: boolean;
  id: number | null;
  centerX: number;
  centerY: number;
  radius: number;
};

const DASH_ACTIVATION_SECONDS = 0.18;
const KEYS = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  dash: ['Space', 'ShiftLeft', 'ShiftRight'],
} as const;
const GAMEPLAY_CODES: ReadonlySet<string> = new Set(Object.values(KEYS).flat());

// Native editing/value controls and common composite widgets own all keys.
// Mark other UI regions with data-game-keys="ui" before moving focus into them.
const UI_SCOPE_SELECTOR = [
  '[data-game-keys="ui"]', 'textarea', 'select', 'dialog', '[aria-modal="true"]',
  '[role~="dialog"]', '[role~="alertdialog"]',
  '[role~="textbox"]', '[role~="searchbox"]', '[role~="combobox"]', '[role~="slider"]',
  '[role~="spinbutton"]', '[role~="listbox"]', '[role~="option"]',
  '[role~="menu"]', '[role~="menubar"]', '[role~="menuitem"]',
  '[role~="menuitemcheckbox"]', '[role~="menuitemradio"]', '[role~="toolbar"]',
  '[role~="tree"]', '[role~="treeitem"]', '[role~="grid"]', '[role~="treegrid"]',
  '[role~="radiogroup"]', '[role~="radio"]', '[role~="tablist"]', '[role~="tab"]',
].join(',');
const ACTIVATION_SELECTOR = [
  'button', 'a[href]', 'summary',
  'input[type="button"]', 'input[type="submit"]', 'input[type="reset"]', 'input[type="checkbox"]',
  '[role~="button"]', '[role~="link"]', '[role~="checkbox"]', '[role~="switch"]',
].join(',');

type KeyOwner = 'game' | 'activation' | 'ui';

function uiOwnsKey(owner: KeyOwner, code: string): boolean {
  return owner === 'ui' || (owner === 'activation' && (code === 'Space' || code === 'Enter'));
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

  private enabled = true;
  private dashPointerId: number | null = null;
  private dashPulseRemaining = 0;

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (!GAMEPLAY_CODES.has(event.code)) return;
    const path = event.composedPath();
    // UI may move focus during a keydown handler. Do not re-arm the old
    // context after focusin has released its keys.
    const focusMoved = event.target instanceof Element && document.activeElement &&
      !path.includes(document.activeElement);
    if (!this.enabled || event.defaultPrevented || event.isComposing || focusMoved ||
        uiOwnsKey(this.keyOwner(path), event.code)) {
      this.keys.delete(event.code);
      return;
    }
    // Modified shortcuts stay with the browser/OS. Ctrl/Alt repeats retain
    // an existing hold, but cannot start one. Meta invalidates keyboard holds
    // in the capture listener below, independently of gameplay-key routing.
    if (event.metaKey) return;
    if (event.ctrlKey || event.altKey) {
      if (!event.repeat) this.keys.delete(event.code);
      return;
    }
    // Prevent scrolling only after accepting a game-owned key. A separate
    // page-wide preventDefault cannot distinguish UI activation from scrolling.
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    // Keep a genuine hold, but never re-arm a key cleared by focus or blocking.
    if (!event.repeat) this.keys.add(event.code);
  };

  // Observe releases before UI handlers can stop propagation. Command can
  // suppress other keys' keyup on macOS, so either Meta transition (or any
  // observed Meta-modified event) invalidates all keyboard holds immediately.
  // Do not clear independent pointer holds or already accepted button pulses.
  private readonly onKeyRelease = (event: KeyboardEvent) => {
    if (event.metaKey || event.key === 'Meta' || event.code === 'MetaLeft' || event.code === 'MetaRight') {
      this.keys.clear();
    } else if (event.type === 'keyup') {
      this.keys.delete(event.code);
    }
  };

  private readonly onFocusIn = (event: FocusEvent) => {
    const owner = this.keyOwner(event.composedPath());
    for (const code of this.keys) {
      if (uiOwnsKey(owner, code)) this.keys.delete(code);
    }
  };

  private readonly onStickDown = (event: PointerEvent) => {
    if (!this.enabled || event.button !== 0 || this.pointerState.active) return;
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

  // Focus/visibility loss or an explicit input block may interrupt a gesture.
  private readonly onReleaseAll = () => {
    this.keys.clear();
    this.releaseDash();
    this.dashPulseRemaining = 0;
    this.releaseStick();
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) this.onReleaseAll();
  };

  private readonly onDashDown = (event: PointerEvent) => {
    if (!this.enabled || event.button !== 0 || this.dashPointerId !== null) return;
    event.preventDefault();
    this.dashPointerId = event.pointerId;
  };

  private readonly onDashUp = (event: PointerEvent) => {
    if (event.pointerId !== this.dashPointerId) return;
    event.preventDefault();
    this.releaseDash();
  };

  private readonly onDashClick = (event: MouseEvent) => {
    // Pointer clicks already used the hold path, even when a touch-generated
    // click has detail 0. Native keyboard/programmatic activation has no
    // pointer type and no click count.
    if (this.enabled && !event.defaultPrevented && event.detail === 0 &&
        !(event instanceof PointerEvent && event.pointerType)) {
      this.dashPulseRemaining = DASH_ACTIVATION_SECONDS;
    }
  };

  constructor(
    private readonly stick: HTMLElement,
    private readonly knob: HTMLElement,
    private readonly dashButton: HTMLElement,
  ) {
    window.addEventListener('keydown', this.onKeyRelease, true);
    window.addEventListener('keyup', this.onKeyRelease, true);
    window.addEventListener('keydown', this.onKeyDown);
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

  // The game context (e.g. a pause/menu controller) owns this gate. Disable
  // before opening a blocking overlay; restore only when play is active again.
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.onReleaseAll();
  }

  readMovement(target: THREE.Vector2): THREE.Vector2 {
    this.keyVector.set(0, 0);
    if (this.hasAnyKey(KEYS.left)) this.keyVector.x -= 1;
    if (this.hasAnyKey(KEYS.right)) this.keyVector.x += 1;
    if (this.hasAnyKey(KEYS.up)) this.keyVector.y -= 1;
    if (this.hasAnyKey(KEYS.down)) this.keyVector.y += 1;

    target.copy(this.keyVector).add(this.pointer);
    if (target.lengthSq() > 1) target.normalize();
    return target;
  }

  // Read once per simulation update. A non-pointer button activation lasts
  // long enough to be consumed across frames, not just during the click event.
  readDash(delta: number): boolean {
    const active = this.dashPulseRemaining > 0 || this.dashPointerId !== null ||
      this.hasAnyKey(KEYS.dash);
    this.dashPulseRemaining = Math.max(0, this.dashPulseRemaining - delta);
    return active;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyRelease, true);
    window.removeEventListener('keyup', this.onKeyRelease, true);
    window.removeEventListener('keydown', this.onKeyDown);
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

  private hasAnyKey(codes: readonly string[]): boolean {
    for (const code of codes) if (this.keys.has(code)) return true;
    return false;
  }

  // A UI scope always wins over activation-only controls, including Dash.
  private keyOwner(path: EventTarget[]): KeyOwner {
    let owner: KeyOwner = 'game';
    for (const target of path) {
      if (!(target instanceof Element)) continue;
      if (target.matches(UI_SCOPE_SELECTOR) ||
          (target instanceof HTMLElement && target.isContentEditable)) return 'ui';
      if (target === this.dashButton || target.matches(ACTIVATION_SELECTOR)) owner = 'activation';
      else if (target.matches('input')) return 'ui';
    }
    return owner;
  }

  private releaseDash(): void {
    const id = this.dashPointerId;
    this.dashPointerId = null;
    if (id !== null && this.dashButton.hasPointerCapture(id)) this.dashButton.releasePointerCapture(id);
  }

  private releaseStick(): void {
    const id = this.pointerState.id;
    this.pointerState.active = false;
    this.pointerState.id = null;
    if (id !== null && this.stick.hasPointerCapture(id)) this.stick.releasePointerCapture(id);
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

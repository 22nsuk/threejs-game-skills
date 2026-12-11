import { expect, test, type Page } from '@playwright/test';

// Port sample assertions to the game's real controls/HUD; keep the applicable
// input ownership, release, activation and feedback guarantees.

const idle = { x: 0, y: 0, dash: false };
const state = (page: Page, delta = 0) => page.evaluate(dt => window.inputHudFixture.state(dt), delta);

async function observeKeyPrevention(page: Page) {
  // Registered after the controller: observe whether the game claimed the key.
  await page.evaluate(() => window.addEventListener('keydown', event => {
    document.body.dataset.keyPrevented = String(event.defaultPrevented);
  }));
  return page.locator('body');
}

async function rememberPointer(page: Page, selector: string) {
  await page.locator(selector).evaluate(el => {
    el.addEventListener('pointerdown', event => {
      (el as HTMLElement).dataset.pointerId = String((event as PointerEvent).pointerId);
    }, { once: true });
  });
}

async function releaseCapture(page: Page, selector: string) {
  await page.locator(selector).evaluate(el => {
    const id = Number((el as HTMLElement).dataset.pointerId);
    if (!el.hasPointerCapture(id)) throw new Error('Expected active pointer capture');
    el.releasePointerCapture(id);
  });
}

// Most focused cases need the narrow layout's visible touch controls, even
// on desktop Chromium. The wide-desktop group overrides this viewport.
test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  // Exercise real input and HUD modules on the actual scaffold markup. Keep
  // the original visual.spec.ts for whole-game integration and rendering.
  await page.route('**/src/main.ts', route => route.fulfill({
    contentType: 'application/javascript',
    body: "import '/tests/input-hud.fixture.ts';",
  }));
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.inputHudFixture));
});

test.describe('wide desktop keyboard', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('discoverable keyboard bindings work with touch controls hidden', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chrome', 'Wide fine-pointer desktop layout.');
    expect(await page.evaluate(() => window.innerWidth)).toBe(1440);
    expect(await page.evaluate(() => matchMedia('(pointer: fine)').matches)).toBe(true);
    await expect(page.locator('#touch-controls')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Dash' })).toHaveCount(0);

    const help = 'Move: WASD or arrow keys. Dash: hold Space or Shift.';
    await expect(page.locator('#keyboard-help')).toBeVisible();
    await expect(page.locator('#keyboard-help')).toHaveText(help);
    await expect(page.locator('#game-canvas')).toHaveAccessibleDescription(help);

    // No focusable touch button or synthetic focus is needed for gameplay.
    for (const [code, x, y] of [
      ['KeyW', 0, -1], ['ArrowUp', 0, -1],
      ['KeyA', -1, 0], ['ArrowLeft', -1, 0],
      ['KeyS', 0, 1], ['ArrowDown', 0, 1],
      ['KeyD', 1, 0], ['ArrowRight', 1, 0],
    ] as const) {
      await page.keyboard.down(code);
      expect(await state(page), code).toEqual({ x, y, dash: false });
      await page.keyboard.up(code);
      expect(await state(page)).toEqual(idle);
    }
    await page.keyboard.down('KeyW');
    for (const code of ['Space', 'ShiftLeft', 'ShiftRight']) {
      await page.keyboard.down(code);
      // A held shortcut is not a short button-activation pulse.
      expect(await state(page, 1), code).toEqual({ x: 0, y: -1, dash: true });
      expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
      await page.keyboard.up(code);
      expect(await state(page)).toEqual({ x: 0, y: -1, dash: false });
    }
    await page.keyboard.up('KeyW');
    expect(await state(page)).toEqual(idle);
  });
});

test('blur and hidden tab release keys; normal input resumes', async ({ page }) => {
  await page.keyboard.down('KeyW');
  await page.keyboard.down('Space');
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Space');

  await page.keyboard.down('KeyD');
  await page.keyboard.down('ShiftLeft');
  expect(await state(page)).toEqual({ x: 1, y: 0, dash: true });
  // Simulate the hidden-state notification; browsers may throttle inactive tabs.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    try { document.dispatchEvent(new Event('visibilitychange')); }
    finally { Reflect.deleteProperty(document, 'hidden'); }
  });
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.down('KeyA');
  expect(await state(page)).toEqual({ x: -1, y: 0, dash: false });
  await page.keyboard.up('KeyA');
  await page.getByRole('button', { name: 'Dash' }).evaluate(el => (el as HTMLButtonElement).click());
  expect((await state(page)).dash).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  expect(await state(page)).toEqual(idle);
});

test('stick capture loss clears movement and allows a new drag', async ({ page }) => {
  const stick = page.locator('#touch-stick');
  await expect(stick).toBeVisible();
  await rememberPointer(page, '#touch-stick');
  const box = (await stick.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + box.width * 0.3, y);
  expect((await state(page)).x).toBeGreaterThan(0.4);
  await releaseCapture(page, '#touch-stick');
  await page.mouse.move(x + box.width * 0.25, y);
  await expect.poll(() => state(page)).toEqual(idle);
  await page.mouse.up();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - box.height * 0.3);
  expect((await state(page)).y).toBeLessThan(-0.4);
  await page.mouse.up();
  expect(await state(page)).toEqual(idle);
});

test('Dash button supports keyboard and click-only activation without a second pointer dash', async ({ page }) => {
  const button = page.getByRole('button', { name: 'Dash' });
  await expect(button).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  const assertPulse = async () => {
    expect((await state(page, 0.1)).dash).toBe(true);
    expect((await state(page, 0.1)).dash).toBe(true);
    expect((await state(page)).dash).toBe(false);
    await expect(button).toBeFocused();
  };
  await page.keyboard.press('Enter');
  await assertPulse();
  await page.keyboard.down('Space');
  expect((await state(page)).dash).toBe(false); // native activation happens on release
  await page.keyboard.up('Space');
  await assertPulse();
  await button.evaluate(el => (el as HTMLButtonElement).click());
  await assertPulse();
  // Movement remains usable when the dash button retains focus.
  await page.keyboard.down('KeyW');
  expect((await state(page)).y).toBe(-1);
  await page.keyboard.up('KeyW');
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  expect((await state(page, 1)).dash).toBe(true); // a hold is not a timed pulse
  await page.mouse.up();
  expect((await state(page)).dash).toBe(false);
});

test('independent held dash sources survive unrelated releases', async ({ page }) => {
  const box = (await page.getByRole('button', { name: 'Dash' }).boundingBox())!;
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('ShiftRight');
  await page.keyboard.up('ShiftLeft');
  expect((await state(page)).dash).toBe(true);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.keyboard.up('ShiftRight');
  expect((await state(page)).dash).toBe(true);
  await page.keyboard.down('ShiftLeft');
  await page.mouse.up();
  expect((await state(page)).dash).toBe(true);
  await page.keyboard.up('ShiftLeft');
  expect(await state(page)).toEqual(idle);
});

test('UI controls own their keys without driving gameplay', async ({ page }) => {
  await page.evaluate(() => {
    const ui = document.createElement('div');
    ui.innerHTML = `
      <input id="test-text" type="text">
      <textarea id="test-area"></textarea>
      <select id="test-select"><option>One</option><option>Two</option></select>
      <div id="test-edit" contenteditable="true"><span>note</span></div>
      <button id="test-button" type="button">Other action</button>
      <div id="test-widget" role="slider" tabindex="0" aria-valuenow="0"></div>
      <div id="test-custom" tabindex="0">Custom widget</div>
      <div data-game-keys="ui"><button id="test-scope-button" type="button">Scoped action</button></div>
      <div id="test-tree" role="tree" tabindex="0" aria-label="Inventory tree"></div>
      <div role="dialog" aria-modal="true" aria-label="Test dialog">
        <button id="test-dialog-button" type="button">Close</button>
      </div>`;
    document.body.appendChild(ui);
    const button = document.getElementById('test-button')!;
    button.dataset.activations = '0';
    button.addEventListener('click', () => {
      button.dataset.activations = String(Number(button.dataset.activations) + 1);
    });
    document.getElementById('test-custom')!.addEventListener('keydown', event => event.preventDefault());
  });

  // Editing, value and custom widgets own every key, and so does a dialog's button.
  const owners = ['test-text', 'test-area', 'test-select', 'test-edit', 'test-widget', 'test-custom', 'test-scope-button', 'test-tree', 'test-dialog-button'];
  for (const id of owners) {
    const control = page.locator(`#${id}`);
    await control.focus();
    for (const key of ['KeyW', 'ArrowRight', 'Space', 'ShiftLeft']) {
      await page.keyboard.down(key);
      expect(await state(page), `${id}: ${key}`).toEqual(idle);
      await page.keyboard.up(key);
    }
  }
  await expect(page.locator('#test-text')).toHaveValue('w ');
  await expect(page.locator('#test-area')).toHaveValue('w ');
  const button = page.locator('#test-button');
  await button.focus();
  await page.keyboard.down('Space');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('Space');
  await button.press('Enter');
  await expect(button).toHaveAttribute('data-activations', '2');
  await expect(button).toBeFocused();
  expect(await state(page)).toEqual(idle);
  // An activation-only control outside a dialog owns Space/Enter, not movement or Shift.
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  expect(await state(page)).toEqual(idle);
  await expect(button).toHaveAttribute('data-activations', '2');
});

test('only game-owned keys prevent scrolling; native UI activation still works', async ({ page }) => {
  await page.locator('#game-canvas').evaluate(el => { (el as HTMLElement).tabIndex = 0; });
  const body = await observeKeyPrevention(page);
  const dash = page.getByRole('button', { name: 'Dash' });
  for (const target of ['body', '#game-canvas']) {
    if (target !== 'body') await page.locator(target).focus();
    await page.keyboard.down('ArrowUp');
    await expect(body).toHaveAttribute('data-key-prevented', 'true');
    await page.keyboard.down('Space');
    await expect(body).toHaveAttribute('data-key-prevented', 'true');
    expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
    // Repeat still prevents scrolling but must not create another input source.
    await page.keyboard.down('Space');
    await expect(body).toHaveAttribute('data-key-prevented', 'true');
    await page.keyboard.up('Space');
    await page.keyboard.up('ArrowUp');
    expect(await state(page)).toEqual(idle);
  }
  await dash.focus();
  await page.keyboard.down('ArrowRight');
  await expect(body).toHaveAttribute('data-key-prevented', 'true');
  expect(await state(page)).toEqual({ x: 1, y: 0, dash: false });
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('Space');
  await expect(body).toHaveAttribute('data-key-prevented', 'false');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('Space');
  expect((await state(page, 0.2)).dash).toBe(true);
  expect(await state(page)).toEqual(idle);
  await dash.press('Enter');
  await expect(body).toHaveAttribute('data-key-prevented', 'false');
  expect((await state(page, 0.2)).dash).toBe(true);
  expect(await state(page)).toEqual(idle);
  await expect(dash).toBeFocused();
  // A prior consumer, even at page level, has already claimed the event.
  await page.locator('#game-canvas').focus();
  await page.evaluate(() => document.addEventListener('keydown', event => {
    if (event.code === 'ArrowLeft') event.preventDefault();
  }));
  await page.keyboard.down('ArrowLeft');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('ArrowLeft');
  await page.locator('#game-canvas').evaluate(el => (el as HTMLElement).blur());
  await page.keyboard.down('ArrowLeft');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('ArrowLeft');
});

test('Ctrl and Alt retain existing holds but never start modified gameplay keys', async ({ page }) => {
  const body = await observeKeyPrevention(page);
  const canvas = page.locator('#game-canvas');
  await canvas.evaluate(el => { (el as HTMLElement).tabIndex = 0; });
  await canvas.focus();
  for (const modifier of ['ControlLeft', 'AltLeft']) {
    await page.keyboard.down(modifier);
    await page.keyboard.down('ArrowUp');
    await expect(body).toHaveAttribute('data-key-prevented', 'false');
    expect(await state(page), modifier).toEqual(idle);
    await page.keyboard.up('ArrowUp');
    await page.keyboard.up(modifier);

    await page.keyboard.down('ArrowUp');
    await page.keyboard.down(modifier);
    await page.keyboard.down('ArrowUp'); // repeat of an existing hold
    await expect(body).toHaveAttribute('data-key-prevented', 'false');
    expect(await state(page), modifier).toEqual({ x: 0, y: -1, dash: false });
    await page.keyboard.down('ArrowRight'); // a new modified key
    await expect(body).toHaveAttribute('data-key-prevented', 'false');
    expect(await state(page)).toEqual({ x: 0, y: -1, dash: false });
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('ArrowUp');
    expect(await state(page)).toEqual(idle);
    await page.keyboard.up(modifier);
    await page.keyboard.down('ArrowUp');
    expect(await state(page)).toEqual({ x: 0, y: -1, dash: false });
    await page.keyboard.up('ArrowUp');
  }
});

test('Meta clears all keyboard holds immediately and stale repeats cannot restore them', async ({ page }) => {
  const body = await observeKeyPrevention(page);
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
  await page.keyboard.down('MetaLeft');
  expect(await state(page)).toEqual(idle); // no gameplay-key repeat is needed
  await expect(body).toHaveAttribute('data-key-prevented', 'false');
  for (const code of ['ArrowUp', 'Space']) {
    await page.keyboard.down(code);
    await expect(body).toHaveAttribute('data-key-prevented', 'false');
    expect(await state(page)).toEqual(idle);
    await page.keyboard.up(code);
  }
  // Model lost W/Shift keyups: leave them held in the browser driver across
  // Meta release, then deliver stale repeats before a genuine fresh press.
  await page.keyboard.up('MetaLeft');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });

  // Even a UI-consumed Meta event must release keyboard holds, not a Dash
  // pointer hold. Exercise the other Meta key without a gameplay-key repeat.
  await page.evaluate(() => document.addEventListener('keydown', event => {
    if (event.code === 'MetaRight') event.stopPropagation();
  }));
  const box = (await page.getByRole('button', { name: 'Dash' }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.keyboard.down('MetaRight');
  expect(await state(page)).toEqual({ x: 0, y: 0, dash: true });
  await page.mouse.up();
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('MetaRight');
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.down('KeyD');
  expect(await state(page)).toEqual({ x: 1, y: 0, dash: false });
  await page.keyboard.up('KeyD');
});

test('observed Meta events recover missed transitions without dropping stick capture', async ({ page }) => {
  const stickControl = page.locator('#touch-stick');
  const box = (await stickControl.boundingBox())!;
  await rememberPointer(page, '#touch-stick');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
  const pointerOnly = await state(page);
  expect(pointerOnly.x).toBeGreaterThan(0.4);
  const captured = () => stickControl.evaluate(el => el.hasPointerCapture(Number((el as HTMLElement).dataset.pointerId)));
  expect(await captured()).toBe(true);

  // Model missing Meta keydown: a modified event or Meta keyup is the first
  // observable evidence of Command. Include a non-gameplay code and stop
  // propagation at the target to exercise release rather than key acceptance.
  for (const eventType of ['keydown', 'keyup']) {
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    expect((await state(page)).dash).toBe(true);
    await page.evaluate(type => {
      const target = document.activeElement!;
      target.addEventListener(type, event => event.stopPropagation(), { once: true });
      const modified = type === 'keydown';
      target.dispatchEvent(new KeyboardEvent(type, {
        key: modified ? 'x' : 'Meta', code: modified ? 'KeyX' : 'MetaLeft',
        metaKey: modified, bubbles: true, cancelable: true,
      }));
    }, eventType);
    expect(await state(page)).toEqual(pointerOnly);
    expect(await captured()).toBe(true);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
  }
  await page.mouse.up();
  expect(await state(page)).toEqual(idle);
  await page.keyboard.down('KeyW');
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: false });
  await page.keyboard.up('KeyW');
});

test('consumed UI keys and stronger scopes win over activation-only controls', async ({ page }) => {
  await page.evaluate(() => {
    const ui = document.createElement('div');
    ui.style.cssText = 'position:fixed;top:0;left:0';
    ui.innerHTML = `
      <button id="shortcut" type="button">Shortcut</button>
      <div id="toolbar" role="toolbar"><button id="tool-a">A</button><button id="tool-b">B</button></div>
      <div data-game-keys="ui"><div id="custom-scope" tabindex="0">Custom region</div></div>
      <div id="tree" role="tree" tabindex="0" aria-label="Inventory tree"></div>
      <div id="dialog" role="dialog" aria-label="Test dialog"></div>`;
    document.body.appendChild(ui);
    const shortcut = document.getElementById('shortcut')!;
    shortcut.addEventListener('keydown', event => {
      if (event.code === 'KeyW') {
        event.preventDefault();
        shortcut.dataset.used = 'yes';
      }
    });
    shortcut.addEventListener('keydown', event => {
      if (event.code === 'KeyS') document.getElementById('custom-scope')!.focus();
    });
    document.getElementById('toolbar')!.addEventListener('keydown', event => {
      if (event.code === 'ArrowRight') {
        event.preventDefault();
        document.getElementById('tool-b')!.focus();
      }
    });
  });
  const shortcut = page.locator('#shortcut');
  await shortcut.focus();
  await page.keyboard.down('KeyW');
  await expect(shortcut).toHaveAttribute('data-used', 'yes');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  expect((await state(page)).x).toBe(1);
  await page.keyboard.up('KeyD');
  // A handler can move focus before the original key reaches the game listener.
  await page.keyboard.down('KeyS');
  await expect(page.locator('#custom-scope')).toBeFocused();
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyS');
  await page.locator('#tool-a').focus();
  await page.keyboard.down('ArrowRight');
  await expect(page.locator('#tool-b')).toBeFocused();
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('ArrowRight');

  // Existing holds must be released when ownership passes to a composite
  // widget or an explicitly marked UI region, not only a native control.
  for (const selector of ['#tree', '#custom-scope']) {
    await shortcut.focus();
    await page.keyboard.down('ArrowDown');
    expect((await state(page)).y).toBe(1);
    await page.locator(selector).focus();
    expect(await state(page)).toEqual(idle);
    await page.keyboard.down('ArrowDown');
    expect(await state(page)).toEqual(idle);
    await page.keyboard.up('ArrowDown');
  }

  // The actual Dash button is not exempt from an owning ancestor.
  await shortcut.focus();
  await page.keyboard.down('KeyA');
  await page.keyboard.down('ShiftLeft');
  expect(await state(page)).toEqual({ x: -1, y: 0, dash: true });
  await page.evaluate(() => document.getElementById('dialog')!.appendChild(document.getElementById('dash-button')!));
  const dash = page.getByRole('button', { name: 'Dash' });
  await dash.focus();
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ShiftLeft');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ShiftLeft');
  // Its native activation remains available unless the game context is blocked.
  await dash.press('Enter');
  expect((await state(page, 0.2)).dash).toBe(true);
  expect(await state(page)).toEqual(idle);
});

test('blocking game input clears holds and pending activation until play resumes', async ({ page }) => {
  const enable = (enabled: boolean) => page.evaluate(value => window.inputHudFixture.input.setEnabled(value), enabled);
  const dash = page.getByRole('button', { name: 'Dash' });
  const box = (await dash.boundingBox())!;
  await page.keyboard.down('KeyW');
  await dash.evaluate(el => (el as HTMLButtonElement).click());
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
  await enable(false);
  expect(await state(page)).toEqual(idle);
  await page.mouse.up();
  await dash.press('Enter');
  await dash.evaluate(el => (el as HTMLButtonElement).click());
  await page.keyboard.down('KeyD');
  await page.mouse.down();
  expect(await state(page)).toEqual(idle);
  await page.mouse.up();
  await page.keyboard.up('KeyD');
  await enable(true);
  await page.keyboard.down('KeyW'); // repeat of the old hold
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyW');
  expect((await state(page)).y).toBe(-1);
  await page.keyboard.up('KeyW');

  const stickControl = page.locator('#touch-stick');
  const stick = (await stickControl.boundingBox())!;
  await rememberPointer(page, '#touch-stick');
  await page.mouse.move(stick.x + stick.width / 2, stick.y + stick.height / 2);
  await page.mouse.down();
  await page.mouse.move(stick.x + stick.width * 0.8, stick.y + stick.height / 2);
  expect((await state(page)).x).toBeGreaterThan(0.4);
  const captured = () => stickControl.evaluate(el => el.hasPointerCapture(Number((el as HTMLElement).dataset.pointerId)));
  expect(await captured()).toBe(true);
  await enable(false);
  expect(await state(page)).toEqual(idle);
  expect(await captured()).toBe(false);
  await enable(true);
  await page.mouse.move(stick.x + stick.width * 0.7, stick.y + stick.height / 2);
  expect(await state(page)).toEqual(idle);
  await page.mouse.up();
  await dash.press('Enter');
  expect((await state(page, 0.2)).dash).toBe(true);
  expect(await state(page)).toEqual(idle);

  // A real modal uses the same explicit gate; native UI activation must work.
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.id = 'blocking-dialog';
    dialog.innerHTML = '<button type="button" autofocus>Resume</button>';
    dialog.querySelector('button')!.addEventListener('click', () => {
      dialog.close();
      window.inputHudFixture.input.setEnabled(true);
    });
    document.body.appendChild(dialog);
    window.inputHudFixture.input.setEnabled(false);
    dialog.showModal();
  });
  await page.keyboard.down('KeyA');
  expect(await state(page)).toEqual(idle);
  await page.getByRole('button', { name: 'Resume' }).press('Space');
  expect(await page.locator('#blocking-dialog').evaluate(el => (el as HTMLDialogElement).open)).toBe(false);
  await page.keyboard.down('KeyA');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyA');
  await page.keyboard.down('KeyA');
  expect((await state(page)).x).toBe(-1);
  await page.keyboard.up('KeyA');
});

test('focus changes release keyboard holds, not independent pointer input', async ({ page }) => {
  await page.evaluate(() => {
    const editor = document.createElement('input');
    editor.id = 'test-editor';
    // Fixed in view, so focusing it cannot scroll the page under the held mouse.
    editor.style.cssText = 'position:fixed;top:0;left:0';
    document.body.appendChild(editor);
    // A UI listener may consume keyup before it bubbles to the game.
    editor.addEventListener('keyup', event => event.stopPropagation());
  });
  const editor = page.locator('#test-editor');
  const dash = page.getByRole('button', { name: 'Dash' });
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
  const box = (await dash.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await editor.focus();
  expect(await state(page)).toEqual({ x: 0, y: 0, dash: true });
  await page.keyboard.up('ShiftLeft');
  await page.mouse.up();
  expect(await state(page)).toEqual(idle);

  // Returning focus while W is still physically held must not re-arm it on repeat.
  await editor.evaluate(el => (el as HTMLElement).blur());
  await page.keyboard.down('KeyW');
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyW');
  expect((await state(page)).y).toBe(-1);
  await page.keyboard.up('KeyW');

  // Dash still owns native activation even when Space was held before focus.
  await page.keyboard.down('Space');
  expect((await state(page)).dash).toBe(true);
  await dash.focus();
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('Space');
  // Some browsers can synthesize a click on release; exhaust any valid pulse.
  await state(page, 1);
  await page.keyboard.down('KeyD');
  expect((await state(page)).x).toBe(1);
  await dash.evaluate(el => el.addEventListener('keyup', event => event.stopPropagation(), { once: true }));
  await page.keyboard.up('KeyD');
  expect(await state(page)).toEqual(idle);
  await expect(dash).toBeFocused();
});

test('touch Dash capture loss releases the active pointer', async ({ page }, info) => {
  test.skip(!info.project.name.includes('mobile'), 'Native touch capture is covered in mobile Chromium.');
  await rememberPointer(page, '#dash-button');
  const box = (await page.getByRole('button', { name: 'Dash' }).boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const points = (dx: number) => [{ x: x + dx, y, id: 1 }];
  let active = false;
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) });
    active = true;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(5) });
    expect((await state(page)).dash).toBe(true);
    await releaseCapture(page, '#dash-button');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(10) });
    await expect.poll(() => state(page)).toEqual(idle);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    active = false;
    expect(await state(page)).toEqual(idle);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) });
    active = true;
    expect((await state(page)).dash).toBe(true);
  } finally {
    if (active) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  expect(await state(page)).toEqual(idle);
});

test('dispose clears input and removes activation listeners', async ({ page }) => {
  await page.keyboard.down('KeyW');
  await page.getByRole('button', { name: 'Dash' }).evaluate(el => (el as HTMLButtonElement).click());
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
  await page.evaluate(() => window.inputHudFixture.input.dispose());
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await page.getByRole('button', { name: 'Dash' }).evaluate(el => (el as HTMLButtonElement).click());
  expect(await state(page)).toEqual(idle);
  await page.keyboard.up('KeyD');
  const box = (await page.getByRole('button', { name: 'Dash' }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  expect(await state(page)).toEqual(idle);
  await page.mouse.up();
});

test('HUD only announces changed status, not timer or score; comfort preserves feedback', async ({ page }) => {
  await expect(page.getByRole('status')).toHaveText('Collect relays');
  const result = await page.evaluate(() => {
    const { hud } = window.inputHudFixture;
    const observer = new MutationObserver(() => {});
    observer.observe(document.getElementById('hud')!, { subtree: true, childList: true, characterData: true });
    for (let i = 0; i < 10; i++) hud.update(0, 8, 0.1, false);
    const repeated = observer.takeRecords().length;
    hud.update(1, 8, 1.2, false);
    const progress = observer.takeRecords().map(record => (record.target as HTMLElement).id);
    hud.update(8, 8, 2.3, true);
    const complete = observer.takeRecords().map(record => (record.target as HTMLElement).id);
    observer.disconnect();
    const status = document.getElementById('status-line')!;
    const frames = (comfort: boolean) => {
      hud.flashPickup(comfort);
      const animation = status.getAnimations().at(-1)!;
      const result = (animation.effect as KeyframeEffect).getKeyframes();
      animation.cancel();
      return result;
    };
    return { repeated, progress, complete, liveHud: document.getElementById('hud')!.hasAttribute('aria-live'),
      normal: frames(false), reduced: frames(true) };
  });
  expect(result.repeated).toBe(0);
  expect(result.progress.sort()).toEqual(['score-value', 'timer-value']);
  expect(result.complete.sort()).toEqual(['score-value', 'status-line', 'timer-value']);
  expect(result.liveHud).toBe(false);
  expect(result.normal[1].transform).toBe('translateY(-3px)');
  expect(result.reduced[1].transform).toBe('translateY(0px)');
  expect(result.reduced[1].borderLeftColor).toBe(result.normal[1].borderLeftColor);
  await expect(page.getByRole('status')).toHaveText('Relay grid online');
});

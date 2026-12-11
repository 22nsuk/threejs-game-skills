import { expect, test, type Page } from '@playwright/test';

// These cases are written for the scaffold's sample controls and HUD (touch
// stick, Dash button, relay status line). When a game replaces them, port the
// checks to its own controls instead of deleting the file: held input released
// on blur, hidden tab and capture loss; independent input sources; UI/game
// keyboard isolation (activation-only controls keep movement available);
// one activation per gesture; DOM writes and announcements only on change.

const idle = { x: 0, y: 0, dash: false };
const state = (page: Page, delta = 0) => page.evaluate(dt => window.inputHudFixture.state(dt), delta);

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

test.beforeEach(async ({ page }) => {
  // Exercise real input and HUD modules on the actual scaffold markup. Keep
  // the original visual.spec.ts for whole-game integration and rendering.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/src/main.ts', route => route.fulfill({
    contentType: 'application/javascript',
    body: "import '/tests/input-hud.fixture.ts';",
  }));
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.inputHudFixture));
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
  await button.focus();
  const assertPulse = async () => {
    expect((await state(page, 0.1)).dash).toBe(true);
    expect((await state(page, 0.1)).dash).toBe(true);
    expect((await state(page)).dash).toBe(false);
    await expect(button).toBeFocused();
  };
  await button.press('Enter');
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
  const owners = ['test-text', 'test-area', 'test-select', 'test-edit', 'test-widget', 'test-custom', 'test-dialog-button'];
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

test('scroll prevention outside UI does not consume gameplay keys', async ({ page }) => {
  // A document listener runs before the controller's window listener.
  await page.evaluate(() => document.addEventListener('keydown', event => {
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
  }));
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('Space');
  expect(await state(page)).toEqual({ x: 0, y: -1, dash: true });
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('Space');
  expect(await state(page)).toEqual(idle);
  await page.getByRole('button', { name: 'Dash' }).focus();
  await page.keyboard.down('ArrowRight');
  expect(await state(page)).toEqual({ x: 1, y: 0, dash: false });
  await page.keyboard.up('ArrowRight');
  expect(await state(page)).toEqual(idle);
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

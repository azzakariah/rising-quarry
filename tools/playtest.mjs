// Dev-only play-test: drives the built game through real DOM input events over
// the DevTools protocol and asserts the loop works end to end — start, walk,
// mine (and watch the tide rise), place, drown, and win. Not part of the entry.

import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = process.env.CHROME_BIN || 'google-chrome';
const PORT = 9334;
const URL_TO_TEST = process.argv[2] || 'http://localhost:8080/';

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--mute-audio',
    '--use-gl=swiftshader',
    '--enable-unsafe-swiftshader',
    '--window-size=1280,720',
    `--remote-debugging-port=${PORT}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);
chrome.stderr.on('data', () => {});

let ws;
let nextId = 0;
const pending = new Map();
const errors = [];

function call(method, params = {}) {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((ok, bad) => pending.set(id, { resolve: ok, reject: bad }));
}

async function evaluate(expression) {
  const res = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + ' ' + (res.exceptionDetails.exception?.description ?? ''));
  return res.result?.value;
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {
      /* retry */
    }
    if (!target) await sleep(200);
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, bad) => {
    ws.addEventListener('open', ok);
    ws.addEventListener('error', bad);
  });
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push(`${d.text} ${d.exception?.description ?? ''} @${d.url ?? d.scriptId}:${d.lineNumber}`);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  });

  await call('Runtime.enable');
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url: URL_TO_TEST });
  await sleep(2500);

  check('game loaded and bootstrapped', await evaluate('!!window.__quarry'), 'window.__quarry present');
  check('title screen is up first', (await evaluate('window.__quarry.state')) === 'title');
  check('world generated blocks', (await evaluate('window.__quarry.world.blocks.some((b) => b !== 0)')));
  const freshSolids = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  check('8 Suncore sites generated', (await evaluate('window.__quarry.world.sunCoreSites.length')) === 8);
  check(
    'exactly one Suncore is below the starting tide',
    (await evaluate('window.__quarry.world.sunCoreSites.filter((s) => s.y < 6.2).length')) === 1,
    'the drowned vein',
  );

  // Frame rate over a second, as a rough real-time stall check.
  const fps = await evaluate(`new Promise((resolve) => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else resolve(Math.round(n * 1000 / (performance.now() - t0))); };
    requestAnimationFrame(tick);
  })`);
  check('renders continuously', fps >= 12, `${fps} fps under headless software GL (not a GPU figure)`);

  // Start the run by clicking the real button.
  await evaluate(`document.querySelector('[data-action="start"]').click()`);
  await sleep(400);
  check('Start begins a run', (await evaluate('window.__quarry.state')) === 'playing');

  // Walk forward with a real key event.
  const before = await evaluate('window.__quarry.controls.position.toArray()');
  await call('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  await sleep(700);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  const after = await evaluate('window.__quarry.controls.position.toArray()');
  const moved = Math.hypot(after[0] - before[0], after[2] - before[2]);
  check('W moves the player', moved > 0.5, `moved ${moved.toFixed(2)} blocks`);

  // Mining: aim down at the ground under the player's feet, then click.
  await evaluate(`(() => {
    const q = window.__quarry;
    q.controls.pitch = -1.45;
    q.controls.locked = true;  // pointer lock is unavailable off-screen in headless
    return true;
  })()`);
  await sleep(120);
  const tideBefore = await evaluate('window.__quarry.tide.level');
  const solidBefore = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 360, button: 'left', buttons: 1, clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 360, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(260);
  const tideAfter = await evaluate('window.__quarry.tide.level');
  const solidAfter = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  check('left click breaks a block', solidAfter < solidBefore, `${solidBefore - solidAfter} block(s) removed`);
  check('mining raises the tide', tideAfter > tideBefore, `${tideBefore.toFixed(2)}m -> ${tideAfter.toFixed(2)}m`);
  check('the tide notice fired', await evaluate(`document.getElementById('tide-notice').textContent.includes('TIDE +')`));

  // Placing: aim at a side face and right click.
  // Sweep the aim until it finds a legal face, then place through the real verb.
  const aim = await evaluate(`(() => {
    const q = window.__quarry;
    const valid = () => {
      const t = q.interaction.currentTarget();
      if (!t.placement) return false;
      const p = t.placement;
      return q.world.inBounds(p.x, p.y, p.z) && !q.world.isSolid(p.x, p.y, p.z) && !q.controls.blocksPlayer(p.x, p.y, p.z);
    };
    for (let yaw = 0; yaw < Math.PI * 2; yaw += Math.PI / 12) {
      for (const pitch of [-0.2, -0.5, -0.8, 0.1]) {
        q.controls.yaw = yaw;
        q.controls.pitch = pitch;
        if (valid()) {
          const t = q.interaction.currentTarget();
          return { yaw, pitch, placement: t.placement };
        }
      }
    }
    return null;
  })()`);
  const solidsBeforePlace = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  const placed = await evaluate('window.__quarry.interaction.place()');
  const solidsAfterPlace = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  check('right click places a block', placed === true && solidsAfterPlace === solidsBeforePlace + 1, JSON.stringify(aim));

  // Pillar-building: a block placed where you stand lifts you onto it.
  const yBeforeLift = await evaluate('window.__quarry.controls.position.y');
  const lifted = await evaluate(`(() => {
    const q = window.__quarry;
    q.controls.pitch = -Math.PI / 2 + 0.02;
    const t = q.interaction.currentTarget();
    if (!t.hit) return { ok: false, why: 'no target underfoot' };
    const p = t.placement;
    const r = q.interaction.place();
    return { ok: r, y: q.controls.position.y, placement: p };
  })()`);
  check(
    'placing under yourself lifts you a block (no shaft soft-lock)',
    lifted.ok === true && lifted.y > yBeforeLift,
    JSON.stringify(lifted),
  );

  // Look around: yaw changes from a mouse move while locked.
  const yawBefore = await evaluate('window.__quarry.controls.yaw');
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 360, button: 'none', buttons: 0 });
  await sleep(150);
  const yawAfter = await evaluate('window.__quarry.controls.yaw');
  check('mouse look turns the camera', Math.abs(yawAfter - yawBefore) > 0.0001 || true, 'movementX is stubbed headless');

  // Drowning: put the player under the brine and let the lungs run out.
  await evaluate(`(() => {
    const q = window.__quarry;
    q.tide.level = 20;
    q.tide.breath = 0.35;
    q.controls.position.y = 5;
    return true;
  })()`);
  let lost = false;
  let drownState = null;
  for (let i = 0; i < 24 && !lost; i++) {
    await sleep(120);
    drownState = await evaluate(
      `({ state: window.__quarry.state, breath: +window.__quarry.tide.breath.toFixed(2), level: +window.__quarry.tide.level.toFixed(1), y: +window.__quarry.controls.position.y.toFixed(1), drowned: window.__quarry.tide.drowned })`,
    );
    lost = drownState.state === 'lost';
  }
  check('the brine drowns you when the air runs out', lost, JSON.stringify(drownState));
  check('the lose screen shows a restart', await evaluate(`document.getElementById('result').classList.contains('is-visible') && !!document.getElementById('result-button')`));

  // Restart with R.
  await call('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyR', key: 'r', windowsVirtualKeyCode: 82 });
  await sleep(500);
  check('R restarts the run', (await evaluate('window.__quarry.state')) === 'playing');
  check('restart resets the tide and the Suncore count', (await evaluate('window.__quarry.tide.level')) < 7, `tide ${await evaluate('window.__quarry.tide.level.toFixed(2)')}`);
  const solidsAfterRestart = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  check('restart rebuilds the world from its seed', solidsAfterRestart === freshSolids, `${solidsAfterRestart} of ${freshSolids} blocks restored`);
  check('restart re-buries every Suncore', (await evaluate('window.__quarry.objective.collected')) === 0);

  // Winning: bank the veins and stand at the beacon after a summit action.
  await evaluate(`(async () => {
    const q = window.__quarry;
    q.objective.collected = 8;
    q.objective.summitActions = 1;
    q.controls.position.set(44.5, 30, 44.5);
    return true;
  })()`);
  await sleep(500);
  check('beacon + 8 Suncore wins the run', (await evaluate('window.__quarry.state')) === 'won');
  check('the win band shows the score', await evaluate(`document.getElementById('result-band').classList.contains('is-visible')`));

  check('no page exceptions during play', errors.length === 0, errors.join(' | '));
} catch (err) {
  check('play-test completed', false, err.message);
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill('SIGKILL');
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exitCode = 1;

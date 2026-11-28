// Dev-only play-test: drives the built game through real DOM input events over
// the DevTools protocol and asserts the loop works end to end — title, start,
// walk, mine (and watch the tide rise), place, drown, restart, win. Not part of
// the entry; only game/ and screenshots/ are handed in.

import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = process.env.CHROME_BIN || 'google-chrome';
const PORT = 9334;
const TARGET = process.argv[2] || 'http://localhost:8080/';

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
const pageErrors = [];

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
      pageErrors.push(`${d.text} ${d.exception?.description ?? ''}`);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      pageErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  });

  await call('Runtime.enable');
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url: TARGET });
  await sleep(2600);

  check('game booted', await evaluate('!!window.__quarry'));
  check('title screen first', (await evaluate('window.__quarry.state')) === 'title');
  const solids0 = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  check('world generated solid blocks', solids0 > 50000, `${solids0} blocks`);
  check('8 Suncore veins', (await evaluate('window.__quarry.world.sunCoreSites.length')) === 8);
  check(
    'exactly one Suncore below the starting tide',
    (await evaluate('window.__quarry.world.sunCoreSites.filter((s) => s.y < 6.2).length')) === 1,
  );

  const fps = await evaluate(`new Promise((resolve) => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else resolve(Math.round(n * 1000 / (performance.now() - t0))); };
    requestAnimationFrame(tick);
  })`);
  check('renders continuously', fps >= 10, `${fps} fps under headless software GL`);

  await evaluate(`document.querySelector('[data-action="start"]').click()`);
  await sleep(500);
  check('Start begins a run', (await evaluate('window.__quarry.state')) === 'playing');
  check('HUD is visible', await evaluate(`!document.getElementById('hud').classList.contains('is-hidden')`));

  const before = await evaluate('window.__quarry.controls.position.toArray()');
  await call('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  await sleep(700);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  const after = await evaluate('window.__quarry.controls.position.toArray()');
  const moved = Math.hypot(after[0] - before[0], after[2] - before[2]);
  check('W moves the player', moved > 0.5, `${moved.toFixed(2)} blocks`);

  await evaluate(`(() => {
    const q = window.__quarry;
    q.controls.pitch = -1.45;
    q.controls.locked = true;
    return true;
  })()`);
  await sleep(150);
  const tideBefore = await evaluate('window.__quarry.tide.level');
  const solidsBeforeMine = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 360, button: 'left', buttons: 1, clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 360, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(300);
  const tideAfter = await evaluate('window.__quarry.tide.level');
  const solidsAfterMine = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  check('left click breaks a block', solidsAfterMine < solidsBeforeMine, `${solidsBeforeMine - solidsAfterMine} removed`);
  check('mining raises the tide', tideAfter > tideBefore, `${tideBefore.toFixed(2)}m -> ${tideAfter.toFixed(2)}m`);
  check('the tide notice fired', await evaluate(`document.getElementById('tide-notice').textContent.includes('TIDE +')`));

  const placement = await evaluate(`(() => {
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
        if (valid()) return { yaw: +yaw.toFixed(2), pitch };
      }
    }
    return null;
  })()`);
  const solidsBeforePlace = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  const placed = await evaluate('window.__quarry.interaction.place() !== null');
  const solidsAfterPlace = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  check('right click places a block', placed === true && solidsAfterPlace === solidsBeforePlace + 1, JSON.stringify(placement));

  const lift = await evaluate(`(() => {
    const q = window.__quarry;
    q.controls.pitch = -Math.PI / 2 + 0.02;
    const before = q.controls.position.y;
    const ok = q.interaction.place() !== null;
    return { ok, before, after: q.controls.position.y };
  })()`);
  check('placing under yourself lifts you a block', lift.ok === true && lift.after > lift.before, JSON.stringify(lift));

  const breath0 = await evaluate('window.__quarry.tide.breath');
  await evaluate(`(() => { const q = window.__quarry; q.tide.level = 20; q.tide.breath = 0.35; q.controls.position.y = 5; return true; })()`);
  let drowned = false;
  let drownState = null;
  for (let i = 0; i < 30 && !drowned; i++) {
    await sleep(120);
    drownState = await evaluate(`({ state: window.__quarry.state, breath: +window.__quarry.tide.breath.toFixed(2), drowned: window.__quarry.tide.drowned })`);
    drowned = drownState.state === 'lost';
  }
  check('underwater drains breath', breath0 <= 8);
  check('the brine drowns you when the air runs out', drowned, JSON.stringify(drownState));
  check('the lose screen offers a restart', await evaluate(`document.getElementById('result').classList.contains('is-lost')`));

  await call('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyR', key: 'r', windowsVirtualKeyCode: 82 });
  await sleep(900);
  check('R restarts the run', (await evaluate('window.__quarry.state')) === 'playing');
  check('restart resets the tide', (await evaluate('window.__quarry.tide.level')) < 7);
  const solidsAfterRestart = await evaluate('window.__quarry.world.blocks.reduce((n, b) => n + (b ? 1 : 0), 0)');
  check('restart rebuilds the seeded island', solidsAfterRestart === solids0, `${solidsAfterRestart} vs ${solids0}`);
  check('restart re-buries every Suncore', (await evaluate('window.__quarry.objective.collected')) === 0);
  check('restart restores the Suncore glows', await evaluate('window.__quarry.renderer.suncoreVisuals.every((v) => v.group.visible)'));

  await evaluate(`(() => {
    const q = window.__quarry;
    q.objective.collected = 8;
    q.objective.summitActions = 1;
    q.controls.position.set(64.5, 31, 64.5);
    return true;
  })()`);
  await sleep(600);
  check('8 Suncore + beacon wins the run', (await evaluate('window.__quarry.state')) === 'won');
  check('the win band is up', await evaluate(`document.getElementById('result-band').classList.contains('is-visible')`));
  check('the win band shows the score', await evaluate(`document.getElementById('result-band').textContent.includes('SUNCORE 8/8')`));

  await evaluate(`document.querySelector('.band-restart').click()`);
  await sleep(900);
  check('PLAY AGAIN starts a fresh run', (await evaluate('window.__quarry.state')) === 'playing');

  check('no page exceptions during play', pageErrors.length === 0, pageErrors.join(' | '));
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

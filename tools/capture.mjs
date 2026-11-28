// Dev-only screenshot/console probe: drives headless Chrome over the DevTools
// protocol so a staged scene can be captured exactly as a browser draws it, and
// any console error or page exception is reported instead of silently lost.
// Not part of the entry: only game/ and screenshots/ are handed in.

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = process.env.CHROME_BIN || 'google-chrome';
const PORT = 9333;
const WIDTH = Number(process.env.SHOT_W || 1280);
const HEIGHT = Number(process.env.SHOT_H || 720);

function launch() {
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    '--use-gl=swiftshader',
    '--enable-unsafe-swiftshader',
    `--remote-debugging-port=${PORT}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    ...(process.env.EXTRA_CHROME_ARGS ? process.env.EXTRA_CHROME_ARGS.split(' ') : []),
    'about:blank',
  ];
  const proc = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderr.on('data', () => {});
  return proc;
}

async function targetInfo() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  throw new Error('Chrome debugging endpoint never came up');
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    const events = [];
    let nextId = 0;
    ws.addEventListener('open', () => resolve({ ws, pending, events, call, on }));
    ws.addEventListener('error', (err) => reject(err));
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve: ok, reject: bad } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) bad(new Error(msg.error.message));
        else ok(msg.result);
        return;
      }
      if (msg.method) events.push(msg);
    });
    function call(method, params = {}) {
      const id = ++nextId;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((ok, bad) => pending.set(id, { resolve: ok, reject: bad }));
    }
    function on(handler) {
      events.push(handler);
    }
  });
}

const url = process.argv[2];
const out = process.argv[3];
const readyExpr = process.argv[4] || 'window.__shotReady === true';

const chrome = launch();
let client;
try {
  const page = await targetInfo();
  client = await connect(page.webSocketDebuggerUrl);
  const { call, ws } = client;

  const problems = [];
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.consoleAPICalled') {
      const type = msg.params.type;
      const text = msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ');
      if (type === 'error') problems.push(`console.error: ${text}`);
      else console.log(`  [${type}] ${text}`);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      problems.push(`exception: ${d.text} ${d.exception?.description ?? ''}`);
    }
    if (msg.method === 'Log.entryAdded') {
      const e = msg.params.entry;
      if (e.level === 'error') problems.push(`log: ${e.text} ${e.url ?? ''}`);
    }
  });

  await call('Runtime.enable');
  await call('Log.enable');
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

  await call('Page.navigate', { url });
  let ready = false;
  for (let i = 0; i < 70; i++) {
    await sleep(150);
    const res = await call('Runtime.evaluate', { expression: readyExpr, returnByValue: true });
    if (res.result?.value === true) {
      ready = true;
      break;
    }
  }
  await sleep(350);
  const shot = await call('Page.captureScreenshot', { format: 'jpeg', quality: 82, captureBeyondViewport: false });
  const dir = out.replace(/\/[^/]+$/, '');
  mkdirSync(dir, { recursive: true });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log(`ready=${ready} wrote ${out} (${Buffer.from(shot.data, 'base64').length} bytes)`);
  if (problems.length) {
    console.log('PROBLEMS:');
    for (const p of problems) console.log(`  - ${p}`);
  } else {
    console.log('no console errors');
  }
} catch (err) {
  console.error('capture failed:', err.message);
  process.exitCode = 1;
} finally {
  try {
    client?.ws.close();
  } catch {}
  chrome.kill('SIGKILL');
}

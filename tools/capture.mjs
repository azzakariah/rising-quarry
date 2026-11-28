// Dev-only screenshot probe: launches headless Chrome, waits for a staged scene
// to say it is ready, captures one JPEG at 1280x720, and reports every console
// error or page exception instead of swallowing it. Only game/ and screenshots/
// are handed in; this file is not part of the entry.
//
//   node tools/capture.mjs <url> <out.jpg> [readyExpression]
//
// Env: CHROME_BIN, SHOT_W, SHOT_H, EXTRA_CHROME_ARGS.

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

const CHROME = process.env.CHROME_BIN || 'google-chrome';
const PORT = 9333;
const WIDTH = Number(process.env.SHOT_W || 1280);
const HEIGHT = Number(process.env.SHOT_H || 720);
const [url, out, readyExpression = 'window.__shotReady === true'] = process.argv.slice(2);

const browser = spawn(
  CHROME,
  [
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
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);
browser.stderr.on('data', () => {});

async function findPage() {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = targets.find((target) => target.type === 'page');
      if (page) return page;
    } catch {
      /* Chrome is still starting */
    }
    await wait(200);
  }
  throw new Error('Chrome never exposed its debugging page');
}

let socket;
let sequence = 0;
const waiting = new Map();
const problems = [];

function send(method, params = {}) {
  const id = ++sequence;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true });
  return result.result?.value;
}

try {
  const page = await findPage();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', reject);
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && waiting.has(message.id)) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
      return;
    }
    if (message.method === 'Runtime.consoleAPICalled') {
      const text = message.params.args.map((arg) => arg.value ?? arg.description ?? arg.type).join(' ');
      if (message.params.type === 'error') problems.push(`console.error: ${text}`);
      else console.log(`  [${message.params.type}] ${text}`);
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      problems.push(`exception: ${detail.text} ${detail.exception?.description ?? ''}`);
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      problems.push(`log: ${message.params.entry.text}`);
    }
  });

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });

  let ready = false;
  for (let attempt = 0; attempt < 80 && !ready; attempt++) {
    await wait(150);
    ready = (await evaluate(readyExpression)) === true;
  }
  await wait(400);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82, captureBeyondViewport: false });
  const bytes = Buffer.from(shot.data, 'base64');
  mkdirSync(out.replace(/\/[^/]+$/, ''), { recursive: true });
  writeFileSync(out, bytes);
  console.log(`ready=${ready} wrote ${out} (${bytes.length} bytes)`);

  if (problems.length > 0) {
    console.log('PROBLEMS:');
    for (const problem of problems) console.log(`  - ${problem}`);
  } else {
    console.log('no console errors');
  }
} catch (error) {
  console.error(`capture failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  try {
    socket?.close();
  } catch {}
  browser.kill('SIGKILL');
}

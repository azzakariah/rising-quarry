// 28 Nov revision: boot path unchanged; ?shot= stages the monotonic tide 6.1-9.6-14.8-26.5 sheet and its first-person cues.
// Boot: build the fixed island, hand the camera to a staged scene when ?shot=
// is present (so the screenshot pass is reproducible), and otherwise raise the
// title card. The session is exposed as window.__quarry for the dev probes.

import { GameSession } from './game-session.js';
import { stageFromQuery } from './shots.js';

const canvas = document.getElementById('quarry-canvas');
const session = new GameSession(canvas);
session.hud.onRestart = () => session.startRun();

window.__quarry = session;

const staged = stageFromQuery(session);
if (staged) {
  console.info(`[rising-quarry] staged shot: ${staged}`);
} else {
  window.__shotReady = true;
}

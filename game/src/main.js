// Boot: build the fixed island, start the session, then hand the camera to a
// staged scene when ?shot= is present so the screenshot pass is reproducible.

import { GameSession } from './game-session.js';
import { stageFromQuery } from './shots.js';

const canvas = document.getElementById('quarry-canvas');
const session = new GameSession(canvas);

// A debug handle for the screenshot pass; the game never depends on it.
window.__quarry = session;

const shot = stageFromQuery(session);
if (shot) {
  console.info(`[rising-quarry] staged shot: ${shot}`);
} else {
  window.__shotReady = true;
}

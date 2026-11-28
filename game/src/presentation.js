// Everything the player reads: the title card, the two big HUD counters (the
// Suncore tally and the tide height), the tide-jolt notice, the breath bar, and
// the result band. Big type, few numbers, no paragraphs mid-run.

import { SUN, TIDE } from './config.js';

/** Chunky pixel icons for the hotbar, drawn on a 16x16 grid. */
const SLOT_ICONS = {
  pickaxe: `<svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="7" y="5" width="2" height="10" fill="#7a5232"/>
    <rect x="6" y="12" width="3" height="2" fill="#5d3d24"/>
    <rect x="4" y="2" width="8" height="2" fill="#b9cbd6"/>
    <rect x="2" y="3" width="3" height="2" fill="#9fb2be"/>
    <rect x="11" y="3" width="3" height="2" fill="#9fb2be"/>
    <rect x="7" y="4" width="2" height="2" fill="#4c3a2c"/>
  </svg>`,
  sand: `<svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="3" width="10" height="3" fill="#f3cd8a"/>
    <rect x="3" y="5" width="10" height="8" fill="#dca85c"/>
    <rect x="3" y="11" width="10" height="2" fill="#b5853f"/>
    <rect x="5" y="8" width="2" height="2" fill="#c2914a"/>
    <rect x="9" y="7" width="2" height="2" fill="#c2914a"/>
  </svg>`,
  stone: `<svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="3" width="10" height="3" fill="#9db3a4"/>
    <rect x="3" y="5" width="10" height="8" fill="#6d9689"/>
    <rect x="3" y="11" width="10" height="2" fill="#516f66"/>
    <rect x="5" y="7" width="3" height="2" fill="#5c8075"/>
    <rect x="9" y="9" width="2" height="2" fill="#5c8075"/>
  </svg>`,
  slate: `<svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="3" width="10" height="3" fill="#a9b5c9"/>
    <rect x="3" y="5" width="10" height="8" fill="#8490a5"/>
    <rect x="3" y="11" width="10" height="2" fill="#5d687c"/>
    <rect x="4" y="7" width="3" height="2" fill="#74809a"/>
  </svg>`,
  causeway: `<svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="3" width="10" height="3" fill="#f0d9b0"/>
    <rect x="3" y="5" width="10" height="8" fill="#dcc79c"/>
    <rect x="3" y="11" width="10" height="2" fill="#b09a6f"/>
    <rect x="6" y="6" width="1" height="6" fill="#c2ad81"/>
    <rect x="9" y="6" width="1" height="6" fill="#c2ad81"/>
  </svg>`,
  suncore: `<svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="7" y="2" width="2" height="12" fill="#ffd85e"/>
    <rect x="5" y="4" width="6" height="8" fill="#ffd85e"/>
    <rect x="3" y="6" width="10" height="4" fill="#ffc23c"/>
    <rect x="7" y="6" width="2" height="4" fill="#fff6c9"/>
  </svg>`,
};

export function formatClock(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(whole / 60);
  const ss = String(whole % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** The win band and the drowned panel share one function so they cannot drift. */
export function showRunResult(hud, kind, data) {
  if (kind === 'won') {
    hud.showVictorySummary(data);
  } else {
    hud.showFloodedSummary(data);
  }
}

export class QuarryHUD {
  constructor() {
    this.root = document.getElementById('hud');
    this.suncore = document.getElementById('hud-suncore-value');
    this.tide = document.getElementById('hud-tide-value');
    this.tideFill = document.getElementById('hud-tide-fill');
    this.arrow = document.getElementById('hud-tide-arrow');
    this.hotbar = document.getElementById('hotbar');
    this.altitude = document.getElementById('hud-altitude');
    this.clock = document.getElementById('hud-clock');
    this.score = document.getElementById('hud-score');
    this.notice = document.getElementById('tide-notice');
    this.banner = document.getElementById('banner');
    this.breath = document.getElementById('breath');
    this.breathFill = document.getElementById('breath-fill');
    this.title = document.getElementById('title-screen');
    this.result = document.getElementById('result');
    this.resultPanel = document.getElementById('result-panel');
    this.resultBand = document.getElementById('result-band');
    this.resultTitle = document.getElementById('result-title');
    this.resultReason = document.getElementById('result-reason');
    this.resultStats = document.getElementById('result-stats');
    this.photoTag = document.getElementById('photo-tag');
    this.onRestart = null;
    this.bannerTimer = 0;

    for (const button of document.querySelectorAll('[data-action="start"], [data-action="restart"]')) {
      button.addEventListener('click', () => this.onRestart?.());
    }
  }

  setVisible(visible) {
    this.root.classList.toggle('is-hidden', !visible);
  }

  setSuncore(count, total) {
    this.suncore.textContent = `${count}/${total}`;
    this.suncore.parentElement.classList.toggle('is-complete', count >= total);
  }

  setTide(level) {
    this.tide.textContent = `${level.toFixed(1)}m`;
    const margin = Math.max(0, TIDE.highWaterMark - level);
    this.arrow.style.opacity = margin < 4 ? '1' : '0.9';
    this.arrow.classList.toggle('is-critical', margin < 4);
    const filled = Math.max(0, Math.min(1, level / TIDE.highWaterMark));
    this.tideFill.style.transform = `scaleX(${filled})`;
  }

  /** Show the voxel hotbar: nine slots with the selected one holding the held item. */
  setHotbar(items, selected = 0) {
    this.hotbar.innerHTML = items
      .map((item, index) => {
        const icon = item ? SLOT_ICONS[item] : '';
        const count = item === 'sand' ? '<span class="hotbar-count">14</span>' : item === 'causeway' ? '<span class="hotbar-count">6</span>' : '';
        return `<span class="hotbar-slot${index === selected ? ' is-selected' : ''}">${icon}${count}</span>`;
      })
      .join('');
    this.hotbar.classList.add('is-visible');
  }

  hideHotbar() {
    this.hotbar.classList.remove('is-visible');
  }

  setAltitude(y) {
    this.altitude.textContent = `ALT ${y.toFixed(1)}m`;
  }

  setClock(seconds) {
    this.clock.textContent = formatClock(seconds);
  }

  setScore(points) {
    this.score.textContent = `SCORE ${points}`;
  }

  setBreath(fraction, visible) {
    this.breath.classList.toggle('is-visible', visible);
    this.breathFill.style.transform = `scaleX(${Math.max(0, Math.min(1, fraction))})`;
    this.breath.classList.toggle('is-low', fraction < 0.34);
  }

  showTideNotice(gained, holdMilliseconds = 900) {
    this.notice.textContent = `TIDE +${(gained * 100).toFixed(0)}cm ▲`;
    this.notice.classList.remove('is-visible');
    // Force a reflow so the pop animation restarts on a rapid second mine.
    void this.notice.offsetWidth;
    this.notice.classList.add('is-visible');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.classList.remove('is-visible'), holdMilliseconds);
  }

  showBanner(text, milliseconds = 2600) {
    this.banner.textContent = text;
    this.banner.classList.add('is-visible');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => this.banner.classList.remove('is-visible'), milliseconds);
  }

  showTitle(visible) {
    this.title.classList.toggle('is-hidden', !visible);
  }

  setPhotoMode(active) {
    this.photoTag.classList.toggle('is-visible', active);
  }

  hideResult() {
    this.result.classList.remove('is-visible');
    this.result.classList.remove('is-won', 'is-lost');
    this.resultBand.classList.remove('is-visible');
    this.resultPanel.classList.remove('is-visible');
  }

  showVictorySummary(data) {
    this.result.classList.add('is-visible', 'is-won');
    this.resultPanel.classList.remove('is-visible');
    this.resultBand.classList.add('is-visible');
    const collected = `${data.collected}/${data.total}`;
    this.resultBand.innerHTML = `
      <div class="band-main">
        <span class="band-suncore">SUNCORE ${collected}</span>
        <span class="band-sep">·</span>
        <span class="band-time">${formatClock(data.elapsed)}</span>
      </div>
      <div class="band-score">SCORE ${data.score}</div>
      <div class="band-sub">THE BEACON TOOK YOU IN · THE BRINE FROZE BELOW</div>
      <button class="band-restart" type="button" data-action="restart-band">PLAY AGAIN</button>`;
    const again = this.resultBand.querySelector('.band-restart');
    again.addEventListener('click', () => this.onRestart?.());
  }

  showFloodedSummary(data) {
    this.result.classList.add('is-visible', 'is-lost');
    this.resultBand.classList.remove('is-visible');
    this.resultPanel.classList.add('is-visible');
    this.resultTitle.textContent = 'THE BRINE TOOK YOU';
    this.resultReason.textContent =
      data.collected >= data.total
        ? 'Eight Suncores banked, but the last climb was under water. The beacon was right there.'
        : 'Your air ran out below the waterline. Mining lifts the tide: build your route up, not out.';
    this.resultStats.innerHTML = `
      <span>SUNCORE <b>${data.collected}/${data.total}</b></span>
      <span>TIME <b>${formatClock(data.elapsed)}</b></span>
      <span>SCORE <b>${data.score}</b></span>`;
    const button = this.resultPanel.querySelector('[data-action="restart"]');
    if (button) button.textContent = 'RESTART (R)';
  }
}

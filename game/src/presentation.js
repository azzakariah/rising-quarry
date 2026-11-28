// Everything the player reads: the title card, the two big HUD counters (the
// Suncore tally and the tide height), the tide-jolt notice, the breath bar, and
// the result band. Big type, few numbers, no paragraphs mid-run.

import { SUN, TIDE } from './config.js';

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
    this.arrow = document.getElementById('hud-tide-arrow');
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

// The screen furniture: the always-on readouts, the big "TIDE +1" flash when a
// mine costs you sea, the breath bar under the water, and the two run results.
// The win state is a band across the bottom third, never a full-screen panel, so
// the drowned island stays visible behind the payoff.

import { SUN, TIDE, TERRAIN } from './config.js';

const pad2 = (n) => String(Math.floor(n)).padStart(2, '0');

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${pad2(s)}`;
}

export class QuarryHUD {
  constructor(root = document) {
    this.root = root;
    this.el = {
      hud: root.getElementById('hud'),
      suncore: root.getElementById('hud-suncore'),
      tide: root.getElementById('hud-tide'),
      tideArrow: root.getElementById('hud-tide-arrow'),
      altitude: root.getElementById('hud-altitude'),
      score: root.getElementById('hud-score'),
      clock: root.getElementById('hud-clock'),
      notice: root.getElementById('tide-notice'),
      banner: root.getElementById('banner'),
      breath: root.getElementById('breath'),
      breathFill: root.getElementById('breath-fill'),
      crosshair: root.getElementById('crosshair'),
      hint: root.getElementById('hint'),
      beacon: root.getElementById('hud-beacon'),
      tint: root.getElementById('brine-tint'),
      title: root.getElementById('title-screen'),
      result: root.getElementById('result'),
      resultBand: root.getElementById('result-band'),
      resultPanel: root.getElementById('result-panel'),
      resultTitle: root.getElementById('result-title'),
      resultReason: root.getElementById('result-reason'),
      resultStats: root.getElementById('result-stats'),
      resultButton: root.getElementById('result-button'),
      photoTag: root.getElementById('photo-tag'),
    };
    this.noticeTimer = 0;
    this.bannerTimer = 0;
    this.cache = {};
    this.lastBreath = -1;
  }

  setVisible(visible) {
    this.el.hud.classList.toggle('is-visible', visible);
    this.el.crosshair.classList.toggle('is-visible', visible);
  }

  setSuncores(count, total = SUN.count) {
    const text = `SUNCORE ${count}/${total}`;
    if (this.cache.suncore === text) return;
    this.cache.suncore = text;
    this.el.suncore.querySelector('.hud-value').textContent = text;
    this.el.suncore.classList.toggle('is-full', count >= total);
  }

  setTide(level, peak) {
    const metres = level.toFixed(1);
    if (this.cache.tide !== metres) {
      this.cache.tide = metres;
      this.el.tide.querySelector('.hud-value').textContent = `TIDE ${metres}m`;
    }
    const pressure = Math.max(0, Math.min(1, (level - TIDE.start) / (TERRAIN.highWater - TIDE.start)));
    this.el.tide.style.setProperty('--pressure', pressure.toFixed(3));
  }

  setAltitude(y) {
    const text = `ALT ${y.toFixed(1)}m`;
    if (this.cache.altitude === text) return;
    this.cache.altitude = text;
    this.el.altitude.textContent = text;
  }

  setScore(score, elapsed) {
    const scoreText = `SCORE ${score}`;
    if (this.cache.score !== scoreText) {
      this.cache.score = scoreText;
      this.el.score.textContent = scoreText;
    }
    const clockText = formatClock(elapsed);
    if (this.cache.clock !== clockText) {
      this.cache.clock = clockText;
      this.el.clock.textContent = clockText;
    }
  }

  setBeaconHint(text) {
    if (this.cache.beacon === text) return;
    this.cache.beacon = text;
    this.el.beacon.textContent = text;
    this.el.beacon.classList.toggle('is-empty', !text);
  }

  /** The loud one: centre-screen, huge, whenever a mine lifts the water. */
  notifyTideLift(gain) {
    const shown = gain >= 0.05 ? gain.toFixed(1).replace(/\.0$/, '') : gain.toFixed(2);
    this.el.notice.textContent = `TIDE +${shown} ▲`;
    this.el.notice.classList.add('is-firing');
    this.noticeTimer = 1.15;
    this.el.tide.classList.add('is-pulsing');
    window.setTimeout(() => this.el.tide.classList.remove('is-pulsing'), 320);
  }

  notifyPlacement(name) {
    this.el.notice.textContent = `SET ${name.toUpperCase()}`;
    this.el.notice.classList.add('is-firing', 'is-quiet');
    this.noticeTimer = 0.7;
  }

  announceSuncore(count, total, drowned) {
    this.el.banner.textContent = drowned ? `DROWNED VEIN · SUNCORE ${count}/${total}` : `SUNCORE ${count}/${total}`;
    this.el.banner.classList.add('is-firing');
    this.bannerTimer = 1.9;
  }

  announceSummitArmed() {
    this.el.banner.textContent = 'THE BEACON ANSWERS YOUR HANDS';
    this.el.banner.classList.add('is-firing');
    this.bannerTimer = 2.2;
  }

  showBreath(fraction, inBrine, submerged) {
    const visible = inBrine;
    this.el.breath.classList.toggle('is-visible', visible);
    this.el.breath.classList.toggle('is-critical', fraction < 0.34);
    if (visible) {
      const pct = Math.round(Math.max(0, fraction) * 100);
      if (pct !== this.lastBreath) {
        this.lastBreath = pct;
        this.el.breathFill.style.width = `${pct}%`;
      }
      this.el.tint.classList.toggle('is-visible', submerged);
    } else if (this.el.tint.classList.contains('is-visible')) {
      this.el.tint.classList.remove('is-visible');
    }
  }

  showTitle(visible) {
    this.el.title.classList.toggle('is-visible', visible);
  }

  /** "Click to look" while the mouse is free during a run. */
  setLookHint(visible) {
    this.el.hint.classList.toggle('is-visible', visible);
  }

  setPhotoMode(active) {
    this.el.photoTag.classList.toggle('is-visible', active);
    this.el.crosshair.classList.toggle('is-photo', active);
  }

  tick(dt) {
    if (this.noticeTimer > 0) {
      this.noticeTimer -= dt;
      if (this.noticeTimer <= 0) this.el.notice.classList.remove('is-firing', 'is-quiet');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.el.banner.classList.remove('is-firing');
    }
  }

  hideResult() {
    this.el.result.classList.remove('is-visible');
  }

  showRunResult(summary) {
    // The run is over: the brine tint belongs to the dive, not to the panel.
    this.el.tint.classList.remove('is-visible');
    this.el.breath.classList.remove('is-visible');
    this.el.result.classList.add('is-visible');
    const won = summary.outcome === 'win';
    this.el.resultBand.classList.toggle('is-visible', won);
    this.el.resultPanel.classList.toggle('is-visible', !won);
    this.el.result.classList.toggle('is-win', won);

    if (won) {
      this.el.resultBand.innerHTML = `
        <div class="band-row">
          <span class="band-stat"><b>SUNCORE ${summary.collected}/${SUN.count}</b></span>
          <span class="band-dot">·</span>
          <span class="band-stat"><b>${formatClock(summary.elapsed)}</b></span>
          <span class="band-dot">·</span>
          <span class="band-stat"><b>${summary.score}</b></span>
          <button id="band-again" class="band-again" type="button">PLAY AGAIN</button>
        </div>`;
      this.el.resultBand.querySelector('#band-again')?.addEventListener('click', summary.onRestart);
    } else {
      this.el.resultTitle.textContent = summary.title;
      this.el.resultReason.textContent = summary.reason;
      this.el.resultStats.innerHTML = `
        <div><b>${summary.collected}</b> of ${SUN.count} Suncore</div>
        <div><b>${formatClock(summary.elapsed)}</b> survived</div>
        <div><b>${summary.score}</b> score</div>`;
      this.el.resultButton.textContent = 'RESTART (R)';
      this.el.resultButton.onclick = summary.onRestart;
    }
  }
}

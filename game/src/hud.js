// Ember Drop — the HUD: glowing DOM readouts plus a canvas instrument strip.
// The strip is always lit (five round gauges with glowing needles), so every
// view — chase or cockpit — shows instruments that look flown, not drawn.

const CARDINALS = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
];

export function createHud() {
  const el = (id) => document.getElementById(id);
  const speedEl = el('hud-speed');
  const altEl = el('hud-alt');
  const hdgEl = el('hud-hdg');
  const scoreEl = el('hud-score');
  const firesEl = el('hud-fires');
  const timeEl = el('hud-time');
  const fuelBar = el('fuel-fill');
  const tankBar = el('tank-fill');
  const fuelLabel = el('fuel-label');
  const tankLabel = el('tank-label');
  const messageEl = el('hud-message');
  const warningEl = el('hud-warning');
  const gaugeCanvas = el('gauges');
  const gaugeCtx = gaugeCanvas.getContext('2d');
  const screens = {
    start: el('screen-start'),
    pause: el('screen-pause'),
    crash: el('screen-crash'),
    complete: el('screen-complete'),
  };
  const crashReasonEl = el('crash-reason');
  const completeStatsEl = el('complete-stats');

  let messageUntil = 0;
  let messageText = '';

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function drawGauge(cx, cy, r, label, valueText, fraction, opts = {}) {
    const ctx = gaugeCtx;
    // Face.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 10, 8, 0.82)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 176, 102, 0.85)';
    ctx.stroke();
    // Ticks.
    const ticks = opts.ticks ?? 10;
    for (let i = 0; i <= ticks; i += 1) {
      const a = (-225 + (i / ticks) * 270) * (Math.PI / 180);
      const inner = r - (i % 5 === 0 ? 12 : 7);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.lineWidth = i % 5 === 0 ? 2.5 : 1.2;
      ctx.strokeStyle = 'rgba(243, 230, 200, 0.9)';
      ctx.stroke();
    }
    // Glowing needle.
    const needleAngle = (-225 + fraction * 270) * (Math.PI / 180);
    ctx.save();
    ctx.shadowColor = '#ffb066';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = '#ffb066';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleAngle) * (r - 14), cy + Math.sin(needleAngle) * (r - 14));
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f3e6c8';
    ctx.fill();
    // Labels.
    ctx.fillStyle = '#f3e6c8';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r * 0.55);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffd9a0';
    ctx.fillText(valueText, cx, cy + r * 0.85);
    ctx.restore();
  }

  function drawCompass(cx, cy, r, headingDeg) {
    const ctx = gaugeCtx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 10, 8, 0.82)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 176, 102, 0.85)';
    ctx.stroke();
    ctx.clip();
    // Fixed bezel ticks.
    for (let i = 0; i < 16; i += 1) {
      const a = (i * Math.PI) / 8;
      const inner = r - (i % 4 === 0 ? 9 : 5);
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * inner, cy - Math.cos(a) * inner);
      ctx.lineTo(cx + Math.sin(a) * (r - 3), cy - Math.cos(a) * (r - 3));
      ctx.lineWidth = i % 4 === 0 ? 2 : 1;
      ctx.strokeStyle = 'rgba(243, 230, 200, 0.85)';
      ctx.stroke();
    }
    // Rotating card: eight points only, kept clear of the lubber line at
    // the top and of the HDG readout at the bottom, so the labels never
    // pile up on each other or on the readout.
    const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let i = 0; i < 8; i += 1) {
      const deg = i * 45;
      let a = ((deg - headingDeg) * Math.PI) / 180;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a <= -Math.PI) a += Math.PI * 2;
      if (Math.abs(a) < 0.26) continue; // under the lubber line
      const x = cx + Math.sin(a) * (r - 19);
      const y = cy - Math.cos(a) * (r - 19);
      if (y > cy + r * 0.12 && Math.abs(x - cx) < r * 0.62) continue; // behind the readout
      ctx.fillStyle = i % 2 === 0 ? '#ffd9a0' : '#cbbf9f';
      ctx.font = i % 2 === 0 ? 'bold 13px system-ui, sans-serif' : '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(points[i], x, y);
    }
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - r + 4);
    ctx.lineTo(cx + 7, cy - r + 4);
    ctx.lineTo(cx, cy - r + 16);
    ctx.closePath();
    ctx.fillStyle = '#ff6a1a';
    ctx.fill();
    ctx.fillStyle = '#f3e6c8';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HDG', cx, cy + r * 0.55);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffd9a0';
    ctx.fillText(`${Math.round(headingDeg)}°`, cx, cy + r * 0.85);
    ctx.restore();
  }

  function drawGauges(s) {
    const ctx = gaugeCtx;
    const w = gaugeCanvas.width;
    const h = gaugeCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const r = 52;
    const y = h / 2 - 4;
    const gap = w / 5;
    drawGauge(gap * 0.5, y, r, 'AIRSPEED', `${Math.round(s.speedKt)} kt`, Math.min(1, s.speedKt / 200));
    drawGauge(gap * 1.5, y, r, 'ALTITUDE', `${Math.round(s.altFt)} ft`, Math.min(1, s.altFt / 3000));
    drawCompass(gap * 2.5, y, r, s.headingDeg);
    drawGauge(gap * 3.5, y, r, 'FUEL', `${Math.round(s.fuel)}%`, s.fuel / 100, { ticks: 10 });
    drawGauge(gap * 4.5, y, r, 'TANK', `${Math.round(s.tank)}%`, s.tank / 100, { ticks: 10 });
  }

  return {
    /** Push one frame of flight data into the DOM readouts and the gauges. */
    update(s) {
      speedEl.textContent = String(Math.round(s.speedKt));
      altEl.textContent = String(Math.round(s.altFt));
      hdgEl.textContent = `${String(Math.round(s.headingDeg)).padStart(3, '0')}° ${CARDINALS[Math.round(s.headingDeg / 22.5) % 16]}`;
      scoreEl.textContent = String(s.score);
      firesEl.textContent = `${s.firesLeft} / 3`;
      timeEl.textContent = formatTime(s.time);
      fuelBar.style.width = `${Math.max(0, s.fuel)}%`;
      tankBar.style.width = `${Math.max(0, s.tank)}%`;
      fuelLabel.textContent = `FUEL ${Math.round(s.fuel)}%`;
      tankLabel.textContent = `TANK ${Math.round(s.tank)}%`;
      fuelBar.classList.toggle('low', s.fuel < 20);
      tankBar.classList.toggle('full', s.tank > 95);
      if (s.warning) {
        warningEl.textContent = s.warning;
        warningEl.style.display = 'block';
      } else {
        warningEl.style.display = 'none';
      }
      if (messageText && performance.now() < messageUntil) {
        messageEl.textContent = messageText;
        messageEl.style.display = 'block';
      } else {
        messageEl.style.display = 'none';
      }
      drawGauges(s);
    },

    /** A centre message that fades after `seconds`. */
    message(text, seconds = 3) {
      messageText = text;
      messageUntil = performance.now() + seconds * 1000;
    },

    /** Show one overlay screen; `data` fills the crash/complete screens. */
    showScreen(name, data = {}) {
      for (const key of Object.keys(screens)) {
        screens[key].classList.toggle('visible', key === name);
      }
      if (name === 'crash' && data.reason) crashReasonEl.textContent = data.reason;
      if (name === 'complete' && data.stats) completeStatsEl.textContent = data.stats;
    },
  };
}

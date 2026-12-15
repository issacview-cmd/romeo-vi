// BASEBALL: the smoking mini game. While the joint burns, a side panel shows
// the joint burning down and an inhale meter. A marker slides left to right
// over and over; press Space while it's in the sweet spot for a hit.
//   - Each hit adds hit_focus to the POT and the multiplier climbs (x1.1, x1.2, x1.3... no cap)
//   - A miss (or the joint burning out) cashes out: Focus += pot x multiplier,
//     then the pot and streak start over
//   - First zone_shrink_hits hits: the sweet spot shrinks each time
//   - After that: same size, but it jumps somewhere new after every hit
//   - After meter_speedup_after hits: the marker gets faster each hit
// Focus has no cap, and its slow drain is paused while he smokes, so it balloons.
// Numbers live in the Tuning tab.

export function createBaseball({ state, tuning, focus }) {
  const panel = document.getElementById('baseball');
  const joint = panel.querySelector('canvas');
  const jg = joint.getContext('2d');
  const zoneEl = panel.querySelector('.bb-zone'), marker = panel.querySelector('.bb-marker');
  const streakEl = panel.querySelector('.bb-streak'), gainEl = panel.querySelector('.bb-gain');
  const totalEl = panel.querySelector('.bb-total'), meterEl = panel.querySelector('.bb-meter');

  let game = null; // { streak, zone: {from, size}, pos, dir, crossSeconds, total, coughUntil }

  function start() {
    game = { strikes: 0, hits: 0, best: 0, pot: 0, streak: 0, zone: { from: 0.35, size: tuning.zone_start }, pos: 0, crossSeconds: tuning.meter_seconds, total: 0, coughUntil: 0 };
    panel.hidden = false;
    show();
  }
  function stop() {
    cashOut();
    state.bakedUntil = Date.now() + (tuning.baked_face_minutes ?? 5) * 60000; // portrait stays baked a while
    panel.querySelector('.bb-gain').textContent = '';
    const g = game;
    game = null;
    panel.hidden = true;
    // Smoked all the way down (no strike-out) = SUPER FOCUS (owner).
    if (!g.out) { g.super = true; focus.giveSuperFocus(); }
    results(g);
  }

  // ---------- BAKED: the results card ----------
  // Romeo, red-eyed and grinning, and what the joint was worth.
  const LINES = [
    'Romeo has never been more ready to code.',
    'He can see the code now. All of it.',
    'GTA 6 is shaking.',
    'He just had an idea. He forgot it.',
    'Vibes: immaculate.',
  ];
  const card = document.getElementById('baked');
  let cardOpen = false;
  function results(g) {
    const gain = Math.round(g.total);
    card.querySelector('.baked-gain').textContent = `+${gain.toLocaleString()} Focus`;
    card.querySelector('.baked-stats').textContent = g.hits
      ? `${g.hits} hits · best streak ${g.best} · top multiplier x${(1 + tuning.hit_streak_step * g.best).toFixed(1)}`
      : 'No hits. Still baked.';
    if (g.super) card.querySelector('.baked-stats').textContent += ` · SUPER FOCUS ${tuning.super_focus_seconds ?? 60}s`;
    card.querySelector('.baked-title').textContent = g.out ? 'STRUCK OUT' : 'BAKED';
    card.querySelector('.baked-line').textContent = LINES[Math.floor(Math.random() * LINES.length)];
    // The portrait comes from the art session; until the file exists the card shows without it.
    const img = card.querySelector('.baked-romeo');
    img.onerror = () => { img.hidden = true; };
    img.onload = () => { img.hidden = false; };
    img.src = `../art/moments/romeo_baked.png?${Date.now()}`;
    card.hidden = false;
    globalThis.sfx?.say('vo_laugh');
    cardOpen = true;
  }
  function closeCard() { card.hidden = true; cardOpen = false; }
  card.addEventListener('click', closeCard);
  addEventListener('keydown', e => {
    if (!cardOpen || ![' ', 'Enter', 'Escape'].includes(e.key)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    closeCard();
  }, true);

  // Pot x multiplier goes into Focus.
  function cashOut() {
    if (!game || !game.pot) return 0;
    const gain = game.pot * mult();
    state.focus += gain;
    game.total += gain;
    game.pot = 0;
    return gain;
  }

  const mult = () => 1 + tuning.hit_streak_step * game.streak;

  function swing() {
    if (!game) return;
    const p = game.pos, z = game.zone;
    if (p >= z.from && p <= z.from + z.size) {
      game.streak += 1;
      game.hits += 1;
      game.best = Math.max(game.best, game.streak);
      game.pot += tuning.hit_focus;
      state.bestStreak = Math.max(state.bestStreak || 0, game.streak);
      flash(`+${tuning.hit_focus} FOCUS`, 'hit'); // owner: say what you get, not "pot"
      globalThis.sfx?.play('bat_hit');
      // Shrink first, then keep the size and move the spot around.
      if (game.streak <= tuning.zone_shrink_hits) z.size *= tuning.zone_shrink;
      else z.from = Math.random() * (1 - z.size);
      z.from = Math.min(z.from, 1 - z.size);
      if (game.streak > tuning.meter_speedup_after) game.crossSeconds *= 0.95;
    } else {
      const gain = cashOut();
      game.streak = 0;
      game.zone = { from: 0.35, size: tuning.zone_start };
      game.crossSeconds = tuning.meter_seconds;
      game.coughUntil = performance.now() + 700;
      game.strikes += 1;
      const out = game.strikes >= tuning.strikes_out;
      globalThis.sfx?.play(out ? 'strike_out' : 'strike');
      flash(out ? "STRIKE 3. YOU'RE OUT" : `STRIKE ${game.strikes}` + (gain ? `  +${Math.round(gain)} Focus` : ''), 'miss');
      if (out) { game.out = true; state.smokingUntil = Date.now(); } // joint's done
    }
    // Every puff burns the joint (owner): joint_puff_burn of it per swing, hit or miss.
    if (!game.out) state.smokingUntil -= tuning.joint_seconds * 1000 * (tuning.joint_puff_burn ?? 0.1);
    show();
  }

  function flash(text, kind) {
    gainEl.textContent = text;
    gainEl.className = `bb-gain ${kind}`;
    void gainEl.offsetWidth; // restart the pop animation
    gainEl.classList.add('pop');
  }

  function show() {
    zoneEl.style.left = `${game.zone.from * 100}%`;
    zoneEl.style.width = `${game.zone.size * 100}%`;
    streakEl.textContent = `+${Math.round(game.pot * mult())} FOCUS · STREAK ×${mult().toFixed(1)}`;
    panel.querySelectorAll('.bb-strikes i').forEach((s, n) => s.classList.toggle('on', n < game.strikes));
    totalEl.textContent = `+${Math.round(game.total)} Focus this joint`;
  }

  // The joint: paper shrinking toward the filter, a glowing ember, a curl of smoke.
  // The art session's burn sheet (art/joint/joint_burn.png): 10 rows full -> stub,
  // 2 columns of ember flicker, 48x16 cells. Code drawing below is the fallback.
  const burn = new Image();
  burn.src = '../art/joint/joint_burn.png';
  function drawJoint(left, now) {
    const W = joint.width, H = joint.height, y = H / 2;
    jg.clearRect(0, 0, W, H);
    if (burn.complete && burn.naturalWidth) {
      const row = Math.min(9, Math.floor((1 - left) * 10)), col = Math.floor(now / 400) % 2;
      jg.imageSmoothingEnabled = false;
      jg.drawImage(burn, col * 48, row * 16, 48, 16, (W - 192) / 2, (H - 64) / 2, 192, 64);
      return;
    }
    const filterW = 18, full = W - 40, len = Math.max(0, full * left);
    const x1 = 10 + filterW, x2 = x1 + len;
    jg.fillStyle = '#c9a46a'; jg.fillRect(10, y - 5, filterW, 10); // filter
    jg.fillStyle = '#efe6d2'; // paper, a little cone-shaped
    jg.beginPath(); jg.moveTo(x1, y - 5); jg.lineTo(x2, y - 7); jg.lineTo(x2, y + 7); jg.lineTo(x1, y + 5); jg.fill();
    jg.fillStyle = '#d8cdb5'; jg.fillRect(x1, y + 3, len, 2);
    const glow = 0.6 + 0.4 * Math.sin(now / 120);
    jg.fillStyle = '#3a2a24'; jg.fillRect(x2, y - 7, 3, 14); // ash edge
    jg.fillStyle = `rgba(255, ${90 + 80 * glow}, 40, 1)`; jg.fillRect(x2 + 3, y - 6, 4, 12); // ember
    jg.fillStyle = 'rgba(220,220,230,.35)'; // smoke
    for (let i = 0; i < 4; i++) {
      const t = ((now / 900) + i / 4) % 1;
      jg.beginPath(); jg.arc(x2 + 5 + Math.sin(t * 6 + i) * 4, y - 10 - t * 28, 2 + t * 4, 0, Math.PI * 2); jg.fill();
    }
  }

  // Space while smoking = swing. Caught first so it doesn't also "use" things.
  addEventListener('keydown', e => {
    if (!game || e.key !== ' ' || !document.getElementById('ask').hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) swing();
  }, true);
  meterEl.addEventListener('pointerdown', () => swing());

  function update(dt, now) {
    const smoking = focus.smoking() && state.restKind === 'joint';
    if (smoking && !game) start();
    if (!smoking && game) stop();
    if (!game) return;
    // Marker: left to right, then back to the left again.
    game.pos += dt / game.crossSeconds;
    if (game.pos > 1) game.pos -= 1;
    marker.style.left = `${game.pos * 100}%`;
    marker.classList.toggle('cough', now < game.coughUntil);
    const left = Math.max(0, (state.smokingUntil - Date.now()) / (tuning.joint_seconds * 1000));
    drawJoint(left, now);
  }

  return { update, get active() { return !!game; } };
}

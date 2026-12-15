// NUMBER BRRR (owner pillar, 2026-12-14): "numbers are the game: every change is overstated".
// Every gain or loss of a watched number plays out on screen as a burst of chips
// instead of one jump. The amount is split into a factor pair, and the SMALLER
// number pops the LARGER number of times while the shown value climbs or drops:
//   96   = 8 × 12  -> "+8" pops 12 times: 8, 16, 24 ... 96
//   97   = 8 × 12 + 1 (no nice pair: closest pair plus a remainder chip)
//   -1000 = -25 × 40, in red, a bit slower so it stings
// The game's real numbers change instantly (shop, logic and saves use them). Only
// what's SHOWN lags behind, so every module gets brrr for free: bots, paydays,
// interest, purchases, Focus, offline gains on the welcome card...
//
// Rules (Tuning tab, brrr_*):
//   brrr_max_chips    most chips in one burst (big numbers use a bigger chip)
//   brrr_chip_seconds time per chip
//   brrr_max_seconds  longest a burst may take (20 s)
//   brrr_loss_slowdown losses take this much longer per chip
//   brrr_gather_ms    changes within this window are added up into one burst
//   brrr_max_queue    more bursts than this waiting -> they merge into one
//   brrr_max_live_chips most chips on screen per number (extra ones still count, just aren't drawn)
//   brrr_nest_above   chips this big spray their own factor pair as sub-chips (chips of chips)
//   brrr_nest_max     most sub-chips one chip sprays
//   brrr_nest_live    most sub-chips on screen at once
// Busy moments: queued bursts speed the current one up, and the shown value is
// never more than brrr_max_seconds behind the real one.

import { unitTier, unitName, unitShort } from '../systems/numbers.js';

export function createBrrr({ tuning, state }) {
  const T = k => tuning['brrr_' + k];
  const tracks = {};

  // Most balanced factor pair with at most maxChips pops; else a nice chip and a remainder.
  function plan(amount) {
    const a = Math.abs(amount), whole = Math.floor(a + 1e-6), maxC = T('max_chips') || 60; // 1e-6: float dust (95.9999 is 96)
    if (whole < 1) return { chip: a, times: 1, rest: 0 };
    // 1) The most balanced pair (96 = 8 × 12), as long as it's at most maxC pops.
    const least = Math.ceil(whole / maxC); // smallest chip that keeps it to maxC pops
    for (let d = Math.floor(Math.sqrt(whole)); d >= Math.max(2, least); d--) {
      if (whole % d === 0) return { chip: d, times: whole / d, rest: a - whole };
    }
    // 2) Big numbers: the smallest chip that divides it evenly (5,000 = 100 × 50).
    for (let d = Math.max(2, least), n = 0; n < 2000 && d <= whole; d++, n++) {
      if (whole % d === 0 && whole / d >= 2) return { chip: d, times: whole / d, rest: a - whole };
    }
    // 3) A "nice" chip (1, 2, 2.5, 5 × 10^k) at or above the least chip: 1,000,000 = 20,000 × 50.
    //    If it doesn't divide evenly, the leftover is one last chip.
    if (whole > maxC) {
      const floor = Math.max(least, Math.floor(Math.sqrt(whole))), mag = 10 ** Math.floor(Math.log10(floor));
      const chip = [1, 2, 2.5, 5, 10].map(m => m * mag).find(c => c >= floor && Number.isInteger(c));
      const times = Math.floor(whole / chip);
      return { chip, times, rest: a - chip * times };
    }
    // 4) Small awkward numbers (primes): the closest pair plus a remainder (97 = 9 × 10 + 7).
    const times = Math.max(1, Math.round(Math.sqrt(whole))), chip = Math.floor(whole / times);
    return { chip, times, rest: a - chip * times };
  }


  // ---------- GAME COLORWAYS (owner: brrr colors = our game's colors) ----------
  // Each kind of number has its color; big bursts cycle the sunset gradient.
  const KIND = { money: '#ffff55', tokens: '#3ce6ff', prompts: '#ff46a0', focus: '#4b8dff', hours: '#ff963c' } /* Focus gains are BLUE (owner) */;
  const SUNSET = ['#ffff55', '#ff963c', '#c83c6e', '#962878', '#ff46a0', '#3ce6ff'];
  const LOSS = ['#ff4d4d', '#c81e28'];
  function colorOf(kind, bad, heat, k) {
    if (bad) return LOSS[heat > 0.5 && k > 0.5 ? 1 : 0];
    if (heat > 0.4) return SUNSET[Math.floor(k * SUNSET.length * 2 + heat * 3) % SUNSET.length];
    return KIND[kind] || KIND.money;
  }

  // track({ id, get, el, chipFmt, min, upIsBad, eqDy, celebrate, give })
  //   el: where the chips fly from. celebrate: cheer the first time it reaches a new
  //   unit (K, M, B ... Romeo-illion). give(n): adds n for real (only for paying crits).
  function track(t) {
    const v = t.get();
    tracks[t.id] = { min: 1, ...t, shown: v, seen: v, gather: 0, gatherSince: 0, queue: [], cur: null, live: 0 };
    if (t.celebrate) (state.unitsSeen ||= {})[t.id] ??= unitTier(v); // old saves: no party for units already passed
  }

  // ---------- intensity: bigger amounts go crazier ----------
  // 0 below 10^brrr_calm_below, 1 at 10^brrr_crazy_at and up.
  const intensity = amount => {
    const mag = Math.log10(Math.max(1, Math.abs(amount)));
    return Math.max(0, Math.min(1, (mag - T('calm_below')) / Math.max(1, T('crazy_at') - T('calm_below'))));
  };

  function makeBurst(tr, amount) {
    const p = plan(amount), s = Math.sign(amount), loss = amount < 0;
    const chips = Array(p.times).fill(s * p.chip);
    if (p.rest > 1e-9) chips.push(s * p.rest);
    // Losses are SHORTER than gains (owner: it has to stay fun).
    const secs = Math.min(T('max_seconds'), chips.length * T('chip_seconds') * (loss ? T('loss_slowdown') : tr.slow || 1)); // slow: Focus fills up slowly (owner)
    return { amount, chips, i: 0, per: secs * 1000 / chips.length, next: 0, eq: p, heat: intensity(amount), loss };
  }

  function update(now) {
    for (const tr of Object.values(tracks)) {
      const real = tr.get();
      // New change since last frame: gather it for a moment so per-frame trickles become one burst.
      const d = real - tr.seen;
      if (d !== 0) { if (!tr.gather) tr.gatherSince = now; tr.gather += d; tr.seen = real; }
      // bankSeconds (token counter, owner): gains pile up quietly this long, then go off as ONE burst.
      const wait = tr.bankSeconds ? tr.bankSeconds() * 1000 : T('gather_ms');
      tr.onBank?.(tr.gather > 0 && tr.bankSeconds ? tr.gather : 0, Math.min(1, (now - tr.gatherSince) / wait));
      // quietLoss (Focus, owner): normal drops show nothing; the number just goes down.
      // Only a debuff (tr.quietLoss() false) makes a drop brrr.
      if (tr.gather < 0 && tr.quietLoss?.()) { tr.shown += tr.gather; tr.gather = 0; }
      if (tr.gather && (now - tr.gatherSince >= wait) && Math.abs(tr.gather) >= tr.min) {
        tr.queue.push(makeBurst(tr, tr.gather));
        tr.gather = 0;
        // Too much waiting: merge everything queued into one burst.
        if (tr.queue.length > T('max_queue')) {
          const sum = tr.queue.reduce((a, b) => a + b.amount, 0);
          tr.queue = sum ? [makeBurst(tr, sum)] : [];
        }
      }
      if (!tr.cur && tr.queue.length) { tr.cur = tr.queue.shift(); tr.cur.next = now; } // owner: no equations anywhere, just chips (showEq kept, unused)
      const b = tr.cur;
      if (!b) { if (!tr.gather) tr.shown = real; continue; } // settle exactly (no float drift)
      const n = b.chips.length;
      while (b.i < n && now >= b.next) {
        const k = b.i, c = b.chips[b.i++];
        tr.shown += c;
        chip(tr, b, c, k / Math.max(1, n - 1));
        // Peggle build-up: slow at the start, fast at the end (average stays b.per).
        // A backlog speeds everything up.
        const per = b.per * (1.4 - 0.8 * k / Math.max(1, n - 1)) / (1 + tr.queue.length);
        b.next += per;
        if (per > 16) break; // one chip a frame unless we're far behind
      }
      if (b.i >= n) { tr.cur = null; slam(tr, b); }
      if (tr.celebrate) checkUnit(tr);
    }
  }

  // ---------- drawing: chips fly off the number's element ----------
  function at(tr) { const r = tr.el.getBoundingClientRect(); return { x: r.right, y: r.top + r.height / 2 }; }
  const visible = tr => !!tr.el.offsetParent;
  const stage = () => document.getElementById('stage');
  function chip(tr, b, c, progress) {
    const bad = (c < 0) !== !!tr.upIsBad, heat = b.heat;
    // Sound: every chip ticks, pitch climbing through the burst (falling for losses).
    const rate = b.loss ? 1 - 0.35 * progress : 1 + progress * (0.7 + 0.8 * heat);
    // tick: a track's own chip sound (token counter), falls back to the shared one.
    const vol = 0.08 + 0.2 * heat, fallback = b.loss ? 'bot_beep' : 'collect';
    if (tr.tick && !b.loss) globalThis.sfx?.play(tr.tick, { volume: vol, rate, gap: 25 })?.then?.(r => { if (r === false) globalThis.sfx.play(fallback, { volume: vol, rate, gap: 25 }); });
    else globalThis.sfx?.play(fallback, { volume: vol, rate, gap: 25 });
    if (!visible(tr)) return;
    // Rare gold crit chip (gains only).
    const crit = !b.loss && c > 0 && Math.random() < T('crit_chance');
    if (crit) critChip(tr, c);
    const copies = 1 + Math.round(heat * 3); // crazier = more chips per pop
    for (let j = 0; j < copies; j++) {
      if (tr.live >= T('max_live_chips') * (1 + heat * 2)) break;
      const p = at(tr), span = document.createElement('span');
      span.className = 'brrr ' + (bad ? 'loss' : 'gain');
      span.textContent = (c < 0 ? '-' : '+') + tr.chipFmt(Math.abs(c));
      span.style.left = (p.x + 4 + Math.random() * (30 + heat * 60)) + 'px';
      span.style.top = (p.y - 8 + (Math.random() - 0.5) * (10 + heat * 40)) + 'px';
      span.style.setProperty('--dx', ((Math.random() - 0.3) * (30 + heat * 80)) + 'px');
      span.style.setProperty('--s', 1 + heat * (T('max_scale') - 1));
      // Color shift: big gains cycle gold -> orange -> pink -> cyan.
      span.style.color = colorOf(tr.kind, bad, heat, progress + j * 0.15);
      document.body.append(span);
      tr.live++;
      setTimeout(() => { span.remove(); tr.live--; }, 900);
    }
    if (bad) kick(tr.el, 'brrr-shake');
    if (tr.fromRomeo) romeoChip(tr, c, heat);
    if (heat > 0.25) shake(heat * T('shake_px') * (0.4 + 0.6 * progress));
    if (Math.abs(c) >= T('nest_above')) spray(tr, c, at(tr), bad, heat);
  }

  const kick = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  // Screen shake: the room column jiggles for a moment.
  let shakeUntil = 0;
  function shake(px) {
    const el = stage();
    if (!el || px < 0.5) return;
    el.style.transform = `translate(${(Math.random() - 0.5) * 2 * px}px, ${(Math.random() - 0.5) * 2 * px}px)`;
    shakeUntil = performance.now() + 60;
    setTimeout(() => { if (performance.now() >= shakeUntil) el.style.transform = ''; }, 70);
  }
  function flash(color, strength) {
    if (strength < 0.05) return;
    const f = document.createElement('div');
    f.className = 'brrr-flash';
    f.style.background = color;
    f.style.setProperty('--o', Math.min(0.5, strength));
    document.body.append(f);
    setTimeout(() => f.remove(), 450);
  }

  // SLAM: when a burst finishes, the total lands with a thump, a shake and a flash.
  function slam(tr, b) {
    if (b.chips.length < 3) return;
    const bad = (b.amount < 0) !== !!tr.upIsBad, heat = b.heat;
    const landVol = 0.25 + 0.75 * heat;
    if (tr.land && !b.loss) globalThis.sfx?.play(tr.land, { volume: landVol, gap: 0 })?.then?.(r => { if (r === false) globalThis.sfx.thump(landVol, false); });
    else globalThis.sfx?.thump?.(landVol, b.loss);
    if (!visible(tr)) return;
    kick(tr.el, 'brrr-slam');
    shake((2 + heat * T('shake_px')) * 1.5);
    flash(bad ? '#ff2a2a' : '#ffff55', 0.05 + heat * 0.3);
    const p = at(tr), s = document.createElement('span');
    s.className = 'brrr-total ' + (bad ? 'loss' : 'gain');
    s.textContent = (b.amount < 0 ? '-' : '+') + tr.chipFmt(Math.abs(b.amount));
    s.style.left = (p.x + 6) + 'px'; s.style.top = (p.y - 14) + 'px';
    s.style.setProperty('--s', 1.2 + heat * 1.3);
    document.body.append(s);
    setTimeout(() => s.remove(), 1100);
  }

  // CRIT: a rare gold ×10 chip. brrr_crit_pays = 0: just for show (the number
  // doesn't change); 1: the extra ×9 is paid for real (and brrrs in after).
  function critChip(tr, c) {
    const pays = T('crit_pays') && tr.give;
    if (pays) tr.give(c * 9);
    const p = at(tr), s = document.createElement('span');
    s.className = 'brrr-crit';
    s.textContent = pays ? `CRIT ×10 +${tr.chipFmt(c * 10)}` : `CRIT! +${tr.chipFmt(c)}`;
    s.style.left = (p.x + 10 + Math.random() * 30) + 'px'; s.style.top = (p.y - 30) + 'px';
    document.body.append(s);
    globalThis.sfx?.synth?.('crit', 0.5);
    flash('#ffd700', 0.15);
    setTimeout(() => s.remove(), 1300);
  }

  // CHIPS OF CHIPS (owner): a huge chip bursts into its own factor pair, fireworks
  // style. "+1B" sprays "+20M" sub-chips (the smaller number, up to brrr_nest_max of
  // the larger count). Only for show: the number already moved by the whole chip.
  let sprayLive = 0;
  function spray(tr, c, p, bad, heat) {
    const sub = plan(c), n = Math.min(sub.times, Math.round(T('nest_max') * (1 + heat)));
    for (let i = 0; i < n; i++) setTimeout(() => {
      if (sprayLive >= T('nest_live') * (1 + heat)) return;
      const s = document.createElement('span'), ang = Math.random() * Math.PI * 2, dist = 30 + Math.random() * (40 + heat * 80);
      s.className = 'brrr sub ' + (bad ? 'loss' : 'gain');
      s.textContent = (c < 0 ? '-' : '+') + tr.chipFmt(sub.chip);
      s.style.left = (p.x + 18) + 'px';
      s.style.top = p.y + 'px';
      s.style.setProperty('--sx', Math.cos(ang) * dist + 'px');
      s.style.setProperty('--sy', Math.sin(ang) * dist * 0.7 + 'px');
      s.style.color = colorOf(tr.kind, bad, heat, Math.random());
      document.body.append(s);
      sprayLive++;
      setTimeout(() => { s.remove(); sprayLive--; }, 700);
    }, 120 + i * 25);
  }

  // "96 = 8 × 12" floats by the number when a burst starts (only when it has 3+ chips).
  function showEq(tr, b) {
    if (b.chips.length < 3 || !visible(tr)) return;
    const p = at(tr), span = document.createElement('span'), bad = (b.amount < 0) !== !!tr.upIsBad;
    span.className = 'brrr-eq ' + (bad ? 'loss' : 'gain');
    span.textContent = `${b.amount < 0 ? '-' : '+'}${tr.chipFmt(Math.abs(b.amount))} = ${tr.chipFmt(b.eq.chip)} × ${b.eq.times}${b.eq.rest >= 0.5 ? ' + ' + tr.chipFmt(b.eq.rest) : ''}`;
    span.style.left = (p.x + 44) + 'px'; // beside the number, past where the chips fly
    span.style.top = (p.y - 9 + (tr.eqDy || 0)) + 'px';
    span.style.setProperty('--s', 1 + b.heat * 0.6);
    document.body.append(span);
    setTimeout(() => span.remove(), Math.min(4000, 800 + b.per * b.chips.length));
  }

  // ---------- NEW NAME: first time a number reaches K, M, B ... Romeo-illion ----------
  function checkUnit(tr) {
    const tier = unitTier(tr.shown), seen = state.unitsSeen[tr.id] ?? 0;
    if (tier <= seen) return;
    state.unitsSeen[tr.id] = tier;
    celebrate(tr, tier);
  }
  const queueParty = [];
  let partying = false;
  function celebrate(tr, tier) {
    queueParty.push([tr, tier]);
    if (!partying) nextParty();
  }
  function nextParty() {
    const item = queueParty.shift();
    if (!item) { partying = false; return; }
    partying = true;
    const [tr, tier] = item, card = document.createElement('div');
    card.className = 'brrr-party';
    const face = document.querySelector('#portrait .pt-face')?.src;
    card.innerHTML = `${face ? `<img src="${face}" alt="">` : ''}<div><small>NEW NUMBER NAME</small><b></b><span></span></div>`;
    card.querySelector('b').textContent = unitName(tier).toUpperCase();
    card.querySelector('span').textContent = `${tr.label || tr.id} hit 1${unitShort(tier)}`;
    (stage() || document.body).append(card);
    globalThis.sfx?.synth?.('fanfare', 0.6);
    globalThis.sfx?.say?.('vo_high_score');
    flash('#ffff55', 0.35);
    shake(10);
    for (let i = 0; i < 18; i++) setTimeout(() => confetti(card), i * 40);
    setTimeout(() => card.classList.add('out'), 2600);
    setTimeout(() => { card.remove(); nextParty(); }, 3000);
  }
  function confetti(card) {
    const r = card.getBoundingClientRect(), s = document.createElement('span');
    s.className = 'brrr sub gain';
    s.textContent = ['★', '+', '$', '!'][Math.floor(Math.random() * 4)];
    s.style.left = (r.left + Math.random() * r.width) + 'px'; s.style.top = (r.top + r.height / 2) + 'px';
    const ang = Math.random() * Math.PI * 2;
    s.style.setProperty('--sx', Math.cos(ang) * 120 + 'px'); s.style.setProperty('--sy', Math.sin(ang) * 80 + 'px');
    s.style.color = SUNSET[Math.floor(Math.random() * SUNSET.length)];
    document.body.append(s);
    setTimeout(() => s.remove(), 700);
  }

  // ---------- BRRR AT THE SOURCE (owner: "added the thing thats going brr") ----------
  // burst({ x, y, amount, kind, fmt, to }): chips spray out of a spot on screen
  // (a computer, a bot, Romeo) as a factor pair, then fly to the counter `to`
  // (a track id). Only for show: the number itself brrrs at its counter.
  function burst({ x, y, amount, kind = 'money', fmt = String, to }) {
    if (!amount) return;
    const p = plan(amount), heat = intensity(amount), bad = amount < 0;
    const n = Math.min(p.times, Math.round(12 + heat * 48)); // "+8" pops all 12 times
    const dest = to && tracks[to] && visible(tracks[to]) ? at(tracks[to]) : null;
    for (let i = 0; i < n; i++) setTimeout(() => {
      if (sprayLive >= T('nest_live') * (1 + heat)) return;
      // MARIO 1-UP STYLE (owner): each chip pops straight up out of the source, stacking
      // into a little column, holds a beat, then flies off to the counter.
      const s = document.createElement('span'), row = i % 5, col = Math.floor(i / 5) % 3;
      s.className = 'brrr src oneup ' + (dest ? 'fly' : bad ? 'loss' : 'gain');
      s.textContent = (bad ? '-' : '+') + fmt(p.chip);
      s.style.color = colorOf(kind, bad, heat, i / n);
      s.style.left = x + 'px'; s.style.top = y + 'px';
      s.style.setProperty('--sx', [0, 24, -24][col] + 'px'); // columns: middle, right, left
      s.style.setProperty('--sy', -(18 + row * 14) + 'px');
      s.style.setProperty('--s', 1 + heat * (T('max_scale') - 1) * 0.5);
      if (dest) { s.style.setProperty('--tx', dest.x - x + 'px'); s.style.setProperty('--ty', dest.y - y + 'px'); }
      document.body.append(s);
      sprayLive++;
      setTimeout(() => { s.remove(); sprayLive--; }, dest ? 1500 : 1100);
    }, i * Math.min(90, 2200 / n));
    // No equation at the source (owner): just the volley, "+8" popping 12 times. The math is felt.
  }

  // ROMEO BRRRS TOO: tracks with fromRomeo also pop chips off Romeo in the room.
  let romeoAt = null;
  const setRomeo = fn => { romeoAt = fn; };
  function romeoChip(tr, c, heat) {
    const p = romeoAt?.();
    if (!p) return;
    const s = document.createElement('span'), bad = (c < 0) !== !!tr.upIsBad, ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.8;
    s.className = 'brrr src ' + (bad ? 'loss' : 'gain');
    s.textContent = (c < 0 ? '-' : '+') + tr.chipFmt(Math.abs(c));
    s.style.color = colorOf(tr.kind, bad, heat, Math.random());
    s.style.left = p.x + 'px'; s.style.top = p.y + 'px';
    s.style.setProperty('--sx', Math.cos(ang) * (20 + heat * 30) + 'px');
    s.style.setProperty('--sy', Math.sin(ang) * (24 + heat * 30) + 'px');
    s.style.setProperty('--s', 0.8 + heat);
    document.body.append(s);
    setTimeout(() => s.remove(), 800);
    const face = document.getElementById('portrait');
    if (face) kick(face, bad ? 'brrr-shake' : 'brrr-bop');
  }

  const shown = id => tracks[id]?.shown ?? 0;
  return { track, update, shown, plan, intensity, burst, setRomeo, celebrate: (id, tier) => celebrate(tracks[id], tier) };
}

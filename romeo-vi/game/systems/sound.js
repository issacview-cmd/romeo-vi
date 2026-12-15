// SOUND: plays the art session's sound effects (art/sfx/*.wav, rules in
// romeo-vi/SOUND_GUIDE.md).
//   - One sound per event per moment: the same sound can't replay within 80 ms.
//   - Repeats get +-5% random pitch so they don't sound robotic.
//   - Danger sounds duck everything else to half volume for a second.
//   - Volumes: Sound effects, Music, Voice sliders + Mute (Settings app), saved.

const DANGER = new Set(['rogue_alarm', 'pc_broken', 'strike_out', 'cant_afford', 'bot_low_battery']);
const PREFS_KEY = 'romeo6_sound';
// Romeo voice lines (art/sfx/pack/vo_*.wav, Super Dialogue Audio Pack by Dillon
// Becker, CC BY 4.0). Big moments only: an event sound can bring its voice line,
// at most one voice line every 4 seconds. chance < 1 = not every time.
const VOICE = {
  payday: ['vo_payday', 1], rogue_alarm: ['vo_rogue', 1], cant_afford: ['vo_cant_afford', 0.5],
  strike_out: ['vo_strike_out', 1], room_built: ['vo_room_built', 1], approve: ['vo_approve', 0.25],
  shop_buy: ['vo_you_got_it', 0.3], bat_hit: ['vo_cough', 0.35],
};
const VOICE_GAP_MS = 4000;

export function createSound() {
  const prefs = { sfx: 0.7, music: 0.5, voice: 0.8, mute: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  let ctx = null;
  const buffers = {}, lastPlayed = {};
  // SOFTER (owner: "make the sounds softer sorta"): every sound goes through one master
  // chain: a lowpass that rounds off the harsh top, a gentle compressor, and a quieter level.
  // Tuning-free on purpose (sound loads before the sheet); change SOFT_* here.
  const SOFT_LEVEL = 0.6, SOFT_LOWPASS_HZ = 5200;
  let masterNode = null;
  function master() {
    if (masterNode) return masterNode;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = SOFT_LOWPASS_HZ; lp.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
    const out = ctx.createGain(); out.gain.value = SOFT_LEVEL;
    lp.connect(comp).connect(out).connect(ctx.destination);
    return (masterNode = lp);
  }
  let duckUntil = 0, lastVoice = -1e9;
  const loops = {}; // name -> { src, gain } while playing

  // Browsers only allow audio after the player clicks or presses a key.
  function wake() {
    if (ctx) return;
    ctx = new AudioContext();
  }
  addEventListener('pointerdown', wake, { once: true, capture: true });
  addEventListener('keydown', wake, { once: true, capture: true });

  async function load(name) {
    if (buffers[name] !== undefined) return buffers[name];
    buffers[name] = null; // loading
    try {
      const r = await fetch(`../art/sfx/${name}.wav`);
      const data = await (r.ok ? r : await fetch(`../art/sfx/pack/${name}.wav`)).arrayBuffer();
      buffers[name] = await ctx.decodeAudioData(data);
    } catch { buffers[name] = false; }
    return buffers[name];
  }

  // rate: pitch/speed (number brrr climbs it through a burst). gap: least ms between repeats.
  // Returns false if the sound file doesn't exist (so callers can fall back to synth).
  async function play(name, { volume = 1, rate = null, gap = 80 } = {}) {
    if (!ctx || prefs.mute) return;
    if (VOICE[name] && Math.random() < VOICE[name][1]) say(VOICE[name][0]);
    if (!prefs.sfx) return;
    const now = performance.now();
    if (now - (lastPlayed[name] || 0) < gap) return;
    lastPlayed[name] = now;
    const buf = buffers[name] || await load(name);
    if (!buf) return buf === false ? false : undefined;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate ?? 1 + (Math.random() * 0.1 - 0.05);
    const danger = DANGER.has(name);
    if (danger) duckUntil = now + 1000;
    gain.gain.value = prefs.sfx * volume * (!danger && now < duckUntil ? 0.5 : 1);
    src.connect(gain).connect(master());
    src.start();
  }

  // A voice line, on the Voice slider. Skipped if one played under 4 s ago.
  async function say(name) {
    const now = performance.now();
    if (!ctx || prefs.mute || !prefs.voice || now - lastVoice < VOICE_GAP_MS) return;
    lastVoice = now;
    const buf = buffers[name] || await load(name);
    if (!buf) return;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf; gain.gain.value = prefs.voice;
    src.connect(gain).connect(master()); src.start();
  }

  // Background loops (room hum, server hum, bot charging). loop(name, true/false, volume).
  async function loop(name, on, volume = 0.25) {
    if (!ctx) return;
    const l = loops[name];
    const vol = prefs.mute ? 0 : prefs.sfx * volume;
    if (on && !l) {
      loops[name] = { pending: true };
      const buf = buffers[name] || await load(name);
      if (!buf || !loops[name]?.pending) { delete loops[name]; return; }
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = buf; src.loop = true; gain.gain.value = 0;
      gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.3);
      src.connect(gain).connect(master()); src.start();
      loops[name] = { src, gain, volume };
    } else if (on && l?.gain) l.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.3);
    else if (!on && l) {
      if (l.src) { l.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.2); l.src.stop(ctx.currentTime + 1); }
      delete loops[name];
    }
  }

  function set(key, value) { prefs[key] = value; localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }

  // ---------- synth fallbacks for number brrr (until the art session's files exist) ----------
  // synth('thump' | 'crit' | 'fanfare', volume)
  function tone(type, f0, f1, t0, dur, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + t0;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(master()); o.start(t); o.stop(t + dur + 0.02);
  }
  function synth(kind, volume = 0.5) {
    if (!ctx || prefs.mute || !prefs.sfx) return;
    const v = prefs.sfx * volume;
    if (kind === 'thump') { tone('sine', 120, 38, 0, 0.32, v); tone('triangle', 240, 60, 0, 0.12, v * 0.5); }
    if (kind === 'thump_low') { tone('sine', 90, 28, 0, 0.4, v); tone('sawtooth', 70, 40, 0, 0.18, v * 0.25); }
    if (kind === 'crit') { [1320, 1760, 2640].forEach((f, i) => tone('square', f, f * 1.01, i * 0.05, 0.12, v * 0.25)); }
    if (kind === 'fanfare') { [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, i * 0.09, i === 4 ? 0.6 : 0.16, v * 0.5)); }
  }
  // The slam at the end of a burst: the art session's file if there is one, else synth.
  async function thump(volume = 0.5, loss = false) {
    const r = await play(loss ? 'brrr_thump_loss' : 'brrr_thump', { volume, gap: 0 });
    if (r === false) synth(loss ? 'thump_low' : 'thump', volume);
  }
  async function synthOr(name, kind, volume) {
    const r = await play(name, { volume, gap: 0 });
    if (r === false) synth(kind, volume);
  }

  return { play, say, loop, set, prefs, thump, synth: (kind, v) => synthOr('brrr_' + kind, kind, v) };
}

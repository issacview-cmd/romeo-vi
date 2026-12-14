// NUMBERS: how big numbers are shown on screen.
// Past Dc (10^33) the units turn into joke names (owner, 2026-12-14), one per
// ×1000. When the list runs out it starts over with "Mega-" in front, then
// "Mega-Mega-"... JavaScript numbers top out near 1e308 (Infinity after that),
// which is "Mega-Mega-Mega-Romeo-illion". Past that it says so.

const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
const JOKE = [
  'Romeo-illion', 'Scope-illion', 'Horse-illion', 'Vibe-illion', 'Recursion-illion', 'GTA-illion',
  'Issac-illion', 'Hater-illion', 'Rewrite-illion', 'Prompt-illion', 'Token-illion', 'Bot-illion',
  'Delay-illion', 'Cube-illion', 'Kshawn-illion', 'Jonas-illion', 'Justin-illion', 'Paul-illion',
  'Josh-illion', 'Backlog-illion', 'Payday-illion', 'Debt-illion', 'Sequel-illion', 'DLC-illion',
  'Crunch-illion', 'Roadmap-illion', 'Feature-illion', 'Hotfix-illion', 'Final-final-illion', 'Better-than-GTA-illion',
];

function unit(tier) {
  if (tier < UNITS.length) return UNITS[tier];
  const i = tier - UNITS.length;
  return ' ' + 'Mega-'.repeat(Math.floor(i / JOKE.length)) + JOKE[i % JOKE.length];
}

// Unit tier of a number: 0 = under 1,000, 1 = K, 2 = M ... (for the new-name celebration).
export const unitTier = n => (Number.isFinite(n) && n >= 1000 ? Math.floor(Math.log10(n) / 3) : 0);
const LONG = ['', 'Thousand', 'Million', 'Billion', 'Trillion', 'Quadrillion', 'Quintillion', 'Sextillion', 'Septillion', 'Octillion', 'Nonillion', 'Decillion'];
// Full name of a unit tier ("Million", "Mega-Romeo-illion").
export const unitName = tier => tier < LONG.length ? LONG[tier] : unit(tier).trim();
// Short form as shown on numbers ("M", " Romeo-illion").
export const unitShort = tier => unit(tier);

// Where the number sits inside its unit, 0 (1.00 thousand) to 1 (999.99 thousand).
export const unitProgress = n => n < 1000 ? Math.max(0, Math.log10(Math.max(1, n)) / 3) : (Math.log10(n) % 3) / 3;

// long: spell the unit out, always 2 decimals (owner, token counter): '119.42 thousand'.
export function bigNumber(n, { long = false } = {}) {
  if (!Number.isFinite(n)) return n < 0 ? '-∞ (it broke)' : '∞ (it broke)';
  if (n < 0) return '-' + bigNumber(-n, { long });
  if (n < 1000) return Math.floor(n).toLocaleString();
  const tier = Math.floor(Math.log10(n) / 3);
  const v = n / 10 ** (tier * 3);
  if (long) { const name = unitName(tier); return (Math.floor(v * 100) / 100).toFixed(2) + ' ' + name.toUpperCase(); } // owner: unit word in ALL CAPS
  return (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v)) + unit(tier);
}

export const randomBetween = (a, b) => a + Math.random() * (b - a);
export const pick = list => list[Math.floor(Math.random() * list.length)];

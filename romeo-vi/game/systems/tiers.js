// TIERS: the "4 buys per tier, then tier up, top tier unlimited" math
// (Math tab, hard rule 7b). Used by computers and bots, later the card and chair.
//
// A tiered thing is saved as { tier: 1, buys: { stat_id: n } }.
// Every number comes from the sheet: effects are read from text like
// "Output ×1.25", "+25%" or "×2 every 5 buys".

// One buy's multiplier, read from the sheet's text.
export function perBuy(text) {
  const t = String(text);
  if (/(doubles|×2) every 5/.test(t)) return 2 ** (1 / 5);
  const x = t.match(/×\s*([\d.]+)/);
  if (x) return Number(x[1]);
  const p = t.match(/\+\s*([\d.]+)%/);
  if (p) return 1 + Number(p[1]) / 100;
  return 1;
}

export function createTiers({ tiers, stats, tuning, state }) {
  // tiers: rows like pc_t1..pc_t5. stats: rows like pc_ram, pc_gpu...
  const tierRow = n => tiers[n - 1];
  const isTop = n => String(tierRow(n).buys_per_stat).toLowerCase() === 'unlimited';
  const cap = n => isTop(n) ? Infinity : Number(tierRow(n).buys_per_stat);
  const price = n => Number(tierRow(n).price ?? tierRow(n).price_or_gate);

  // How much one stat multiplies by now.
  function mult(item, statId) {
    const s = stats.find(r => r.id === statId);
    const n = item.buys[statId] || 0;
    return perBuy(isTop(item.tier) ? s.top_tier_unlimited : s.effect_per_buy_tiers_1_to_4) ** n;
  }

  // Price of the next buy of a stat.
  function statPrice(item, statId) {
    const s = stats.find(r => r.id === statId);
    const n = item.buys[statId] || 0;
    const first = Number(s.first_buy_price_the_bot_s_price ?? s.first_buy_price_the_tier_price);
    const growth = isTop(item.tier) ? tuning.top_tier_price_growth : perBuy(s.each_next_buy_costs ?? s.each_next_buy);
    return Math.ceil(price(item.tier) * first * growth ** n);
  }

  const canBuyStat = (item, statId) => (item.buys[statId] || 0) < cap(item.tier);
  const totalBuys = item => stats.reduce((a, s) => a + (item.buys[s.id] || 0), 0);
  const maxed = item => !isTop(item.tier) && stats.every(s => (item.buys[s.id] || 0) >= cap(item.tier));

  // Is the next tier unlocked? (start / mind:id from the bed tree / debt>=N)
  function unlocked(n) {
    const row = tierRow(n);
    if (!row) return false;
    const rule = row.unlock_rule_for_the_code;
    if (rule === 'start') return true;
    if (rule.startsWith('mind:')) return !!state.ideas?.[rule.slice(5)];
    const d = rule.match(/^debt>=(\d+)$/);
    if (d) return state.highestDebt >= Number(d[1]);
    return false;
  }

  return { tierRow, isTop, cap, price, mult, statPrice, canBuyStat, totalBuys, maxed, unlocked, count: tiers.length };
}

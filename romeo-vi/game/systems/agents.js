// AGENTS: automated PCs that prompt on their own.
// Each one adds prompts per second. Their prompts move the clock, fill the
// prompt bank and burn tokens, same as Romeo's. Prices grow per copy owned.

import { num, unlocked } from './rules.js';

export function createAgents({ state, tuning, rows, economy, notify }) {
  const agents = rows.map(r => ({
    id: r.id, name: r.agent, machine: r.machine,
    pps: num(r.prompts_per_second), base: num(r.starting_cost),
    growth: 1 + num(r.cost_growth_per_buy), rule: r.unlock_rule_for_the_code, sprite: r.sprite,
  }));
  const byId = Object.fromEntries(agents.map(a => [a.id, a]));
  const owned = id => state.owned[id] || 0;
  const avgTokens = (tuning.tokens_per_prompt_min + tuning.tokens_per_prompt_max) / 2;

  // Once something shows up it stays, even if its rule stops being true.
  function visible() {
    for (const a of agents) if (!state.seen[a.id] && unlocked(a.rule, state)) state.seen[a.id] = true;
    return agents.filter(a => state.seen[a.id]);
  }

  // Price of the next `count` copies added together.
  function price(id, count) {
    const a = byId[id];
    let total = 0;
    for (let i = 0; i < count; i++) total += a.base * a.growth ** (owned(id) + i);
    return Math.ceil(total);
  }

  // How many he can buy right now (cash plus card room).
  function maxBuyable(id) {
    const budget = state.money + economy.cardRoom();
    let n = 0;
    while (n < 1000 && price(id, n + 1) <= budget) n++;
    return n;
  }

  function buy(id, mode) {
    const count = mode === 'max' ? maxBuyable(id) : mode;
    if (count < 1) return false;
    const cost = price(id, count);
    if (!economy.spend(cost)) return false;
    state.owned[id] = owned(id) + count;
    notify(`+${count} ${byId[id].name}${count > 1 ? 's' : ''}`, 'good');
    return true;
  }

  const promptsPerSecond = () => agents.reduce((sum, a) => sum + a.pps * owned(a.id), 0);

  function update(dt) {
    const p = promptsPerSecond() * dt;
    if (!p) return;
    state.clockPrompts += p;
    state.promptBank += p;
    state.agentPrompts += p;
    state.tokens += p * avgTokens;
  }

  return { list: visible, byId, owned, price, maxBuyable, buy, promptsPerSecond, update };
}

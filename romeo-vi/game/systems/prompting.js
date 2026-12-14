// PROMPTING: what Romeo sends to the AI and what comes back.
// Plays the handwritten opening prompts in order, then builds endless prompts
// from the late game templates, the word lists and the Romeo-isms.
//   Weights: every template, word and ism has a Weight (higher = more often).
//   Recency: words used in the last recent_window_prompts prompts get rarer.
//   Isms: ism_chance of prompts get a Romeo-ism before or after them,
//   long results are allowed but weighted down (long_prompt_weight).
// Each send burns tokens. Only these prompts count as unique, never the bots'.

import { randomBetween, pick } from './numbers.js';
import { num, unlocked } from './rules.js';

// Reads the "Thinking steps" column (steps separated by |).
const stepsOf = row => {
  const key = Object.keys(row).find(k => k.startsWith('thinking_steps'));
  return String(row[key] || '').split('|').map(s => s.trim()).filter(Boolean);
};
const weightOf = row => {
  const key = Object.keys(row).find(k => k.startsWith('weight'));
  const w = num(row[key]);
  return Number.isFinite(w) && row[key] !== '' ? w : 1;
};

// Picks one item, more likely the heavier its weight.
function weightedPick(items, weight) {
  const total = items.reduce((s, it) => s + weight(it), 0);
  let r = Math.random() * total;
  for (const it of items) { r -= weight(it); if (r <= 0) return it; }
  return items[items.length - 1];
}

export function createPrompting({ state, tuning, prompts, words, isms, focus, ideas }) {
  const hooks = {}; // bonus(): Delegate Code multiplier (main.js)
  const opening = prompts
    .filter(p => p.section.startsWith('Opening'))
    .sort((a, b) => Number(a.order) - Number(b.order));
  const templates = prompts.filter(p => p.section === 'Late game template');
  const openers = String(tuning.template_reply_openers).split('|');
  state.recentWords ??= [];

  const usable = row => unlocked(row.unlock_rule || 'start', state);
  const wordsFor = slot => words.filter(w => w.list.toLowerCase() === slot && usable(w));
  const recentWeight = w => weightOf(w) * (state.recentWords.includes(w.word) ? tuning.recent_weight : 1);

  function pickWord(slot) {
    const list = wordsFor(slot);
    if (!list.length) return 'it';
    const w = weightedPick(list, recentWeight);
    state.recentWords.push(w.word);
    if (state.recentWords.length > tuning.recent_window_prompts * 2) state.recentWords.shift();
    return w.word;
  }

  // Sometimes adds a Romeo-ism: "ok so add taxes to the horses pls".
  function withIsm(text) {
    if (Math.random() >= tuning.ism_chance) return text;
    const list = isms.filter(usable);
    if (!list.length) return text;
    // Length rule: isms that make the prompt longer than max_prompt_chars are
    // allowed, just rarer (their weight x long_prompt_weight).
    const tooLong = i => text.length + i.text.length + 1 > tuning.max_prompt_chars;
    const ism = weightedPick(list, i => weightOf(i) * (tooLong(i) ? tuning.long_prompt_weight : 1));
    return ism.where_before_after_the_prompt === 'before' ? `${ism.text} ${text}` : `${text} ${ism.text}`;
  }

  // Builds one late game prompt, like "add a battle pass to the horses".
  // Each [slot] is picked once, so the prompt, reply and steps all match.
  function templatePrompt() {
    const t = weightedPick(templates, weightOf);
    const picks = {};
    const fillIn = s => s.replace(/\[(\w+)\]/g, (_, slot) => (picks[slot] ??= pickWord(slot)));
    let text = fillIn(t.prompt_text);
    text = withIsm(text[0].toLowerCase() + text.slice(1));
    let reply = fillIn(t.what_the_ai_does);
    reply = reply[0].toUpperCase() + reply.slice(1);
    if (Math.random() < tuning.template_opener_chance) reply = `${pick(openers)} ${reply}`;
    const steps = stepsOf(t).map(fillIn).map(s => s[0].toUpperCase() + s.slice(1));
    return { text, reply, steps };
  }

  // The prompt that the game is typing into the box right now.
  function current() {
    if (!state.nextPrompt) {
      const p = opening[state.openingIndex];
      state.nextPrompt = p
        ? { text: p.prompt_text, reply: p.what_the_ai_does, steps: stepsOf(p) }
        : templatePrompt();
    }
    return state.nextPrompt;
  }

  // Sends the prompt. Returns { reply, steps } to show, or null if he can't yet.
  function send(now) {
    if (now < state.cooldownUntil || !focus.canPrompt()) return null;
    const p = current();
    state.chat.push({ who: 'romeo', text: p.text });
    state.uniquePrompts[p.text] = 1;
    // DELEGATE CODE (Shop): +delegate_bonus_per_bot for every bot out working.
    const boost = hooks.bonus?.() ?? 1;
    state.tokens += Math.round(randomBetween(tuning.tokens_per_prompt_min, tuning.tokens_per_prompt_max) * (ideas?.mult('tokens_per_prompt') ?? 1) * boost);
    state.promptsSent += 1;
    state.promptBank += boost;
    state.clockPrompts += 1;
    state.cooldownLength = cooldownSeconds();
    state.cooldownUntil = now + state.cooldownLength * 1000;
    focus.spendPrompt();
    if (state.openingIndex < opening.length) state.openingIndex += 1;
    state.nextPrompt = null;
    return { reply: p.reply, steps: p.steps || [] };
  }

  // Extra Focus makes the cooldown shorter (150 Focus = 1.5x faster).
  const cooldownSeconds = () => tuning.vibe_cooldown_seconds / focus.bonus();

  // A fresh template prompt that doesn't touch the one being typed (AUTO uses it).
  const randomPrompt = () => templatePrompt();

  return { hooks, current, send, cooldownSeconds, randomPrompt };
}

// SAVE: the whole game state, saved to the browser every few seconds.

const SAVE_KEY = 'romeo6_alpha';

export function freshState() {
  return {
    tokens: 0,
    promptsSent: 0,           // every prompt Romeo ever sent (drives the clock and KPIs)
    promptBank: 0,            // prompts he can spend on ideas in his head
    openingIndex: 0,          // next handwritten opening prompt
    nextPrompt: null,         // the prompt waiting in the box
    chat: [],                 // [{ who: 'romeo' | 'ai', text }]
    pending: null,            // the AI answer in progress: { reply, steps, stepsDone, replyShown }
    uniquePrompts: {},        // every different prompt text he has sent (KPI)
    cooldownUntil: 0,         // time (ms) when Vibe code is ready again
    romeoRoom: 'main',

    // Time: every prompt (Romeo's and the machines') is one hour.
    clockPrompts: 0,
    agentPrompts: 0,

    // Money
    money: 0,
    moneyEarned: 0,
    cardBalance: 0,
    cardLimit: 500,
    highestDebt: 0,           // money engines qualify on the most debt ever
    paydaysPaid: 0,
    interestCharged: 0,
    offerShown: false,

    // Focus
    focus: 100,
    weed: 0,
    smokingUntil: 0,
    smokePending: false,

    // Things
    owned: {},                // id -> how many
    seen: {},                 // id -> true once it has unlocked
    events: {},               // story events that happened (ram_problem, ...)
    roomsOwned: ['main'],
  };
}

export function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!saved) return freshState();
    const state = { ...freshState(), ...saved };
    if (!saved.clockPrompts) state.clockPrompts = state.promptsSent; // saves from before the clock
    return state;
  } catch {
    return freshState();
  }
}

let wiped = false;

export function saveState(state) {
  if (wiped) return; // don't let the page re-save itself while it reloads after a wipe
  localStorage.setItem(SAVE_KEY, JSON.stringify(state));
}

export function wipeSave() {
  wiped = true;
  localStorage.removeItem(SAVE_KEY);
}

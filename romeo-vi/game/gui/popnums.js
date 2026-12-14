// POP NUMBERS: a green "+N" that floats up from a number on screen whenever
// it goes up. Gains are added up and shown at most every 0.7 seconds per
// number, so fast-growing numbers pop steadily instead of spamming.

import { bigNumber } from '../systems/numbers.js';

const EVERY_MS = 700;

export function createPopNums(watchers) {
  // watchers: [{ el: element to pop from, get: () => current value, prefix: '$' }]
  const list = watchers.map(w => ({ ...w, last: w.get(), gained: 0, lastPop: 0 }));

  function pop(w, amount) {
    const span = document.createElement('span');
    span.className = 'popnum';
    span.textContent = `+${w.prefix || ''}${amount < 10 && amount % 1 ? amount.toFixed(1) : bigNumber(amount)}`;
    const r = w.el.getBoundingClientRect();
    span.style.left = (r.right + 4) + 'px';
    span.style.top = (r.top + r.height / 2 - 8) + 'px';
    document.body.append(span);
    setTimeout(() => span.remove(), 1200);
  }

  function update(now) {
    for (const w of list) {
      const v = w.get();
      if (v > w.last) w.gained += v - w.last;
      w.last = v;
      if (w.gained >= (w.min || 1) && now - w.lastPop > EVERY_MS) {
        pop(w, w.gained);
        w.gained = 0;
        w.lastPop = now;
      }
    }
  }

  return { update };
}

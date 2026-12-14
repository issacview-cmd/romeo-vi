// MIND TREE WINDOW: box-and-line idea trees, one branch per screen
// (art/pitch/tree_bed_prompting.png, tree_computer_hardware.png).
// Owner's split: idea trees live in the BED, hardware trees on the PC
// ("Consider the possibilities" app). Boxes read left to right by depth; a
// line joins each idea to the one it needs. Green = owned, gold = can buy,
// gray "???" = locked. Click a box for details; Space or the button buys it.

import { bigNumber } from '../systems/numbers.js';

const PLACES = {
  bed: { title: 'THE BED', sub: 'Mind tree (sleep on it)', branches: ['Prompting', 'Recursion', 'Comfort', 'The actual game', 'Issac', 'Money'] },
  pc: { title: 'HARDWARE', sub: 'Consider the possibilities', branches: ['Hardware', 'Desks', 'Bots'] },
};
const BOX_W = 150, BOX_H = 58, COL = 190, ROW = 64;

export function createMindWindow({ state, ideas }) {
  const win = document.getElementById('mind');
  const body = document.getElementById('mind-body');
  const tabs = document.getElementById('mind-tabs');
  let place = PLACES.bed, branch = place.branches[0], selected = null, lastKey = '';

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const status = i => ideas.owned(i.id) ? 'owned' : !ideas.revealed(i) ? 'locked' : ideas.canBuy(i) ? 'buy' : 'cant';

  // Lay a branch out: x by depth, y so each idea sits between the ideas that need it.
  function layout(list) {
    const inBranch = new Set(list.map(i => i.id));
    const kids = {};
    for (const i of list) if (i.needs && inBranch.has(i.needs)) (kids[i.needs] ||= []).push(i);
    const roots = list.filter(i => !i.needs || !inBranch.has(i.needs));
    const minDepth = Math.min(...list.map(i => i.depth));
    const pos = {};
    let next = 0;
    const place = i => {
      const ks = (kids[i.id] || []).sort((a, b) => a.cost - b.cost);
      ks.forEach(place);
      const y = ks.length ? ks.reduce((a, k) => a + pos[k.id].y, 0) / ks.length : next++ * ROW;
      pos[i.id] = { x: (i.depth - minDepth) * COL, y };
    };
    roots.sort((a, b) => a.cost - b.cost).forEach(place);
    return { pos, kids };
  }

  function render(force) {
    if (win.hidden) return;
    const key = [place.title, branch, selected?.id, Math.floor(state.promptBank), Object.keys(state.ideas).length].join('|');
    if (!force && key === lastKey) return;
    lastKey = key;

    win.querySelector('.mind-name').textContent = place.title;
    tabs.replaceChildren(...place.branches.filter(b => ideas.branches.includes(b)).map(b => {
      const t = el('button', 'st-tab' + (b === branch ? ' on' : ''), b);
      if (ideas.ideas.some(i => i.branch === b && ideas.canBuy(i))) t.append(el('span', 'mind-dot', '●'));
      t.onclick = () => { branch = b; selected = null; render(true); };
      return t;
    }));

    const list = ideas.ideas.filter(i => i.branch === branch);
    const { pos, kids } = layout(list);
    const w = Math.max(...Object.values(pos).map(p => p.x)) + BOX_W + 20, h = Math.max(...Object.values(pos).map(p => p.y)) + BOX_H + 20;

    const head = el('div', 'mind-head');
    head.append(el('span', 'mind-sub', place.sub), el('span', 'mind-bank', `${bigNumber(state.promptBank)} prompts to spend`));
    const legend = el('div', 'mind-legend');
    for (const [c, t] of [['owned', 'Owned'], ['buy', 'Can buy'], ['locked', 'Locked']]) legend.append(el('span', 'lg ' + c, t));
    head.append(legend);

    // Lines (SVG) under the boxes.
    const canvas = el('div', 'mind-canvas');
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    for (const i of list) for (const k of kids[i.id] || []) {
      const a = pos[i.id], b = pos[k.id], x1 = a.x + BOX_W, y1 = a.y + BOX_H / 2, x2 = b.x, y2 = b.y + BOX_H / 2, mx = (x1 + x2) / 2;
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', `M${x1} ${y1} H${mx} V${y2} H${x2}`);
      p.setAttribute('class', ideas.owned(i.id) ? 'line on' : 'line');
      svg.append(p);
    }
    canvas.append(svg);
    for (const i of list) {
      const s = status(i), p = pos[i.id];
      const box = el('button', `mind-box ${s}${selected?.id === i.id ? ' sel' : ''}`);
      box.style.left = p.x + 'px'; box.style.top = p.y + 'px';
      box.append(el('b', null, s === 'locked' ? '???' : i.name), el('span', 'mind-cost', s === 'owned' ? 'OWNED' : bigNumber(i.cost)));
      box.onclick = () => { selected = i; render(true); };
      canvas.append(box);
    }
    const scroller = el('div', 'mind-scroll');
    scroller.append(canvas);

    // Details for the selected idea.
    const info = el('div', 'mind-info');
    const i = selected;
    if (i) {
      const s = status(i), top = el('div', 'mi-top');
      top.append(el('b', null, s === 'locked' ? '???' : i.name), el('span', 'mi-cost', s === 'owned' ? 'OWNED' : `${bigNumber(i.cost)} prompts`));
      info.append(top, el('p', null, s === 'locked' ? 'Think of the idea before it first.' : i.what));
      if (i.needs && ideas.byId[i.needs]) info.append(el('small', null, `Needs: ${ideas.revealed(ideas.byId[i.needs]) ? ideas.byId[i.needs].name : '???'}`));
      if (s === 'buy' || s === 'cant') {
        const btn = el('button', 'small gold', s === 'buy' ? 'THINK IT (Space)' : 'Not enough prompts');
        btn.disabled = s !== 'buy';
        btn.onclick = buySelected;
        info.append(btn);
      }
    } else info.append(el('p', 'muted', 'Click an idea to see what it does.'));

    body.replaceChildren(head, scroller, info);
  }

  function buySelected() { if (selected && ideas.buy(selected.id)) render(true); }
  addEventListener('keydown', e => {
    if (win.hidden || e.key !== ' ' || !document.getElementById('ask').hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    buySelected();
  }, true);

  document.getElementById('mind-close').onclick = () => { win.hidden = true; };

  return {
    // where: 'bed' (idea trees) or 'pc' (hardware trees)
    open(where = 'bed') {
      place = PLACES[where] || PLACES.bed;
      if (!place.branches.includes(branch)) { branch = place.branches[0]; selected = null; }
      win.hidden = false;
      render(true);
    },
    get isOpen() { return !win.hidden; },
    render,
  };
}

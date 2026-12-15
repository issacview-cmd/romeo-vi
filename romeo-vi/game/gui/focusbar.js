// FOCUS BAR: KH2-style. Green bar is 0-100. Anything over 100 shows as a gold
// fill across the green, as a percent of the next 100, plus one green dot for
// every full extra 100. Also shows the joint button and debuff tags.

export function createFocusBar({ state, focus, brrr, tuning }) {
  const green = document.getElementById('focus-green');
  const gold = document.getElementById('focus-gold');
  const dots = document.getElementById('focus-dots');
  const value = document.getElementById('focus-value');
  // Owner: Focus fills up SLOWLY in blue chips; drops show nothing unless a debuff is on
  // (set state.focusDebuffUntil = Date.now() + ms from whatever causes one).
  brrr.track({ id: 'focus', kind: 'focus', fromRomeo: true, slow: tuning.focus_brrr_slow, quietLoss: () => !((state.focusDebuffUntil || 0) > Date.now()), get: () => state.focus, el: value, chipFmt: n => String(Math.round(n * 10) / 10) });
  const smokeBtn = document.getElementById('smoke');
  const tags = document.getElementById('debuffs');
  smokeBtn.onclick = () => focus.smoke();

  // Unlit joint under the token count (owner): only there when he has weed.
  // Click it to light up, which starts the baseball mini game.
  // Art: art/joint/joint_unlit.png if the art session made one, else the first
  // burn frame with the ember cut off.
  const jointBtn = document.getElementById('joint-btn');
  const jointImg = jointBtn.querySelector('img'), jointCount = jointBtn.querySelector('small');
  jointBtn.onclick = () => focus.smoke();
  jointImg.onerror = () => {
    jointImg.onerror = null;
    const sheet = new Image();
    sheet.onload = () => {
      const c = Object.assign(document.createElement('canvas'), { width: 48, height: 16 }), g = c.getContext('2d');
      g.drawImage(sheet, 0, 0, 42, 16, 0, 0, 42, 16); // no ember, no smoke
      g.fillStyle = '#160a28'; g.fillRect(41, 6, 1, 6);  // close off the tip
      jointImg.src = c.toDataURL();
    };
    sheet.src = '../art/joint/joint_burn.png';
  };
  jointImg.src = '../art/joint/joint_unlit.png';
  // Gold-ring hover version from the art session.
  jointBtn.onmouseenter = () => { if (jointImg.src.endsWith('joint_unlit.png')) jointImg.src = '../art/joint/joint_unlit_hover.png'; };
  jointBtn.onmouseleave = () => { if (jointImg.src.endsWith('joint_unlit_hover.png')) jointImg.src = '../art/joint/joint_unlit.png'; };

  let shownDots = -1;

  function update() {
    const f = Math.max(0, brrr.shown('focus')); // number brrr: Focus plays out chip by chip too
    const extra = Math.max(0, f - 100);
    green.style.width = Math.min(100, f) + '%';
    gold.style.width = (extra % 100) + '%';
    const full = Math.floor(extra / 100);
    if (full !== shownDots) {
      shownDots = full;
      dots.replaceChildren(...Array.from({ length: Math.min(full, 20) }, () => Object.assign(document.createElement('i'), { className: 'dot' })));
    }
    value.textContent = Math.floor(f);
    document.querySelector('#hud .focus').classList.toggle('super', focus.superFocus());
    document.body.classList.toggle('super-focus', focus.superFocus()); // portrait glows too
    smokeBtn.textContent = focus.smoking() ? focus.restLabel() : `Smoke a joint (${state.weed})`;
    smokeBtn.disabled = focus.smoking() || state.weed < 1;
    jointBtn.hidden = focus.smoking() || state.weed < 1;
    jointCount.textContent = `Smoke · ${state.weed} left`;

    const list = [];
    if (focus.superFocus()) list.push(`SUPER FOCUS ${Math.ceil(((state.superFocusUntil || 0) - Date.now()) / 1000)}s`);
    if (f <= 0) list.push('Fried');
    if (focus.napping()) list.push('Napping: not working');
    else if (focus.smoking()) list.push('Baked');
    const text = list.join('|');
    if (tags.dataset.text !== text) {
      tags.dataset.text = text;
      tags.replaceChildren(...list.map(t => Object.assign(document.createElement('span'), { className: t.startsWith('SUPER') ? 'tag super' : 'tag', textContent: t })));
    }
  }

  return { update };
}

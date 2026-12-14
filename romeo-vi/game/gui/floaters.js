// FLOATERS: + and - text that rises over Romeo's head saying what happened.
// At most one every floating_text_seconds so it stays readable. Small,
// frequent ones (like "-7 Focus") are dropped if the line is busy.
// Also the one-at-a-time yes/no popup.

export function createFloaters({ tuning }) {
  const queue = [];
  const live = [];
  let lastShown = 0;

  function notify(text, kind = 'neutral', minor = false) {
    if (minor && queue.length) return;
    queue.push({ text, kind });
    if (queue.length > 6) queue.splice(0, queue.length - 6);
  }

  function update(now) {
    if (queue.length && now - lastShown > tuning.floating_text_seconds * 1000) {
      live.push({ ...queue.shift(), born: now });
      lastShown = now;
    }
    while (live.length && now - live[0].born > 2500) live.shift();
  }

  // Draws at Romeo's head, in world pixels.
  function draw(g, x, y, now) {
    g.save();
    g.font = 'bold 9px Consolas, monospace';
    g.textAlign = 'center';
    for (const f of live) {
      const t = (now - f.born) / 2500;
      g.globalAlpha = 1 - t * t;
      const yy = y - 50 - t * 22;
      g.fillStyle = '#000';
      g.fillText(f.text, x + 1, yy + 1);
      g.fillStyle = f.kind === 'good' ? '#7CFC8A' : f.kind === 'bad' ? '#FF6B6B' : '#E8E8F0';
      g.fillText(f.text, x, yy);
    }
    g.restore();
  }

  // ---------- yes / no popup, one at a time ----------
  const asks = [];
  const box = document.getElementById('ask');
  // ask({ ..., escCloses: true }) makes Esc just close it instead of picking the second button.
  let current = null;
  function ask(a) { asks.push(a); showNext(); }
  function showNext() {
    if (!box.hidden || !asks.length) return;
    const a = asks.shift();
    current = a;
    box.querySelector('h3').textContent = a.title;
    box.querySelector('p').textContent = a.text;
    const [yes, no] = box.querySelectorAll('button');
    // Key caps from art/keys: yellow SPACE confirms, grey ESC declines.
    const label = (btn, key, text) => {
      const img = document.createElement('img');
      img.className = 'keycap'; img.src = `../art/keys/${key}_idle.png`; img.dataset.key = key;
      btn.replaceChildren(img, document.createTextNode(text));
    };
    label(yes, 'key_space_confirm', a.yes);
    if (a.escCloses) no.replaceChildren(document.createTextNode(a.no)); // Esc just closes; this one is clicked
    else label(no, 'key_esc', a.no);
    yes.onclick = () => { box.hidden = true; a.onYes?.(); showNext(); };
    no.onclick = () => { box.hidden = true; a.onNo?.(); showNext(); };
    box.hidden = false;
  }

  addEventListener('keydown', e => {
    if (box.hidden) return;
    const [yes, no] = box.querySelectorAll('button');
    // Show the cap pressed for a beat, then act.
    const press = btn => { const img = btn.querySelector('img'); if (img) img.src = `../art/keys/${img.dataset.key}_pressed.png`; };
    if (e.key === ' ' || e.key === 'Enter') { press(yes); yes.click(); }
    else if (e.key === 'Escape') { press(no); if (current?.escCloses) { box.hidden = true; showNext(); } else no.click(); }
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  return { notify, update, draw, ask };
}

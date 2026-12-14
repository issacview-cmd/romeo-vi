// MOBILE (owner: landscape only). On a touch screen:
//   - big USE (Space) and BACK (Esc) buttons, bottom right; they press the real keys
//   - tap the floor to walk there (main.js), tap anything to use it (already worked)
//   - baseball: tap anywhere to swing
//   - the left column (portrait, tokens, map, KPIs) is a pull-out STATS drawer
//   - held sideways only: a "turn your phone" card in portrait
// Sound already wakes on the first tap (systems/sound.js).

export const isTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export function createMobile() {
  if (!isTouch()) return { on: false };
  document.body.classList.add('touch');

  // Press a key for real (window listeners get it; target is body so .matches() works).
  const press = key => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    setTimeout(() => document.body.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true })), 60);
  };

  const pad = document.createElement('div');
  pad.id = 'touchpad';
  pad.innerHTML = '<button class="tp-back">BACK</button><button class="tp-use">USE</button>';
  document.body.append(pad);
  const hold = (btn, key) => btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); btn.classList.add('down'); press(key); setTimeout(() => btn.classList.remove('down'), 120); });
  hold(pad.querySelector('.tp-use'), ' ');
  hold(pad.querySelector('.tp-back'), 'Escape');

  // STATS drawer: the left column slides in over the room.
  const tab = document.createElement('button');
  tab.id = 'stats-tab';
  tab.textContent = 'STATS';
  document.body.append(tab);
  tab.addEventListener('click', e => { e.stopPropagation(); document.body.classList.toggle('drawer'); });
  document.getElementById('stage').addEventListener('click', e => {
    if (document.body.classList.contains('drawer') && !e.target.closest('#sidecol')) document.body.classList.remove('drawer');
  });

  // Baseball: tap anywhere (not a button) to swing.
  addEventListener('pointerdown', e => {
    if (document.getElementById('baseball')?.hidden !== false || e.target.closest('button, #touchpad')) return;
    press(' ');
  });

  // While a window or popup is up, hide USE/BACK and the STATS tab (windows have their own close buttons).
  const WINDOWS = ['pc', 'mind', 'station', 'welcome', 'baked', 'title', 'baseball']; // baseball: tap anywhere swings
  setInterval(() => document.body.classList.toggle('win-open', WINDOWS.some(id => document.getElementById(id)?.hidden === false)), 150);

  // Hints say TAP, not SPACE.
  const bb = document.querySelector('#baseball .bb-label');
  if (bb) bb.textContent = 'INHALE: tap in the green';

  // Turn your phone.
  const rotate = document.createElement('div');
  rotate.id = 'rotate';
  rotate.innerHTML = '<div class="rot-phone"></div><b>TURN YOUR PHONE</b><span>ROMEO VI plays sideways</span>';
  document.body.append(rotate);

  return { on: true, press };
}

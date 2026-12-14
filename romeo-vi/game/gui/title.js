// TITLE SCREEN: logo, a random splash line (like Minecraft), and Start.
// Shows every time the game opens. The splash lines live in
// romeo-vi/art/title/splash_lines.txt, one per line: just type a new one.

const ART = '../art/title/';

export async function showTitle() {
  const screen = document.getElementById('title');
  const splash = document.getElementById('splash');
  const start = document.getElementById('start');

  try {
    const lines = (await (await fetch(ART + 'splash_lines.txt')).text())
      .split('\n').map(s => s.trim()).filter(Boolean);
    splash.textContent = lines[Math.floor(Math.random() * lines.length)];
  } catch { splash.hidden = true; }

  // The button swaps between its three pictures.
  const look = name => { start.src = ART + `start_button_${name}.png`; };
  start.onmouseenter = () => look('hover');
  start.onmouseleave = () => look('idle');
  start.onmousedown = () => look('pressed');
  start.onmouseup = () => look('hover');

  screen.hidden = false;
  return new Promise(done => {
    const go = () => {
      removeEventListener('keydown', onKey);
      screen.classList.add('leaving');
      setTimeout(() => { screen.hidden = true; done(); }, 400);
    };
    const onKey = e => { if (e.key === 'Enter' || e.key === ' ') go(); };
    start.onclick = go;
    addEventListener('keydown', onKey);
  });
}

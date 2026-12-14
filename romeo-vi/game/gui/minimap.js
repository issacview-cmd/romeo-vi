// ROOM MAP: a live mini map in the left column. Every owned room, Romeo
// (gold dot), bots (cyan dots) and computers (green = ready, gray = cooling,
// red = rogue). The room Romeo is in is outlined. Click a room to walk there.

export function createMinimap({ state, world, bots, station, romeo }) {
  const canvas = document.getElementById('minimap');
  const g = canvas.getContext('2d');
  const W = canvas.width, pad = 6;
  const k = (W - pad * 2) / world.width;
  canvas.height = Math.round(world.height * k + pad * 2);
  let timer = 0;

  const toMap = (x, y) => [pad + x * k, pad + y * k];

  function draw() {
    g.clearRect(0, 0, W, canvas.height);
    const here = world.roomAt(romeo.me.x, romeo.me.y);
    for (const r of world.rooms) {
      const [x, y] = toMap(r.px, r.py);
      g.fillStyle = '#2e2560'; g.fillRect(x, y, r.pw * k, r.ph * k);           // floor
      g.fillStyle = '#4a3a9a'; g.fillRect(x, y, r.pw * k, 2 * world.tile * k);  // back wall
      g.strokeStyle = r === here ? '#3ce6ff' : '#160a28'; g.lineWidth = r === here ? 2 : 1;
      g.strokeRect(x + 0.5, y + 0.5, r.pw * k - 1, r.ph * k - 1);
    }
    // Computers
    const now = Date.now();
    for (const r of world.rooms) for (const o of r.objects) {
      const pc = o.slot?.startsWith('pc_') && state.slots[o.slot];
      if (!pc) continue;
      const [x, y] = toMap(r.px + o.x + o.s.w / 2, r.py + o.y);
      g.fillStyle = pc.rogue ? '#c81e28' : station.ready(pc, now) ? '#4fd463' : '#8a8da6';
      g.fillRect(Math.round(x) - 2, Math.round(y) - 4, 4, 3);
    }
    // Bots, then Romeo on top
    g.fillStyle = '#3ce6ff';
    for (const b of Object.values(bots.bots)) { const [x, y] = toMap(b.x, b.y); g.fillRect(Math.round(x) - 1, Math.round(y) - 2, 3, 3); }
    const [rx, ry] = toMap(romeo.me.x, romeo.me.y);
    g.fillStyle = '#160a28'; g.fillRect(Math.round(rx) - 3, Math.round(ry) - 4, 6, 6);
    g.fillStyle = '#ffff55'; g.fillRect(Math.round(rx) - 2, Math.round(ry) - 3, 4, 4);
  }

  canvas.addEventListener('click', e => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * W / rect.width - pad) / k, y = ((e.clientY - rect.top) * canvas.height / rect.height - pad) / k;
    const r = world.roomAt(x, y);
    if (r) romeo.goTo(r.id);
  });

  function update(dt) {
    timer -= dt;
    if (timer > 0) return;
    timer = 0.1;
    draw();
  }

  return { update };
}

// DEV GRID: press G to see the tile grid, every object's box and position,
// and the mouse position in room pixels. Used to place things properly.
// Positions shown are the same numbers used in data/rooms.json
// (x, y = the object's bottom-left corner inside its room).

export function createDevGrid({ world, tile }) {
  let on = localStorage.getItem('romeo6_grid') === '1';
  const mouse = { x: 0, y: 0 };
  addEventListener('keydown', e => {
    if (e.key === 'g' || e.key === 'G') { on = !on; localStorage.setItem('romeo6_grid', on ? '1' : '0'); }
  });

  function draw(g) {
    if (!on) return;
    g.save();
    g.font = '7px Consolas, monospace';
    for (const r of world.rooms) {
      // Tile lines and tile numbers
      g.strokeStyle = 'rgba(0,255,255,.35)';
      g.lineWidth = 0.5;
      for (let x = 0; x <= r.pw; x += tile) { g.beginPath(); g.moveTo(r.px + x + .25, r.py); g.lineTo(r.px + x + .25, r.py + r.ph); g.stroke(); }
      for (let y = 0; y <= r.ph; y += tile) { g.beginPath(); g.moveTo(r.px, r.py + y + .25); g.lineTo(r.px + r.pw, r.py + y + .25); g.stroke(); }
      g.fillStyle = 'rgba(0,255,255,.8)';
      for (let x = 0; x < r.pw; x += tile) g.fillText(String(x), r.px + x + 1, r.py + 7);
      for (let y = tile; y < r.ph; y += tile) g.fillText(String(y), r.px + 1, r.py + y - 1);

      // Object boxes with sprite name and position
      for (const o of r.objects) {
        const left = r.px + o.x, bottom = r.py + o.y;
        g.strokeStyle = o.action ? '#ff0' : '#f0f';
        g.lineWidth = 0.75;
        g.strokeRect(left + .5, bottom - o.s.h + .5, o.s.w - 1, o.s.h - 1);
        g.fillStyle = '#000a';
        const label = `${o.sprite} ${o.x},${o.y}`;
        g.fillRect(left, bottom + 1, g.measureText(label).width + 2, 8);
        g.fillStyle = o.action ? '#ff0' : '#f6f';
        g.fillText(label, left + 1, bottom + 7);
      }
    }
    // Mouse position
    const r = world.roomAt(mouse.x, mouse.y);
    if (r) {
      const label = `${r.id} ${Math.round(mouse.x - r.px)},${Math.round(mouse.y - r.py)}`;
      g.fillStyle = '#000c';
      g.fillRect(mouse.x + 6, mouse.y - 12, g.measureText(label).width + 4, 10);
      g.fillStyle = '#0ff';
      g.fillText(label, mouse.x + 8, mouse.y - 4);
    }
    g.restore();
  }

  return { draw, mouse, get on() { return on; } };
}

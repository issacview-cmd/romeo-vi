// AUTO-TAG: works out from the room layout what's buyable and what's clickable,
// so saving in the Room editor can never break the game.
//   - Click actions by art: the bot / upgrade / server outlines, weed locker, bed.
//   - Slots by position: each desk (workshop_furn_008) is desk_1..n in reading
//     order; the computer (agent_intern) and bot spot nearest a desk share its
//     number; chargers pair up left-to-right with the desks on that side.
// Anything already tagged in rooms.json (an action or slot set in the editor) is kept.

const ACTIONS_BY_ART = {
  ph_buy_bots: ['buy_bots'],
  ph_upgrade_pc: ['upgrade_computer', 'Upgrade station'],
  ph_unlock_server: ['unlock_server_room'],
  workshop_furn_087: ['weed_stash', 'Weed stash'],
  bed: ['nap', 'Bed'],
};
const DESK = 'workshop_furn_008', PC = 'agent_intern', BOT = 'ph_buy_bots', CHARGER = 'ph_charger';

export function autoTag(layout) {
  let base = 0; // slot numbers keep counting from room to room
  for (const room of layout.rooms) {
    const objs = room.objects;
    for (const o of objs) {
      const a = ACTIONS_BY_ART[o.sprite];
      if (a && !o.action) { o.action = a[0]; if (a[1] && !o.label) o.label = a[1]; }
    }
    if (objs.some(o => o.slot)) { base = Math.max(base, ...objs.filter(o => o.slot).map(o => +o.slot.split('_')[1] || 0)); continue; } // tagged by hand: trust it

    const of = s => objs.filter(o => o.sprite === s);
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const nearest = (o, list) => list.reduce((best, d) => dist(o, d) < dist(o, best) ? d : best);
    const desks = of(DESK);
    if (!desks.length) continue;
    // Reading order: top row first, then left to right.
    const top = Math.min(...desks.map(d => d.y));
    desks.sort((a, b) => (a.y > top + 30) - (b.y > top + 30) || a.x - b.x);
    desks.forEach((d, i) => { d.slot = `desk_${base + i + 1}`; });
    const n = d => d.slot.split('_')[1];
    for (const o of of(PC)) o.slot = `pc_${n(nearest(o, desks))}`;
    for (const o of of(BOT)) o.slot = `bot_${n(nearest(o, desks))}`;

    // Chargers: split into left and right halves, match with desks on that side, top first.
    const mid = desks.reduce((s, d) => s + d.x, 0) / desks.length;
    const chargers = of(CHARGER).sort((a, b) => a.x - b.x);
    const half = Math.floor(chargers.length / 2);
    const sides = [[chargers.slice(0, half), desks.filter(d => d.x < mid)], [chargers.slice(half), desks.filter(d => d.x >= mid)]];
    for (const [cs, ds] of sides) cs.forEach((c, i) => { if (ds[i]) c.slot = `charger_${n(ds[i])}`; });
    // Owner: the buy-a-bot outlines sit on the chargers. A bot outline on a charger takes
    // that charger's desk number; one anywhere else still goes with its nearest desk.
    for (const o of of(BOT)) {
      const c = chargers.find(c => c.slot && dist(o, c) < 24);
      if (c) o.slot = `bot_${c.slot.split('_')[1]}`;
    }
    base += desks.length;
  }
  return layout;
}

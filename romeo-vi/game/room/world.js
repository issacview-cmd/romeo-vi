// WORLD: the rooms, what's in them, and what is under the mouse.
// Rooms sit side by side and connect through a doorway at doorway_y.

import { drawSprite, tileSprite } from './sprites.js';

const EDGE = '#1c1c22', WALL = '#686868';

// visible(o): optional. Says if a bought-later thing (slot) or a click area
// (placeholder with an action) should show yet.
export function createWorld(layout, sprites, { skin, visible = () => true } = {}) {
  const T = layout.tile;
  const rooms = layout.rooms.map(r => ({
    ...r,
    px: r.x, py: r.y, pw: r.w * T, ph: r.h * T,
    objects: r.objects.map(o => ({ ...o, room: r.id, s: sprites[o.sprite] })),
  }));
  const byId = Object.fromEntries(rooms.map(r => [r.id, r]));
  const width = Math.max(...rooms.map(r => r.px + r.pw)) + 16;
  const height = Math.max(...rooms.map(r => r.py + r.ph)) + 16;

  const roomAt = (x, y) => rooms.find(r => x >= r.px && x < r.px + r.pw && y >= r.py && y < r.py + r.ph);

  // The clickable object under (x, y), topmost first.
  function objectAt(x, y) {
    const hits = rooms.flatMap(r => r.objects.filter(o => o.action && visible(o)).map(o => {
      const left = r.px + o.x, bottom = r.py + o.y;
      return { o, left, top: bottom - o.s.h, right: left + o.s.w, bottom };
    })).filter(b => x >= b.left && x < b.right && y >= b.top && y < b.bottom);
    hits.sort((a, b) => b.bottom - a.bottom);
    return hits[0]?.o || null;
  }

  // Can Romeo's feet be at (x, y)? Floor of any room (not the wall), or a doorway.
  function walkable(x, y) {
    // The doorway between two rooms comes first: it crosses each room's side edge.
    const dy = layout.doorway_y;
    if (y >= dy - 24 && y <= dy + 16 && rooms.some((a, i) => rooms[i + 1] && x >= a.px + a.pw - 8 && x <= rooms[i + 1].px + 8)) return true;
    const r = roomAt(x, y);
    return !!r && y >= r.py + 2 * T + 6 && y <= r.py + r.ph - 2 && x >= r.px + 6 && x <= r.px + r.pw - 6;
  }

  // Where Romeo stands in a room, in world pixels.
  const home = id => { const r = byId[id]; return { x: r.px + r.romeo_home[0], y: r.py + r.romeo_home[1] }; };

  // The points Romeo walks through to get from one room to another.
  function route(fromId, toId) {
    const a = byId[fromId], b = byId[toId];
    const y = layout.doorway_y;
    const leftToRight = a.px < b.px;
    return [
      { x: leftToRight ? a.px + a.pw - 12 : a.px + 12, y },
      { x: leftToRight ? b.px + 12 : b.px + b.pw - 12, y },
      home(toId),
    ];
  }

  function drawRooms(g) {
    for (const r of rooms) {
      tileSprite(g, sprites[r.floor], r.px, r.py + 2 * T, r.px + r.pw, r.py + r.ph);
      tileSprite(g, sprites[r.wall], r.px, r.py, r.px + r.pw, r.py + 2 * T);
      drawSprite(g, sprites[r.door], r.px + r.door_x * T, r.py + 2 * T);
      g.strokeStyle = EDGE; g.lineWidth = 1; g.strokeRect(r.px - 5.5, r.py - 5.5, r.pw + 11, r.ph + 11);
      g.strokeStyle = WALL; g.lineWidth = 4; g.strokeRect(r.px - 3, r.py - 3, r.pw + 6, r.ph + 6);
      g.strokeStyle = EDGE; g.lineWidth = 1; g.strokeRect(r.px - 0.5, r.py - 0.5, r.pw + 1, r.ph + 1);
    }
    // Hallway floor across the gap between rooms, so the way through is visible.
    const dy = layout.doorway_y;
    rooms.forEach((a, i) => {
      const b = rooms[i + 1];
      if (b) tileSprite(g, sprites[a.floor], a.px + a.pw - 6, dy - 34, b.px + 6, dy + 18);
    });
    // Doorways: a strip of floor joining each pair of neighbouring rooms.
    for (let i = 0; i < rooms.length - 1; i++) {
      const a = rooms[i], b = rooms[i + 1];
      tileSprite(g, sprites[a.floor], a.px + a.pw - 1, layout.doorway_y - 20, b.px + 1, layout.doorway_y + 12);
    }
  }

  // DEPTH: who draws in front. Things lower on screen are closer, so they draw
  // later: depth = where the thing touches the floor (its bottom y).
  // Something sitting ON another thing (a monitor on a desk, a soda on a
  // table) touches the floor where its base does, so it takes the base's
  // depth plus a hair. That way Romeo is in front of the desk AND its monitor,
  // or behind both. The editor's layer number only orders things on the same base.
  function restsOn(r, o) {
    const left = o.x, right = o.x + o.s.w;
    return r.objects.filter(b => b !== o && !b.s.placeholder && b.s.h > o.s.h
      && o.y <= b.y && o.y > b.y - b.s.h // its bottom is inside the base's picture...
      && left < b.x + b.s.w && right > b.x) // ...and they overlap side to side
      .sort((a, b) => a.y - b.y)[0];
  }
  for (const r of rooms) for (const o of r.objects) {
    const base = restsOn(r, o);
    o.base = base; // things on a desk you haven't bought yet stay hidden with it
    const floor = base ? base.y : o.y;
    const order = ((o.depth ?? o.y) % 1000) / 10000; // tie-break between things on the same base
    o.sortDepth = r.py + floor + (base ? 0.05 : 0) + order;
  }
  const depthOf = o => o.sortDepth;

  // Everything that stands on the floor, as draw calls sortable by depth.
  function standing() {
    // Placeholder outlines are for planning in the editor; the game skips them.
    return rooms.flatMap(r => r.objects.filter(o => !o.s.placeholder && (!o.slot || visible(o)) && (!o.base?.slot || visible(o.base))).map(o => ({
      depth: o.sortDepth,
      draw: g => drawSprite(g, (skin && skin(o)) || o.s, r.px + o.x, r.py + o.y, o.flip),
    })));
  }

  return { tile: T, depthOf, isVisible: visible, rooms, byId, width, height, roomAt, objectAt, home, route, walkable, drawRooms, standing };
}

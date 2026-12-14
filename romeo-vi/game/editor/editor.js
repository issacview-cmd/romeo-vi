// ROOM EDITOR: shows one room big. Drag things to move them, add art from
// the library, change the room's size and tiles, add new rooms, then Save.
// Save sends everything to the server, which writes data/rooms.json and
// data/sprites.json (old copies kept as .bak). Refresh the game to see it.
//
// Positions are the same numbers the game uses: x, y = an object's
// bottom-left corner inside its room. depth (optional) = draw it as if its
// bottom were at this y (used to put the monitor on top of the desk).
// flip (optional) = mirrored left to right.
// The little buttons beside the selected thing: ⇋ flip, + / − move it a layer up or down.

import { loadJson } from '../systems/sheet.js';
import { loadSprites, drawSprite, tileSprite } from '../room/sprites.js';
import { createLibrary } from './library.js';

const PAD = 16;        // empty border around the room in the view
const ROOM_GAP = 32;   // space between rooms side by side
// What clicking an object can do in the game. The buy_ ones are not built yet:
// buy_desks (desk area), buy_computer (on a bought desk), upgrade_computer
// (rarity colors), buy_bots (bot area).
const ACTIONS = ['', 'open_pc', 'weed_stash', 'buy_desks', 'buy_computer', 'upgrade_computer', 'buy_bots', 'unlock_server_room'];

const $ = id => document.getElementById(id);
const layout = await loadJson('rooms');
// What the room file looked like when the editor opened, to catch someone
// else (Claude, another window) changing it before you save.
let onDisk = JSON.stringify(layout);
const defs = await loadJson('sprites');
const sprites = await loadSprites(defs);
const T = layout.tile;

// ---------- state ----------
let roomIndex = 0;
let selected = null;   // { kind: 'object', obj } or { kind: 'marker', key }
let drag = null;       // { dx, dy } offset from the mouse to the thing's corner
let dirty = false;
const history = [];
const room = () => layout.rooms[roomIndex];
const snap = v => { const s = Number($('snap').value); return Math.round(v / s) * s; };

// Remembers the layout before a change, so Undo can bring it back.
function remember() {
  history.push(JSON.stringify(layout));
  if (history.length > 100) history.shift();
  dirty = true;
  status();
}
function undo() {
  const last = history.pop();
  if (!last) return;
  Object.assign(layout, JSON.parse(last));
  selected = null;
  roomIndex = Math.min(roomIndex, layout.rooms.length - 1);
  dirty = true;
  refreshAll();
}

function status(text) {
  $('status').textContent = text || (dirty ? 'Not saved yet' : 'Saved');
}

// Loads one new sprite (after the library adds it to sprites.json).
async function loadOne(id) {
  Object.assign(sprites, await loadSprites({ [id]: defs[id] }));
}

// ---------- markers: Romeo's spot and the agent PC spots ----------
function markers() {
  const r = room();
  const list = [{ key: 'romeo_home', color: '#0ff', label: 'Romeo', get: () => r.romeo_home, set: p => { r.romeo_home = p; } }];
  if (r.id === 'main') {
    for (const [id, p] of Object.entries(layout.agent_spots || {})) {
      list.push({ key: id, color: '#f93', label: id.replace('agent_', ''), get: () => p, set: v => { layout.agent_spots[id] = v; } });
    }
  }
  return list;
}

// ---------- drawing ----------
const canvas = $('view'), g = canvas.getContext('2d');

function fit() {
  const r = room();
  canvas.width = r.w * T + PAD * 2;
  canvas.height = r.h * T + PAD * 2;
  const stage = $('stage');
  const k = Math.max(1, Math.floor(Math.min((stage.clientWidth - 20) / canvas.width, (stage.clientHeight - 20) / canvas.height) * 2) / 2);
  canvas.style.width = canvas.width * k + 'px';
  canvas.style.height = canvas.height * k + 'px';
}

const box = o => { const s = sprites[o.sprite]; return { x: o.x, y: o.y - s.h, w: s.w, h: s.h }; };

function draw() {
  const r = room(), pw = r.w * T, ph = r.h * T;
  g.fillStyle = '#0e0f14';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.save();
  g.translate(PAD, PAD);
  tileSprite(g, sprites[r.floor], 0, 2 * T, pw, ph);
  tileSprite(g, sprites[r.wall], 0, 0, pw, 2 * T);
  drawSprite(g, sprites[r.door], r.door_x * T, 2 * T);
  g.strokeStyle = '#686868'; g.lineWidth = 2; g.strokeRect(-1, -1, pw + 2, ph + 2);

  // Objects, back to front (same order as the game).
  const order = [...r.objects].sort((a, b) => (a.depth ?? a.y) - (b.depth ?? b.y));
  for (const o of order) drawSprite(g, sprites[o.sprite], o.x, o.y, o.flip);

  if ($('show-grid').checked) {
    g.strokeStyle = 'rgba(0,255,255,.18)'; g.lineWidth = 0.5;
    for (let x = 0; x <= pw; x += T) { g.beginPath(); g.moveTo(x + .25, 0); g.lineTo(x + .25, ph); g.stroke(); }
    for (let y = 0; y <= ph; y += T) { g.beginPath(); g.moveTo(0, y + .25); g.lineTo(pw, y + .25); g.stroke(); }
  }

  // Clickable objects get a thin yellow outline; the selected one a gold box.
  for (const o of r.objects) {
    const b = box(o);
    const isSel = selected?.kind === 'object' && selected.obj === o;
    if (!isSel && !o.action) continue;
    g.strokeStyle = isSel ? '#f2c94c' : 'rgba(255,255,0,.35)';
    g.lineWidth = isSel ? 1 : 0.5;
    g.strokeRect(b.x + .5, b.y + .5, b.w - 1, b.h - 1);
  }

  g.font = '7px Consolas, monospace';
  for (const m of markers()) {
    const [x, y] = m.get();
    const isSel = selected?.kind === 'marker' && selected.key === m.key;
    g.fillStyle = m.color;
    g.globalAlpha = isSel ? 1 : 0.75;
    g.beginPath(); g.arc(x, y, isSel ? 4 : 3, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    g.fillText(m.label, x + 5, y + 3);
  }
  g.restore();
  placeTools();
}

// ---------- the little buttons beside the selected thing ----------
const tools = $('obj-tools');
function placeTools() {
  if (selected?.kind !== 'object') { tools.hidden = true; return; }
  const b = box(selected.obj), k = canvas.clientWidth / canvas.width;
  tools.hidden = false;
  tools.style.left = canvas.offsetLeft + (PAD + b.x + b.w) * k + 4 + 'px';
  tools.style.top = canvas.offsetTop + (PAD + b.y) * k + 'px';
}

const depthOf = o => o.depth ?? o.y;
function flipSelected() {
  remember();
  selected.obj.flip = !selected.obj.flip;
  if (!selected.obj.flip) delete selected.obj.flip;
  showProps();
}
// Moves it one layer up (+1) or down (-1): just past the next thing in that direction.
function layer(dir) {
  const o = selected.obj, mine = depthOf(o);
  const others = room().objects.filter(k => k !== o).map(depthOf);
  const next = dir > 0 ? Math.min(...others.filter(d => d >= mine)) : Math.max(...others.filter(d => d <= mine));
  if (!Number.isFinite(next)) return status(dir > 0 ? 'Already on top' : 'Already at the back');
  remember();
  o.depth = next + dir;
  showProps();
}
$('tool-flip').onclick = flipSelected;
$('tool-up').onclick = () => layer(1);
$('tool-down').onclick = () => layer(-1);

// ---------- mouse: select and drag ----------
function mouse(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * canvas.width / r.width - PAD,
    y: (e.clientY - r.top) * canvas.height / r.height - PAD,
  };
}

function thingAt(x, y) {
  for (const m of markers()) {
    const [mx, my] = m.get();
    if (Math.hypot(mx - x, my - y) < 6) return { kind: 'marker', key: m.key };
  }
  const hits = room().objects.filter(o => { const b = box(o); return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h; });
  hits.sort((a, b) => (b.depth ?? b.y) - (a.depth ?? a.y)); // the one drawn on top wins
  return hits[0] ? { kind: 'object', obj: hits[0] } : null;
}

const posOf = sel => sel.kind === 'object' ? [sel.obj.x, sel.obj.y] : markers().find(m => m.key === sel.key).get();
function moveTo(sel, x, y) {
  if (sel.kind === 'object') { sel.obj.x = x; sel.obj.y = y; }
  else markers().find(m => m.key === sel.key).set([x, y]);
}

canvas.addEventListener('mousedown', e => {
  const p = mouse(e);
  selected = thingAt(p.x, p.y);
  if (selected) {
    remember();
    const [x, y] = posOf(selected);
    drag = { dx: p.x - x, dy: p.y - y, moved: false };
  }
  showProps();
});
addEventListener('mousemove', e => {
  if (!drag) return;
  const p = mouse(e);
  moveTo(selected, snap(p.x - drag.dx), snap(p.y - drag.dy));
  drag.moved = true;
  showProps();
});
addEventListener('mouseup', () => {
  if (drag && !drag.moved) { history.pop(); dirty = history.length > 0 || dirty; status(); } // a click without a move changes nothing
  drag = null;
});

// ---------- keyboard ----------
addEventListener('keydown', e => {
  if (e.target.matches('input, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); return save(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); return undo(); }
  if (!selected) return;
  const step = e.shiftKey ? 8 : 1;
  const nudge = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (nudge) {
    e.preventDefault();
    remember();
    const [x, y] = posOf(selected);
    moveTo(selected, x + nudge[0], y + nudge[1]);
    return showProps();
  }
  if (selected.kind !== 'object') return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'd') { e.preventDefault(); copySelected(); }
  if (e.key === 'f' || e.key === 'F') flipSelected();
  if (e.key === '+' || e.key === '=') layer(1);
  if (e.key === '-' || e.key === '_') layer(-1);
});

function removeSelected() {
  remember();
  room().objects.splice(room().objects.indexOf(selected.obj), 1);
  selected = null;
  showProps();
}
function copySelected() {
  remember();
  const copy = { ...selected.obj, x: selected.obj.x + 8, y: selected.obj.y + 8 };
  room().objects.push(copy);
  selected = { kind: 'object', obj: copy };
  showProps();
}

// ---------- panels ----------
function field(label, input) {
  const row = document.createElement('label');
  row.className = 'field';
  row.append(Object.assign(document.createElement('span'), { textContent: label }), input);
  return row;
}
function numberInput(value, onChange, allowBlank) {
  const i = Object.assign(document.createElement('input'), { type: 'number', value: value ?? '' });
  i.onchange = () => { remember(); onChange(i.value === '' && allowBlank ? undefined : Number(i.value)); refreshAll(); };
  return i;
}
function textInput(value, onChange) {
  const i = Object.assign(document.createElement('input'), { value: value ?? '' });
  i.onchange = () => { remember(); onChange(i.value); refreshAll(); };
  return i;
}
function selectInput(options, value, onChange) {
  const s = document.createElement('select');
  s.append(...options.map(o => new Option(o || '(none)', o)));
  s.value = value ?? '';
  s.onchange = () => { remember(); onChange(s.value); refreshAll(); };
  return s;
}
function button(text, onClick, cls) {
  return Object.assign(document.createElement('button'), { textContent: text, onclick: onClick, className: cls || '' });
}
const spriteIds = () => Object.keys(sprites).filter(id => !sprites[id].cell).sort();

function showProps() {
  const panel = $('obj-props');
  if (!selected) {
    panel.innerHTML = '<p class="muted">Click something in the room.<br>Drag to move. Arrow keys nudge (Shift = 8px).<br>Delete removes it. Ctrl+D copies it.<br>F flips it. + / − moves it a layer up or down.</p>';
    return;
  }
  if (selected.kind === 'marker') {
    const m = markers().find(k => k.key === selected.key);
    const [x, y] = m.get();
    panel.replaceChildren(
      Object.assign(document.createElement('p'), { textContent: `Marker: ${m.label}` }),
      field('x', numberInput(x, v => m.set([v, m.get()[1]]))),
      field('y', numberInput(y, v => m.set([m.get()[0], v]))),
    );
    return;
  }
  const o = selected.obj, def = defs[o.sprite];
  panel.replaceChildren(
    field('Art', selectInput(spriteIds(), o.sprite, v => { o.sprite = v; })),
    field('x', numberInput(o.x, v => { o.x = v; })),
    field('y (bottom)', numberInput(o.y, v => { o.y = v; })),
    field('Depth', numberInput(o.depth, v => { if (v === undefined) delete o.depth; else o.depth = v; }, true)),
    field('Click does', selectInput(ACTIONS, o.action, v => { if (v) o.action = v; else { delete o.action; delete o.label; } })),
    field('Hover text', textInput(o.label, v => { if (v) o.label = v; else delete o.label; })),
    field('Slot', textInput(o.slot, v => { if (v) o.slot = v; else delete o.slot; })),
    field('Art size', numberInput(def.scale ?? 1, async v => { def.scale = v || 1; await loadOne(o.sprite); refreshAll(); })),
    Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Depth: blank = automatic. Bigger = drawn on top. Art size changes every copy of this art. Slot: desk_1, pc_1, bot_1, charger_1… = bought later in the game (number = which set it belongs to).' }),
    Object.assign(document.createElement('div'), { className: 'row' }),
  );
  panel.lastChild.append(
    button('Copy', copySelected),
    button('To front', () => { remember(); o.depth = Math.max(...room().objects.map(k => k.depth ?? k.y)) + 1; refreshAll(); }),
    button('To back', () => { remember(); o.depth = Math.min(...room().objects.map(k => k.depth ?? k.y)) - 1; refreshAll(); }),
    button('Delete', removeSelected, 'danger'),
  );
}

// Tile-type art (floors, walls, doors) for the room's pickers.
const tileIds = prefix => spriteIds().filter(id => id.startsWith(prefix));

function showRoomProps() {
  const r = room();
  const panel = $('room-props');
  panel.replaceChildren(
    field('ID', Object.assign(document.createElement('input'), { value: r.id, disabled: true })),
    field('Name', textInput(r.name, v => { r.name = v; })),
    field('Width (tiles)', numberInput(r.w, v => { r.w = Math.max(4, v); })),
    field('Height (tiles)', numberInput(r.h, v => { r.h = Math.max(4, v); })),
    field('Floor', selectInput(tileIds('floor'), r.floor, v => { r.floor = v; })),
    field('Wall', selectInput(tileIds('wall'), r.wall, v => { r.wall = v; })),
    field('Door', selectInput(tileIds('door'), r.door, v => { r.door = v; })),
    field('Door spot (tile)', numberInput(r.door_x, v => { r.door_x = v; })),
    Object.assign(document.createElement('div'), { className: 'row' }),
  );
  if (r.id !== 'main') {
    panel.lastChild.append(button('Delete room', () => {
      if (!confirm(`Delete the room "${r.name}"?`)) return;
      remember();
      layout.rooms.splice(roomIndex, 1);
      roomIndex = 0; selected = null;
      refreshAll();
    }, 'danger'));
  }
}

function showRoomPick() {
  $('room-pick').replaceChildren(...layout.rooms.map((r, i) => new Option(r.name, i)));
  $('room-pick').value = roomIndex;
}

// Rooms sit side by side in list order, so their x is worked out, not typed.
function lineUpRooms() {
  let x = 0;
  for (const r of layout.rooms) { r.x = x; r.y = 0; x += r.w * T + ROOM_GAP; }
}

function addRoom() {
  const name = prompt('Name the new room:', 'New room');
  if (!name) return;
  remember();
  let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'room';
  while (layout.rooms.some(r => r.id === id)) id += '_2';
  const like = room();
  layout.rooms.push({
    id, name, x: 0, y: 0, w: 10, h: 8,
    floor: like.floor, wall: like.wall, door: like.door, door_x: 0,
    romeo_home: [160, 180], objects: [],
  });
  roomIndex = layout.rooms.length - 1;
  selected = null;
  refreshAll();
}

function refreshAll() {
  lineUpRooms();
  showRoomPick();
  showRoomProps();
  showProps();
  fit();
  status();
}

// ---------- save ----------
async function save() {
  const now = JSON.stringify(await loadJson('rooms'));
  if (now !== onDisk && !confirm('The room file changed since you opened the editor (maybe Claude or another window changed it). Save anyway and replace those changes?\n\nCancel, then reload the editor to get the new version.')) return;
  lineUpRooms();
  status('Saving…');
  const res = await fetch('/api/save-layout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rooms: layout, sprites: defs }),
  });
  if (res.ok) { dirty = false; onDisk = JSON.stringify(layout); status('Saved. Refresh the game to see it.'); }
  else status('Save failed: ' + await res.text());
}

// ---------- wire up ----------
$('room-pick').onchange = e => { roomIndex = Number(e.target.value); selected = null; refreshAll(); };
$('add-room').onclick = addRoom;
$('undo').onclick = undo;
$('save').onclick = save;
$('back').onclick = () => { if (!dirty || confirm('You have changes that are not saved. Leave anyway?')) { dirty = false; location.href = 'index.html'; } };
addEventListener('resize', fit);
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

// The library puts new things in the middle of the room, selected.
createLibrary({
  defs, sprites, loadOne,
  onPick: id => {
    remember();
    const r = room(), s = sprites[id];
    const o = { sprite: id, x: snap((r.w * T - s.w) / 2), y: snap(r.h * T / 2 + s.h / 2) };
    r.objects.push(o);
    selected = { kind: 'object', obj: o };
    showProps();
  },
});

refreshAll();
status('Saved');
(function loop() { draw(); requestAnimationFrame(loop); })();

window.editor = { layout, defs, sprites }; // debug handle

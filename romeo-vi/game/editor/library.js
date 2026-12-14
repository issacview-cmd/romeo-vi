// LIBRARY: the left panel of the room editor.
//   "In the game" = every sprite already in data/sprites.json.
//   "All art"     = every .png in asset-library/, by folder, searchable.
// Clicking an item calls onPick(spriteId). Art that isn't a sprite yet gets
// added to sprites.json first (ID made from its file name).

const ROOT = '../../';
const MAX_SHOWN = 300; // big folders show the first 300 matches; search to narrow

export function createLibrary({ defs, sprites, loadOne, onPick }) {
  const $ = id => document.getElementById(id);
  const grid = $('lib-grid'), folderPick = $('lib-folder'), search = $('lib-search');
  let mode = 'game', art = null;

  function item(thumb, name, pick) {
    const el = document.createElement('div');
    el.className = 'lib-item';
    el.title = name;
    const label = document.createElement('span');
    label.textContent = name;
    el.append(thumb, label);
    el.onclick = pick;
    return el;
  }

  // A sprite drawn small, with its crop and scale.
  function spriteThumb(s) {
    const c = document.createElement('canvas');
    c.width = s.w; c.height = s.h;
    c.getContext('2d').drawImage(s.img, s.sx, s.sy, s.sw, s.sh, 0, 0, s.w, s.h);
    c.style.width = s.w * Math.min(2, 64 / Math.max(s.w, s.h)) + 'px'; // small art shows 2x
    return c;
  }

  function showGame() {
    // Placeholder outlines (ph_...) first, so they're easy to find.
    grid.replaceChildren(...Object.keys(sprites).sort((a, b) => (b.startsWith('ph_') - a.startsWith('ph_')) || a.localeCompare(b))
      .filter(id => !sprites[id].cell) // skip animation sheets (Romeo)
      .map(id => item(spriteThumb(sprites[id]), id, () => onPick(id))));
  }

  // Turns a file into a sprite ID, reusing one that already shows the whole file.
  async function spriteFor(file) {
    const existing = Object.keys(defs).find(id => defs[id].file === file && !defs[id].crop && !defs[id].cell);
    if (existing) return existing;
    const base = file.split('/').pop().replace(/\.png$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    let id = base, n = 2;
    while (defs[id]) id = `${base}_${n++}`;
    defs[id] = { file };
    await loadOne(id);
    return id;
  }

  function showArt() {
    const folder = folderPick.value, q = search.value.trim().toLowerCase();
    const files = art.filter(f => f.startsWith(folder + '/') && (!q || f.toLowerCase().includes(q)));
    grid.replaceChildren(...files.slice(0, MAX_SHOWN).map(f => {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = ROOT + f.split('/').map(encodeURIComponent).join('/');
      return item(img, f.split('/').pop(), async () => onPick(await spriteFor(f)));
    }));
    if (files.length > MAX_SHOWN) {
      const more = document.createElement('p');
      more.className = 'muted';
      more.textContent = `${files.length - MAX_SHOWN} more. Search to find them.`;
      grid.append(more);
    }
  }

  async function show(which) {
    mode = which;
    document.querySelectorAll('#library .tab').forEach(t => t.classList.toggle('on', t.dataset.lib === which));
    $('lib-art-filters').hidden = which !== 'art';
    if (which === 'game') return showGame();
    if (!art) {
      art = await (await fetch('/api/art')).json();
      const folders = [...new Set(art.map(f => f.split('/').slice(0, 2).join('/')))].sort();
      folderPick.replaceChildren(...folders.map(f => new Option(f.replace('asset-library/', ''), f)));
      const furniture = folders.find(f => f.includes('PostApoc_Workshop'));
      if (furniture) folderPick.value = furniture; // start on furniture, not effects
    }
    showArt();
  }

  document.querySelectorAll('#library .tab').forEach(t => { t.onclick = () => show(t.dataset.lib); });
  folderPick.onchange = showArt;
  search.oninput = showArt;
  show('game');

  return { refresh: () => mode === 'game' && showGame() };
}

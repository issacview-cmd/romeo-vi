// SHEET: loads the synced Google Sheet tabs from data/sheet/ and turns rows
// into objects keyed by header ("Prompt text" -> prompt_text).

const key = h => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export async function loadTab(name) {
  const res = await fetch(`data/sheet/${name}.json`);
  const { values } = await res.json();
  const [header, ...rows] = values;
  const keys = header.map(key);
  return rows
    .filter(r => r.some(c => String(c ?? '').trim() !== ''))
    .map(r => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
}

// Tuning tab -> { id: value }, numbers turned into numbers.
export async function loadTuning() {
  const rows = await loadTab('tuning');
  const out = {};
  for (const r of rows) {
    const n = Number(r.value);
    out[r.id] = r.value !== '' && !Number.isNaN(n) ? n : r.value;
  }
  return out;
}

export async function loadJson(name) {
  return (await fetch(`data/${name}.json`)).json();
}

// For tabs with more than one table (like Bot upgrades): every row whose
// first cell is "ID" starts a new table. Returns rows keyed by their table's
// header, skipping notes and blank rows (real rows have a lowercase ID).
export async function loadSections(name) {
  const res = await fetch(`data/sheet/${name}.json`);
  const { values } = await res.json();
  const rows = [];
  let keys = null;
  for (const r of values) {
    if (r[0] === 'ID') { keys = r.map(key); continue; }
    if (!keys || !/^[a-z]/.test(String(r[0] ?? ''))) continue;
    rows.push(Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
  }
  return rows;
}

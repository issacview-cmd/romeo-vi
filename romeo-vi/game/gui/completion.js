// GAME COMPLETION (owner): a rolling "% complete" that starts at 97.0000001 and
// crawls toward 100 but never gets there (scope creep). It knows where the game
// ends: the end is owning everything there is (every Shop item, every Mind tree
// idea, every side hustle, every room). The more of that he owns, the closer it gets.
// Tuning: completion_start (97.0000001), completion_curve (how slow the last bit is).

export function createCompletion({ state, tuning, shopRows, mindRows, engines, rooms }) {
  const el = document.getElementById('completion');
  const start = () => Number(tuning.completion_start ?? 97.0000001);
  const parts = () => [
    [shopRows.length, shopRows.filter(r => (state.owned[r.id] || 0) > 0).length],
    [mindRows.length, mindRows.filter(r => state.ideas?.[r.id]).length],
    [engines.length, engines.filter(e => state.engines?.[e.id]).length],
    [rooms.length - 1, rooms.slice(1).filter(r => state.roomsOwned.includes(r.id)).length], // the first room is free
  ];
  // Share of the game done, 0..1.
  function progress() {
    let all = 0, got = 0;
    for (const [a, g] of parts()) { all += a; got += g; }
    return all ? got / all : 0;
  }
  // Never 100: the last 3% shrinks forever. Even owning everything leaves 0.0000001%.
  const target = () => {
    const s = start(), gap = 100 - s - 1e-7;
    return s + gap * (1 - (1 - progress()) ** (tuning.completion_curve || 2));
  };
  let shown = start();
  function update(dt) {
    const t = target();
    shown += (t - shown) * Math.min(1, dt * 1.5);
    // Rolling: the last digits always tick a little, so it feels like it's working on it.
    const wobble = (Math.sin(performance.now() / 90) + 1) * 4e-8;
    el.innerHTML = `GAME <b>${Math.min(99.9999999, shown + wobble).toFixed(7)}%</b> COMPLETE`;
  }
  return { update, progress, target };
}

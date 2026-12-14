// PORTRAIT: Romeo's face in the bottom-right corner, always on. The face
// follows what's happening (art session: art/ui/portrait_frame.png + the
// 96x96 mood faces in art/moments/). First match wins, top to bottom.

const FACE = f => `../art/moments/${f}.png`;

export function createPortrait({ state, focus, pc }) {
  const img = document.querySelector('#portrait .pt-face');
  let shown = '', paid = state.paydaysPaid, moneyUntil = 0;

  function mood(now) {
    if (state.paydaysPaid > paid) { paid = state.paydaysPaid; moneyUntil = now + 4000; }
    if (Object.values(state.slots || {}).some(s => s.rogue)) return 'romeo_mood_panic';
    if (!document.getElementById('welcome').hidden) return 'romeo_welcome';
    if (now < moneyUntil) return 'romeo_mood_money';
    if ((focus.smoking() && state.restKind === 'joint') || now < (state.bakedUntil || 0) || (state.bakedUntil && state.focus > 100)) return 'romeo_baked'; // smoking, then while the joint's bonus Focus (gold bar) lasts, at least baked_face_minutes
    if (state.focus < 30) return 'romeo_mood_tired';
    if ((pc.isOpen && pc.app === 'chat') || state.pending) return 'romeo_mood_focused';
    return 'romeo_mood_neutral';
  }

  function update() {
    const m = mood(Date.now());
    if (m !== shown) { shown = m; img.src = FACE(m); }
  }

  return { update };
}

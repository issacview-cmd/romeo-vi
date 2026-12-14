// SPRITES: loads every image listed in data/sprites.json and draws them.

const ROOT = '../../'; // the game folder sits two levels below "game idea"

export async function loadSprites(defs) {
  const cache = {};
  const sprites = {};
  await Promise.all(Object.entries(defs).filter(([id]) => !id.startsWith('_')).map(async ([id, def]) => {
    if (!cache[def.file]) {
      cache[def.file] = new Promise((ok, fail) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = () => fail(new Error('Missing art: ' + def.file));
        img.src = ROOT + def.file.split('/').map(encodeURIComponent).join('/');
      });
    }
    const img = await cache[def.file];
    const [sx, sy, sw, sh] = def.crop || [0, 0, img.width, img.height];
    const scale = def.scale || 1;
    sprites[id] = { img, sx, sy, sw, sh, w: Math.round(sw * scale), h: Math.round(sh * scale), cell: def.cell, frames: def.frames, scale, placeholder: !!def.placeholder };
  }));
  return sprites;
}

// Draws a sprite with its bottom-left corner at (x, y). flip mirrors it left to right.
export function drawSprite(g, s, x, y, flip) {
  if (!flip) return g.drawImage(s.img, s.sx, s.sy, s.sw, s.sh, Math.round(x), Math.round(y - s.h), s.w, s.h);
  g.save();
  g.translate(Math.round(x) + s.w, 0);
  g.scale(-1, 1);
  g.drawImage(s.img, s.sx, s.sy, s.sw, s.sh, 0, Math.round(y - s.h), s.w, s.h);
  g.restore();
}

// Fills a box by repeating a sprite.
export function tileSprite(g, s, x0, y0, x1, y1) {
  for (let y = y0; y < y1; y += s.h) {
    for (let x = x0; x < x1; x += s.w) {
      const w = Math.min(s.w, x1 - x), h = Math.min(s.h, y1 - y);
      g.drawImage(s.img, s.sx, s.sy, w * s.sw / s.w, h * s.sh / s.h, x, y, w, h);
    }
  }
}

// Draws one frame of an animation sheet (48x48 cells, one row per direction),
// with the character's feet at (x, y). flip mirrors it to face left.
// The sheet's scale (sprites.json) draws it bigger or smaller.
export function drawFrame(g, s, row, frame, x, y, flip) {
  const c = s.cell, d = Math.round(c * (s.scale || 1));
  g.save();
  g.translate(Math.round(x), Math.round(y));
  if (flip) g.scale(-1, 1);
  const below = s.pivot ? (c - s.pivot) * (s.scale || 1) : 0; // feet above the cell bottom
  g.drawImage(s.img, frame * c, row * c, c, c, -d / 2, -d + below, d, d);
  g.restore();
}

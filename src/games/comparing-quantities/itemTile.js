// itemTile.js
// Comparing Quantities — ONE procedurally baked "sticker" behind every picnic
// item, so no emoji has to survive on the basket's orange weave unaided.
//
// WHY A BAKED TEXTURE AND NOT GRAPHICS PER ITEM
// ---------------------------------------------
// A round can show ten items on each of three cards plus ten in Teddy's basket,
// and every item is rebuilt on each round. Drawing a rounded rect + stroke +
// shadow with Graphics for each of those would be 40 objects per round, each with
// its own draw calls.
//
// Instead the tile is rasterised ONCE into a CanvasTexture and reused as a plain
// Image for every glyph, at every size — a single Image is the cheapest display
// object Phaser has. It is also the only approach that gets a soft edge: Graphics
// cannot blur, but canvas 2D can, so the shadow and the anti-aliased corners come
// free.
//
// NOTHING HERE IS TUNABLE — every number comes from ITEM_TILE in tuning.js.
import { ITEM_TILE } from '@/games/comparing-quantities/tuning';

// The texture is baked at a fixed high resolution and then SCALED to whatever a
// round's glyph size happens to be. Baking per-glyph-size would leak a new
// texture per round and never release it.
const BAKE_PX = 128;

// One key for the whole game: the art does not vary, only the scale applied to
// it at draw time.
export const ITEM_TILE_KEY = 'compareqty-item-tile';

/**
 * Bake (or return the already-baked) item tile texture.
 *
 * Idempotent: a scene restart re-runs create(), and `textures.exists` is the
 * check that stops a second bake from replacing a texture that live Images are
 * currently displaying.
 *
 * @param {Phaser.Scene} scene
 * @returns {string} the texture key, ready for `add.image(...)`
 */
export function makeItemTileTexture(scene) {
  if (scene.textures.exists(ITEM_TILE_KEY)) return ITEM_TILE_KEY;

  const size = BAKE_PX;
  const radius = size * ITEM_TILE.radiusFrac;
  // The shadow needs room to fall, so the canvas is slightly taller than the
  // tile and the tile is drawn that far up from the bottom.
  const pad = Math.max(2, Math.round(size * 0.06));
  const w = size;
  const h = size + pad;

  const tex = scene.textures.createCanvas(ITEM_TILE_KEY, w, h);
  const ctx = tex.getContext();

  const left = 0;
  const top = 0;
  const boxW = size;
  const boxH = size;

  ctx.clearRect(0, 0, w, h);

  // ---- the drop shadow ----------------------------------------------------
  // Drawn as a blurred rounded rect, then the white tile is painted on top of
  // it, so only the sliver that sticks out below remains visible.
  const drawRounded = (x, y, bw, bh, r) => {
    const rad = Math.min(r, bw / 2, bh / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + bw - rad, y);
    ctx.quadraticCurveTo(x + bw, y, x + bw, y + rad);
    ctx.lineTo(x + bw, y + bh - rad);
    ctx.quadraticCurveTo(x + bw, y + bh, x + bw - rad, y + bh);
    ctx.lineTo(x + rad, y + bh);
    ctx.quadraticCurveTo(x, y + bh, x, y + bh - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  };

  if (ITEM_TILE.shadowAlpha > 0) {
    const drop = ITEM_TILE.shadowDropPx * (size / 64);
    const rgb = ITEM_TILE.shadowColor;
    const r = (rgb >> 16) & 0xff;
    const g = (rgb >> 8) & 0xff;
    const b = rgb & 0xff;
    ctx.save();
    ctx.shadowColor = `rgba(${r}, ${g}, ${b}, ${ITEM_TILE.shadowAlpha})`;
    ctx.shadowBlur = Math.max(2, size * 0.05);
    ctx.shadowOffsetY = drop;
    ctx.fillStyle = 'rgba(0, 0, 0, 1)';
    drawRounded(left, top, boxW, boxH, radius);
    ctx.fill();
    ctx.restore();
  }

  // ---- the tile itself ----------------------------------------------------
  const fr = (ITEM_TILE.fillColor >> 16) & 0xff;
  const fg = (ITEM_TILE.fillColor >> 8) & 0xff;
  const fb = ITEM_TILE.fillColor & 0xff;
  ctx.fillStyle = `rgba(${fr}, ${fg}, ${fb}, ${ITEM_TILE.fillAlpha})`;
  drawRounded(left, top, boxW, boxH, radius);
  ctx.fill();

  // ---- the hairline ------------------------------------------------------
  if (ITEM_TILE.strokeWidth > 0) {
    const sr = (ITEM_TILE.strokeColor >> 16) & 0xff;
    const sg = (ITEM_TILE.strokeColor >> 8) & 0xff;
    const sb = ITEM_TILE.strokeColor & 0xff;
    // Inset by half the stroke so the line is not clipped by the canvas edge.
    const inset = ITEM_TILE.strokeWidth / 2;
    ctx.strokeStyle = `rgba(${sr}, ${sg}, ${sb}, ${ITEM_TILE.strokeAlpha})`;
    ctx.lineWidth = ITEM_TILE.strokeWidth * (size / 64);
    drawRounded(
      left + inset,
      top + inset,
      boxW - inset * 2,
      boxH - inset * 2,
      radius - inset
    );
    ctx.stroke();
  }

  // A CanvasTexture is not uploaded until it is told it changed. Without this the
  // first frame shows a blank (and Phaser's WebGL renderer keeps showing the
  // empty upload until the texture is refreshed again).
  tex.refresh();

  return ITEM_TILE_KEY;
}

/**
 * The display size of the tile for a glyph of `glyphSize` px.
 * Returned as { w, h } so callers do not repeat the fraction maths.
 */
export function itemTileSize(glyphSize) {
  const w = glyphSize * ITEM_TILE.sizeFrac;
  return { w, h: w };
}

/**
 * The SCALE to apply to the baked tile so it renders at `glyphSize`.
 *
 * USE THIS, NOT setDisplaySize(). setDisplaySize() works by writing
 * scaleX/scaleY, and these tiles are then animated with a `scale` tween on
 * entry — the tween overwrites that derived scale with its own target, so the
 * tile snapped to its native 128px bake and every item got an enormous white
 * slab behind it. Holding the target as an explicit scale means the tween can
 * animate TO it and land on the right size.
 */
export function itemTileScale(glyphSize) {
  return (glyphSize * ITEM_TILE.sizeFrac) / BAKE_PX;
}

// The baked width, so callers can sanity-check the scale they derive.
export const ITEM_TILE_BAKED_PX = BAKE_PX;

/**
 * The vertical offset that centres the baked tile's VISIBLE box on the glyph.
 *
 * The bake reserves `pad` px of shadow room below the tile, so the tile's centre
 * sits above the canvas centre by `pad / 2`. Scaled to the requested size, that
 * becomes this offset — without it every sticker would ride a few px low.
 */
export function itemTileOffsetY(glyphSize) {
  const { w } = itemTileSize(glyphSize);
  const pad = Math.max(2, Math.round(BAKE_PX * 0.06));
  const scale = w / BAKE_PX;
  return (pad / 2) * scale;
}

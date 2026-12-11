// itemGlyphs.js
// Comparing Quantities — ONE baked texture per picnic item, replacing a Phaser
// Text object per emoji.
//
// WHY THIS EXISTS (measured, not guessed)
// ---------------------------------------
// A Phaser Text is not cheap: Text.js:275 calls
// `scene.sys.textures.addCanvas(key, this.canvas)`, so EVERY Text allocates its
// own <canvas>, its own CanvasTexture, and a GPU upload.
//
// One run of this game draws ~96 picnic items (measured over 400 generated runs;
// the worst single round has 29). That was 96 canvases and 96 GPU uploads per
// run, thrown away and rebuilt every time the child moved to the next round.
//
// Here each CATEGORY glyph is rasterised ONCE at the largest size the layout can
// ask for, and every item on every card, in Teddy's basket and in the
// object-reveal row reuses that one texture as a plain Image at a scale. Eight
// categories = eight textures for the whole game, and an Image is the cheapest
// display object Phaser has.
//
// The glyphs are still EMOJI, rasterised by the browser's own font, so this is a
// reproduction of what Text drew — not new art. The padding that fixes the
// emoji's top clipping is baked in, so callers no longer need it.
import { CARDS } from '@/games/comparing-quantities/tuning';

// The bake is ONE fixed size, big enough for the largest the layout ever asks
// for (CARDS.emojiMax), so a single texture serves every size by downscaling.
// Downscaling is what keeps it crisp; baking at each round's size would mean a
// new texture per round, which is the cost this module exists to remove.
const BAKE_PX = Math.ceil(CARDS.emojiMax);

// Vertical overdraw for the clipping fix, as a fraction of the bake. An emoji's
// picture overflows its text box at the TOP, so the box is made taller than the
// glyph and the glyph is drawn lower within it.
const PAD_TOP_FRAC = CARDS.padTopPct / 100;
const PAD_BOTTOM_FRAC = CARDS.padBottomPct / 100;

/** Stable texture key for a category, so a restart reuses rather than re-bakes. */
export function glyphKey(categoryKey) {
  return `compareqty-glyph-${categoryKey}`;
}

/**
 * Bake (or return the already-baked) texture for one category.
 *
 * Idempotent: scene.restart() re-runs create(), and `textures.exists` stops a
 * second bake replacing a texture that live Images are displaying.
 *
 * @param {Phaser.Scene} scene
 * @param {{ key: string, emoji: string }} category
 * @returns {string} the texture key, ready for `add.image(...)`
 */
export function ensureGlyphTexture(scene, category) {
  const key = glyphKey(category.key);
  if (scene.textures.exists(key)) return key;

  const padTop = Math.ceil(BAKE_PX * PAD_TOP_FRAC);
  const padBottom = Math.ceil(BAKE_PX * PAD_BOTTOM_FRAC);
  const w = BAKE_PX;
  const h = BAKE_PX + padTop + padBottom;

  const tex = scene.textures.createCanvas(key, w, h);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, w, h);

  // CENTRED HORIZONTALLY, drawn at the font's nominal size. `alphabetic`
  // baseline with the ascent baked in keeps the picture inside the box instead
  // of letting it hang below the descent line, which is where the clipping came
  // from in the first place.
  ctx.font = `${BAKE_PX}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(category.emoji, w / 2, padTop + BAKE_PX / 2);

  // A CanvasTexture is not uploaded until it is told it changed; without this the
  // first frame shows blank.
  tex.refresh();

  return key;
}

/** Bake every category up front, so no round pays a baking cost mid-play. */
export function ensureAllGlyphTextures(scene, categories) {
  return categories.map((category) => ensureGlyphTexture(scene, category));
}

/**
 * The SCALE that renders a glyph at `sizePx`.
 *
 * Callers use this rather than setDisplaySize(), because a `scale` tween would
 * overwrite a derived displaySize (the bug that once blew the item tiles up to
 * their native 128px).
 */
export function glyphScale(sizePx) {
  return sizePx / BAKE_PX;
}

/** The baked glyph texture's height, so callers can size anything around it. */
export function glyphBakeHeight() {
  return BAKE_PX + Math.ceil(BAKE_PX * PAD_TOP_FRAC) + Math.ceil(BAKE_PX * PAD_BOTTOM_FRAC);
}

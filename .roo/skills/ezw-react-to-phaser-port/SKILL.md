---
name: ezw-react-to-phaser-port
description: Use when porting an existing React/DOM game into a Phaser game in EZ Wonders - a single-Game.jsx game rebuilt as GamePage.jsx + GameScene.js, "recreate this game in Phaser", matching a React game's layout 1:1, or when a Phaser port shows clipped/hidden/misplaced objects. Also use before writing any Phaser v4 code that relies on masks, crops, tween scales or hit areas - it lists the APIs that SILENTLY FAIL in this build.
---

# React game -> Phaser game (porting)

Porting is **not** a rewrite. The learning design, wording, audio and round logic already exist and are already approved; the job is to re-express the presentation on the shared Phaser canvas. Anything you improve along the way is a change the user did not ask for.

Read skill `ezw-new-game-workflow` first for the folder/registry contract, and `ezw-game-tuning` for the tunables rule. This skill covers what is specific to **replacing** an existing React game.

## Never
- Never change the game's `key` / `slug` / `route` / `progressKey`. The port keeps identity, so saved plays, unlocks and the catalogue keep working. Only `load:` changes (to `GamePage`).
- Never change the `game` passed to `logPlaySession` — it must equal `progressKey` or the server silently rejects every session.
- Never port `speechSynthesis`. If the React version already chains pre-recorded clips, port that chain to `this.sound` instead.
- Never assume a React layout element should be kept. Ask; some are page chrome that now lives outside the canvas.

## Phase 0 - Read before writing a line
1. Read the **entire** React `Game.jsx`. Note, explicitly: constants (`TOTAL_ROUNDS`), helpers (`shuffle`, `clamp`, generators), the block/level structure, the exact user-facing strings, and every `useEffect`/ref that is doing real work behind the JSX.
2. Read `src/games/registry.js` for the existing entry.
3. Read one sibling Phaser game end to end (`GamePage.jsx`, `Game.jsx`, `GameScene.js`, `assets.js`, `tuning.js`, `levels.js`).
4. Read `BaseGame.jsx`, `BasePreloadScene.js`, `BaseScene.js`, and `common/` (`audioState`, `numbersVoice`, `sceneAssets`, `uiHelpers`, `starProgress`).

## Phase 1 - Spec the split
Write down, before coding:
- **Pure logic** -> `levels.js` (no Phaser, no DOM). Every generator and helper from the React file lands here, and the exported names should match the React ones so the diff is reviewable.
- **Assets** -> `assets.js` (`IMAGES` + `AUDIO`, flattened into `ASSET_MANIFEST`).
- **Sound chains** -> `voice.js` when the React version chains clips.
- **Every number** -> `tuning.js`. Nothing inline in the scene.
- **Presentation** -> `GameScene.js`.

Pure logic gets a Vitest file (`levels.test.js`). See `ezw-round-generators-testing`.

## Phase 2 - Port order
1. `levels.js` + tests. Prove the round logic before any pixels exist.
2. `tuning.js` with the layout in reading order, each block commented with *why* the value is what it is.
3. `GamePage.jsx` copied from a sibling (gates: `NameGate` -> `GameAccessGate` -> game).
4. `Game.jsx` wiring `BaseGame` + `BasePreloadScene` + `logPlaySession`.
5. `GameScene.js` built top-to-bottom in the order it reads on screen.
6. Registry `load:` swapped, last.
Run lint + build after each step.

## Phase 3 - Fidelity
Match the React game's:
- **Structure**: same round count, same difficulty blocks, same distractor generation. Port, don't redesign.
- **Strings**: identical wording, including punctuation and emoji.
- **States**: the same phases (playing / wrong / correct / complete) and the same transition rules.
- **Layout**: the same reading order top to bottom.

Where Phaser cannot match DOM for free (rounded backgrounds, flex centring, `overflow: hidden`), draw it explicitly — see the landmines below. Do **not** substitute a different look just because it is easier.

## Phase 4 - The Phaser v4 landmines in THIS build

**Verify every API against `node_modules/phaser` before using it.** These were all confirmed by reading the source in this repo, and each one fails SILENTLY — no error, no warning, just a wrong screen.

### Masks do nothing on WebGL
`Phaser.Display.Masks.GeometryMask` implements only `preRenderCanvas`. There is **no** `preRenderWebGL` anywhere in `node_modules/phaser/src`. So `setMask()` / `createGeometryMask()` is a **silent no-op** on the WebGL renderer, and masked content paints unclipped across the whole canvas.
- Do not use masks for clipping. See "Clipping" below.
- [`src/games/game-16/scenes/ShapesScene.js`](src/games/game-16/scenes/ShapesScene.js) documents the same trap and the rejected alternatives (`FilterList.addMask` WebGL-only and unsupported on Containers; `setCrop` on Text not consulted by the WebGL text path; a second Camera collided with `BaseCamera.ignore`).

### `setCrop()` does not reposition the object
A crop selects which texture pixels are drawn, but the slice is painted at the offset it naturally occupies **inside** the full texture. Cropping an image centred at `x` to `(cropX, 0, w, h)` puts the slice's left edge at `x - textureWidth/2 + cropX`. If you animate `cropX` without compensating `x`, the content drifts outside its frame. Solve for the position:
```
image.x = frameLeft + textureWidth / 2 - cropX
```
Crop on an **Image** does work on WebGL (unlike crop on a Text object).

### `RenderTexture.draw()` needs a render pass
`RenderTexture.draw()` only **buffers** commands; they flush on the texture's own render pass. A RenderTexture created with `setVisible(false)` (which it usually must be — it is the source, not the display) never renders, so nothing is ever flushed and the texture stays **blank**.
- For static baked art prefer the **2D canvas API**: `this.textures.createCanvas(key, w, h)` -> draw with `ctx` -> `canvasTexture.refresh()`. Synchronous, renderer-independent, and needs no render pass.

### Tweens overwrite `displayHeight` / `displaySize`
`setDisplaySize` / `displayHeight` work by writing `scaleX`/`scaleY` internally. Any tween that writes `scale`, `scaleX` or `scaleY` replaces that value — the sprite jumps to its **native** size on the tween's first frame, which looks exactly like "the size setting is ignored".
- Compute the scale explicitly from the source frame and store it:
```js
const h = this.textures.get(key).source[0].height;
this.baseScale = TARGET_HEIGHT / h;
sprite.setScale(this.baseScale);
// and in every tween:
scaleX: this.baseScale * factor,
```
- Never write a bare `scale: 1.05` on a sprite sized this way.

### Containers do not take input reliably
`container.setInteractive({ useHandCursor: true })` on a `Container` makes Phaser derive a hit shape from a texture the container does not have; the resulting hit area does not match what is drawn. Passing a manual `hitArea` to the container is better but still unreliable, and nested containers misalign the transform.
- Put the interactive object on a real **shape** sized to the art, and add it as a child:
```js
const hit = this.add.rectangle(0, 0, w, h, 0x000000, 0)
  .setInteractive({ useHandCursor: true });
container.add(hit);
hit.on('pointerup', ...);   // bind on the hit rect, NOT the container
```
- Same pattern as `createPillButton` in [`src/phaser/common/uiHelpers.js`](src/phaser/common/uiHelpers.js).

### Alpha and `NaN`
`setAlpha(NaN)` makes an object **invisible**, silently. A per-frame fade written as `value / someTuningKey` blanks the object the moment that key is missing or undefined — and if the key is read from `tuning.js`, a rename or a rewrite of that file breaks it with no error.
- Written as a guard:
```js
if (margin <= -THRESHOLD) { hide; return; }   // comparison, not division
const fade = clamp((margin + THRESHOLD) / THRESHOLD, 0, 1);
obj.setAlpha(fade * DIM);                     // absolute, every frame
```
- Never `obj.alpha * DIM` — that compounds and fades to nothing in a second.
- After editing `tuning.js`, grep the scene for every key it reads. A dropped key is an invisible object, not a crash.

### Depth ordering
Input resolves against the **highest-depth** interactive object under the pointer, and objects at equal depth resolve by creation order. A transparent interactive rectangle at a higher depth **blocks everything beneath it**.
- If a tap does nothing, check depth first. Give one intended target the top depth rather than layering competing interactables.
- Draw overlays (frames, highlights) above the thing they decorate, and keep decorative art at negative depth.

### Text backgrounds are square
Phaser's `Text` background is always a flat square-cornered rect. Rounded pills, capsules and chips need a `Graphics` `fillRoundedRect` behind the text. See `createPillButton`.

### Sounds
- Cloudinary **video** uploads are not recognised as audio from the URL alone; pin the type: `url: [{ type: 'mp3', url }]`.
- Load the shared number words from `NUMBERS_VOICE_MANIFEST` in [`src/phaser/common/numbersVoice.js`](src/phaser/common/numbersVoice.js) rather than re-listing them.

## Clipping a scrolling strip (the pattern that works)
The recurring hard problem: a fixed window showing a subset of a long row. Masks do not work and per-object show/hide pops at the edges.

Bake the row into a **canvas texture** once, display it as one Image, and scroll by moving the crop **and** compensating the position:
```js
// bake (in create, before first frame)
const tex = this.textures.createCanvas(key, rowW, rowH);
const ctx = tex.getContext();
// ...draw every item at its resting offset...
tex.refresh();

// display
this.windowImage = this.add.image(cx, cy, key);
this.windowImage.setCrop(0, 0, windowW, rowH);

// scroll (every frame)
this.windowImage.setCrop(scrollX, 0, windowW, rowH);
this.windowImage.x = windowLeft + rowW / 2 - scrollX;
```
This gives true `overflow: hidden` behaviour: items slide under the frame edges with no popping and no per-item work.

**Anything that must be inside the window has to be baked too.** A live overlay drawn on top of the row (a marker, a pin, a badge) sits outside the crop and can never be clipped — it will hang outside the frame. Bake it into the texture instead. Redraw the texture when baked content changes (per round already costs you one `clearRect` + repaint).

## Interaction: tap, not drag
For K1, prefer **large tap targets over gestures**. Drag brings inertia, snapping, overshoot, gesture state and half a dozen failure modes that a child cannot diagnose.
- If the spec does not require dragging, do not build it.
- Make the meaningful target much larger than the art: an entire edge rail, a third of a row, the full band height.
- Say so in a code comment explaining the target size, so nobody "tidies" it smaller later.

## Idle animation on a character sprite
For "the whole thing should feel alive", layer several distortions on **one** sprite and never split the art:
| motion | why |
|---|---|
| rotation about a raised pivot (`setOrigin(0.5, 0.3)`) | the same rotation moves the lower body roughly twice as far as the head, so the limbs lead without any seam |
| vertical bob | separate tween, so it is not locked to the rotation |
| opposing `scaleX` / `scaleY` | reads as squash/stretch, i.e. a soft body |
| slow sideways drift | stops the loop from repeating visibly |

Give each tween a **different period**; equal periods read as one rigid object ticking.
- Cutting a flat PNG into frames and animating the halves separately ALWAYS opens a visible seam. Do not do it.
- Every tween that touches scale must multiply the stored base scale (see landmines).

## Layout discipline
- Compose in **reading order**, each block's y derived from the previous block's extent, and comment the arithmetic. Write the numbers down in the tuning file rather than nudging them in the scene.
- Check for collisions arithmetically before you run: halo/glow radius vs the nearest text above, arrow radius vs the canvas edge, shadow drop vs the next block down.
- Leave room for the loading scene to hand over with the same background colours, so there is no seam.
- Page chrome (Home button, gate labels, container) belongs in `GamePage.jsx`, not on the canvas. If the canvas duplicates it, one of the two is wrong — ask which.

## Verify
`npm run lint` (0 errors) and `npm run build`, per `ezw-verify-and-playtest`. Note that Vitest cannot collect in this environment; write the `levels.test.js` anyway and say it was not executed.

## Reporting
State what was ported, what was deliberately changed and **why**, and list the things you could not check without a device (layout feel, input accuracy, animation timbre, audio order). Do not claim a playtest you did not do.

// trophyPoints.js
// THE trophy weighting for the weekly leaderboard.
//
// Trophies are a LEADERBOARD currency only. They never touch the stats the
// teacher reads: one play is still one play in /api/summary, /api/plays and the
// student detail page. This module exists so a card can tell a child what a play
// is worth, and so the number shown on the card and the number the server banks
// come from one rule.
//
// THE HIERARCHY (per completed play):
//   featured (the "Spotlight" spotlight games)  → 4
//   main list                                   → 3
//   previous / secondary list                   → 2
// And completing the weekly mission (4 different games) adds a one-off +5.
//
// Why a weight at all: the main list is the week's curriculum and the previous
// list is revision, so a play there is worth less. Featured games are the ones
// the teacher is pushing this week. Without the weights the board ranked a child
// who replayed one revision game ten times above a child who worked through the
// week's new games.
//
// ---------------------------------------------------------------------------
// THIS FILE IS MIRRORED ON THE SERVER
// ---------------------------------------------------------------------------
// The leaderboard is aggregated in MongoDB (see TROPHY_POINTS in
// D:\K1 games project\server\server.js), because shipping every play row of a
// class to the browser to add up would be both slow and trivially forgeable.
// The server cannot import from this repo, so the four numbers are duplicated
// there with a comment pointing back here.
//
// When you change a number, change BOTH. The card badge and the leaderboard
// disagreeing is worse than no badge at all — a child sees "+4" on the card and
// then a board that moved by 3.

export const TROPHY_POINTS = {
  featured: 4,
  main: 3,
  secondary: 2,
  // One-off award for finishing the week's mission. Mirrors
  // WEEKLY_MISSION_TARGET below and on the server.
  missionBonus: 5,
};

// "Play 4 different games this week" — the mission definition. The server has
// the same constant; keep them equal or the card promises a bonus the board
// never pays.
export const WEEKLY_MISSION_TARGET = 4;

// What ONE play of this game is worth.
//
// `game` is a merged GameAccess row (see mergeRows in gameAccess.js), so it
// carries `shiny` (featured) and `list` ('main' | 'secondary') already.
//
// Order matters: FEATURED BEATS THE LIST. A featured game that happens to sit
// on the previous-games shelf still pays 4 — "featured" is the teacher's
// deliberate spotlight, and downgrading it because of an unrelated shelf
// placement would make the badge lie.
export function gameTrophyPoints(game) {
  if (!game) return TROPHY_POINTS.main;
  if (game.shiny) return TROPHY_POINTS.featured;
  if (game.list === 'secondary') return TROPHY_POINTS.secondary;
  return TROPHY_POINTS.main;
}

// The bonus a player earns on top of their per-play trophies. Zero until the
// mission is complete, so the UI can show "+0" never — it just hides.
export function weeklyMissionBonus(missionCompleted) {
  return missionCompleted ? TROPHY_POINTS.missionBonus : 0;
}

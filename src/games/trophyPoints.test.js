import { describe, expect, it } from 'vitest';
import {
  TROPHY_POINTS,
  WEEKLY_MISSION_TARGET,
  gameTrophyPoints,
  weeklyMissionBonus,
} from '@/games/trophyPoints';

describe('gameTrophyPoints', () => {
  it('pays 4 for a featured game', () => {
    expect(gameTrophyPoints({ shiny: true, list: 'main' })).toBe(4);
  });

  it('pays 4 for a featured game even when it sits on the previous list', () => {
    // Featured is the teacher's spotlight and outranks the shelf it sits on.
    expect(gameTrophyPoints({ shiny: true, list: 'secondary' })).toBe(4);
  });

  it('pays 3 for a plain main-list game', () => {
    expect(gameTrophyPoints({ shiny: false, list: 'main' })).toBe(3);
  });

  it('pays 2 for a previous/ssecondary-list game', () => {
    expect(gameTrophyPoints({ shiny: false, list: 'secondary' })).toBe(2);
  });

  it('treats a missing list as main', () => {
    expect(gameTrophyPoints({ shiny: false })).toBe(3);
  });

  it('falls back to main weight with no game at all', () => {
    expect(gameTrophyPoints(null)).toBe(TROPHY_POINTS.main);
    expect(gameTrophyPoints(undefined)).toBe(TROPHY_POINTS.main);
  });

  it('never returns a value outside the hierarchy', () => {
    const cases = [
      { shiny: true, list: 'secondary' },
      { shiny: false, list: 'main' },
      { shiny: false, list: 'secondary' },
    ];
    for (const game of cases) {
      expect([2, 3, 4]).toContain(gameTrophyPoints(game));
    }
  });
});

describe('weeklyMissionBonus', () => {
  it('awards +5 only when the mission is complete', () => {
    expect(weeklyMissionBonus(true)).toBe(5);
    expect(weeklyMissionBonus(false)).toBe(0);
    expect(weeklyMissionBonus(undefined)).toBe(0);
  });

  it('mirrors the mission target used by the server', () => {
    expect(WEEKLY_MISSION_TARGET).toBe(4);
  });
});

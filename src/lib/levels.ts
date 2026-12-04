export interface LevelProgress {
  level: number;
  rankTitle: string;
  xp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
}

const RANK_TITLES = [
  'Apprentice Drafter',
  'Sketch Rookie',
  'Beam Builder',
  'Circuit Tinkerer',
  'Blueprint Ace',
  'Tower Architect',
  'Master Engineer',
  'Grand Blueprint',
];

export function getLevelProgress(xpRaw = 0): LevelProgress {
  const xp = Math.max(0, Number(xpRaw) || 0);
  let level = 1;
  let floorXp = 0;

  while (true) {
    const need = level * 100 + (level - 1) * 50;
    if (xp >= floorXp + need) {
      floorXp += need;
      level += 1;
    } else {
      const currentLevelXp = xp - floorXp;
      const progressPct = Math.min(100, Math.round((currentLevelXp / need) * 100));
      const rankTitle = RANK_TITLES[Math.min(RANK_TITLES.length - 1, Math.floor((level - 1) / 2))];
      return {
        level,
        rankTitle,
        xp,
        currentLevelXp,
        nextLevelXp: need,
        progressPct,
      };
    }
  }
}

export const profilePointRanks = [
  {
    name: 'Newbie',
    minPoints: 0,
    maxPoints: 99,
    badgeBackground: '#1A1A1A',
    badgeColor: '#E5E5E5',
  },
  {
    name: 'Rising Hype',
    minPoints: 100,
    maxPoints: 249,
    badgeBackground: '#001629',
    badgeColor: '#2196F3',
  },
  {
    name: 'Crowd Favourite',
    minPoints: 250,
    maxPoints: 499,
    badgeBackground: '#1B0D27',
    badgeColor: '#C084FC',
  },
  {
    name: 'Certified Promoter',
    minPoints: 500,
    maxPoints: 999,
    badgeBackground: '#001E0D',
    badgeColor: '#00C853',
  },
  {
    name: 'Legend',
    minPoints: 1000,
    maxPoints: null,
    badgeBackground: '#2C130A',
    badgeColor: '#FF6D24',
  },
] as const

export function getProfilePointRank(pointsSpent: number) {
  const totalPointsSpent = Number.isFinite(pointsSpent) ? Math.max(0, Math.floor(pointsSpent)) : 0
  const rank =
    profilePointRanks.find(
      (candidate) => candidate.maxPoints === null || totalPointsSpent <= candidate.maxPoints
    ) ?? profilePointRanks[profilePointRanks.length - 1]
  const progress =
    rank.maxPoints === null
      ? 1
      : (totalPointsSpent - rank.minPoints) / (rank.maxPoints - rank.minPoints)

  return {
    ...rank,
    totalPointsSpent,
    progress: Math.max(0, Math.min(1, progress)),
    pointsToNextRank:
      rank.maxPoints === null ? null : Math.max(0, rank.maxPoints + 1 - totalPointsSpent),
    range:
      rank.maxPoints === null
        ? `${rank.minPoints.toLocaleString('en-US')}+ pts spent`
        : `${rank.minPoints.toLocaleString('en-US')}–${rank.maxPoints.toLocaleString('en-US')} pts spent`,
  }
}

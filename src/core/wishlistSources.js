'use strict';

function followersSource(followers, followersCfg) {
  const m = followersCfg.multipliers;
  return {
    id: 'followers',
    input: followers,
    low: Math.round(followers * m.low),
    base: Math.round(followers * m.base),
    high: Math.round(followers * m.high),
  };
}

function logLogInterp(r, a, b) {
  const lnW1 = Math.log(a.wishlists);
  const lnW2 = Math.log(b.wishlists);
  const lnR1 = Math.log(a.rank);
  const lnR2 = Math.log(b.rank);
  const lnR = Math.log(r);
  const lnW = lnW1 + (lnW2 - lnW1) * (lnR - lnR1) / (lnR2 - lnR1);
  return Math.exp(lnW);
}

function rankBaseWishlists(rank, rankTable) {
  const anchors = rankTable.anchors;
  const first = anchors[0];
  const last = anchors[anchors.length - 1];

  if (rank <= first.rank) return first.wishlists;

  if (rank <= last.rank) {
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (rank >= a.rank && rank <= b.rank) {
        if (rank === a.rank) return a.wishlists;
        if (rank === b.rank) return b.wishlists;
        return logLogInterp(rank, a, b);
      }
    }
    return last.wishlists;
  }

  // rank > last.rank: экстраполяция по наклону последнего отрезка
  const a = anchors[anchors.length - 2];
  return logLogInterp(rank, a, last);
}

function rankSource(rank, rankTable) {
  if (rank == null || rank < 1) return null;
  if (rank > rankTable.maxRank) return null;
  const base = rankBaseWishlists(rank, rankTable);
  return {
    id: 'rank',
    input: rank,
    low: Math.round(base * rankTable.rankSpread.low),
    base: Math.round(base),
    high: Math.round(base * rankTable.rankSpread.high),
  };
}

module.exports = { followersSource, rankSource, rankBaseWishlists };

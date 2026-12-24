// BotArena duel engine: deterministic sealed-bid delivery-order duels.
//
// Rules (the brief, exactly):
// - A duel has exactly 30 delivery orders. Each order needs 1 to 5 capacity
//   units and pays at most 8 to 28 points (its price ceiling).
// - Each bot starts each playing with 24 capacity units.
// - On every order both bots see the order size, the price ceiling and their
//   own remaining capacity. Each bot submits one hidden integer bid, or passes.
// - A bid is valid only if it is above the bot's cost (3 points per capacity
//   unit), not above the price ceiling, and the bot has enough capacity left.
// - The lowest valid bid wins the order. On equal bids the seat priority
//   decides: seat 0 (the left seat) wins ties. An order with no valid bid
//   goes to nobody.
// - The winner spends the capacity and earns its own bid minus its cost.
// - Every order sequence is played twice with the seats swapped. Each bot
//   starts each playing with 24 capacity again. The higher total score wins
//   the duel; equal totals are a draw.
//
// Determinism: the order sequence comes only from the seed, and every bot is
// a pure function of the visible state plus its own seeded random stream, so
// the same seed and the same two bots always produce the same duel log.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

/** Turn any seed (number or string) into a 32-bit integer. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: small deterministic PRNG, same stream on every machine. */
export function makeRng(seedInt) {
  let a = seedInt >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel, generated from the seed alone. */
export function generateOrders(seed) {
  const rng = makeRng(hashSeed(seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5); // 1..5 capacity units
    const ceiling = 8 + Math.floor(rng() * 21); // 8..28 points
    orders.push({ index: i, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

/** Why a bid counts or not. Returns null when the bid is valid. */
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not an integer';
  if (capacityLeft < order.size) return 'not enough capacity';
  if (bid <= order.cost) return 'not above cost';
  if (bid > order.ceiling) return 'above the ceiling';
  return null;
}

/**
 * Play one playing of an order sequence.
 * seat0Bot holds the tie priority; seat1Bot is the other seat.
 * Returns the per-order log plus final scores and capacity.
 */
export function playSequence(seat0Bot, seat1Bot, orders, seed) {
  const seats = [
    { bot: seat0Bot, capacity: START_CAPACITY, score: 0 },
    { bot: seat1Bot, capacity: START_CAPACITY, score: 0 },
  ];
  const log = [];
  for (const order of orders) {
    const bids = seats.map((seat, seatIndex) => {
      const view = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacityLeft: seat.capacity,
        opponentCapacityLeft: seats[1 - seatIndex].capacity,
        myScore: seat.score,
        opponentScore: seats[1 - seatIndex].score,
        seat: seatIndex,
        // A bot's private deterministic stream: same seed, same bot, same
        // order, same numbers, whichever seat it sits in.
        rng: makeRng(hashSeed(`${seed}|${seat.bot.id}|${order.index}`)),
      };
      const bid = seat.bot.bid(view);
      return bid === undefined ? null : bid;
    });
    const problems = bids.map((bid, i) => bidProblem(bid, order, seats[i].capacity));
    const valid = problems.map((p) => p === null);

    let winnerSeat = null;
    let reason;
    if (valid[0] && valid[1]) {
      if (bids[0] < bids[1]) { winnerSeat = 0; reason = 'lower bid wins'; }
      else if (bids[1] < bids[0]) { winnerSeat = 1; reason = 'lower bid wins'; }
      else { winnerSeat = 0; reason = 'equal bids: seat 0 priority'; }
    } else if (valid[0] || valid[1]) {
      winnerSeat = valid[0] ? 0 : 1;
      reason = 'only valid bid';
    } else {
      reason = 'no valid bid: order goes to nobody';
    }

    let earned = 0;
    if (winnerSeat !== null) {
      earned = bids[winnerSeat] - order.cost;
      seats[winnerSeat].capacity -= order.size;
      seats[winnerSeat].score += earned;
    }

    log.push({
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids,
      problems,
      winnerSeat,
      winnerBotId: winnerSeat === null ? null : seats[winnerSeat].bot.id,
      earned,
      reason,
      capacityLeft: [seats[0].capacity, seats[1].capacity],
      score: [seats[0].score, seats[1].score],
    });
  }
  return {
    seatBotIds: [seat0Bot.id, seat1Bot.id],
    orders: log,
    score: [seats[0].score, seats[1].score],
    capacityLeft: [seats[0].capacity, seats[1].capacity],
  };
}

/**
 * A full duel: the order sequence from the seed, played twice with the seats
 * swapped. botA sits in seat 0 first, botB in seat 0 for the rematch.
 */
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const first = playSequence(botA, botB, orders, seed);
  const second = playSequence(botB, botA, orders, seed);
  // Totals per bot, whichever seat it held.
  const totalA = first.score[0] + second.score[1];
  const totalB = first.score[1] + second.score[0];
  const duel = {
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    orders,
    playings: [first, second],
    totalA,
    totalB,
    winnerBotId: totalA === totalB ? null : totalA > totalB ? botA.id : botB.id,
  };
  duel.hash = duelLogHash(duel);
  return duel;
}

/** Short hash of the whole duel log, shown on the arena and replay screens. */
export function duelLogHash(duel) {
  const canonical = JSON.stringify({
    seed: duel.seed,
    botA: duel.botA,
    botB: duel.botB,
    playings: duel.playings.map((p) => ({
      seatBotIds: p.seatBotIds,
      orders: p.orders.map((o) => [o.size, o.ceiling, o.bids, o.winnerSeat, o.earned]),
      score: p.score,
    })),
    totalA: duel.totalA,
    totalB: duel.totalB,
  });
  // cyrb53, printed as 13 hex digits.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(16).padStart(13, '0');
}

/**
 * Round-robin leaderboard: every pair of bots duels on every seed (a duel
 * already plays both seat orders). League points: 3 per win, 1 per draw.
 */
export function runLeaderboard(bots, seeds) {
  const table = new Map(bots.map((bot) => [bot.id, {
    botId: bot.id, name: bot.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const duel = runDuel(bots[i], bots[j], seed);
        const a = table.get(bots[i].id);
        const b = table.get(bots[j].id);
        a.played++; b.played++;
        a.scoreFor += duel.totalA; a.scoreAgainst += duel.totalB;
        b.scoreFor += duel.totalB; b.scoreAgainst += duel.totalA;
        if (duel.winnerBotId === null) {
          a.draws++; b.draws++; a.leaguePoints += 1; b.leaguePoints += 1;
        } else if (duel.winnerBotId === bots[i].id) {
          a.wins++; b.losses++; a.leaguePoints += 3;
        } else {
          b.wins++; a.losses++; b.leaguePoints += 3;
        }
      }
    }
  }
  return [...table.values()]
    .map((row) => ({ ...row, averageScore: row.played ? row.scoreFor / row.played : 0 }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore);
}

/**
 * Version comparison: bot X and bot Y each duel the same opponents on the
 * same seeds. Returns per-opponent totals and every order (across both
 * playings of every duel) where X's outcome differed from Y's.
 */
export function compareVersions(botX, botY, opponents, seeds) {
  const rows = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let ordersWonX = 0;
  let ordersWonY = 0;
  let duelsWonX = 0;
  let duelsWonY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let againstX = 0;
    let againstY = 0;
    for (const seed of seeds) {
      const duelX = runDuel(botX, opponent, seed);
      const duelY = runDuel(botY, opponent, seed);
      scoreX += duelX.totalA; againstX += duelX.totalB;
      scoreY += duelY.totalA; againstY += duelY.totalB;
      if (duelX.winnerBotId === botX.id) duelsWonX++;
      if (duelY.winnerBotId === botY.id) duelsWonY++;
      for (const playing of duelX.playings) {
        for (const order of playing.orders) if (order.winnerBotId === botX.id) ordersWonX++;
      }
      for (const playing of duelY.playings) {
        for (const order of playing.orders) if (order.winnerBotId === botY.id) ordersWonY++;
      }
      duelX.playings.forEach((playingX, p) => {
        const playingY = duelY.playings[p];
        playingX.orders.forEach((orderX, i) => {
          const orderY = playingY.orders[i];
          // Outcome from the compared bot's side: did it win, and what did it earn?
          const wonX = orderX.winnerBotId === botX.id;
          const wonY = orderY.winnerBotId === botY.id;
          const earnedX = wonX ? orderX.earned : 0;
          const earnedY = wonY ? orderY.earned : 0;
          if (wonX !== wonY || earnedX !== earnedY) {
            changedOrders.push({
              opponentId: opponent.id, seed: String(seed), playing: p + 1,
              index: orderX.index, size: orderX.size, ceiling: orderX.ceiling,
              bidX: orderX.bids[p === 0 ? 0 : 1], bidY: orderY.bids[p === 0 ? 0 : 1],
              wonX, wonY, earnedX, earnedY,
            });
          }
        });
      });
    }
    totalX += scoreX;
    totalY += scoreY;
    rows.push({ opponentId: opponent.id, opponentName: opponent.name, scoreX, scoreY, againstX, againstY, diff: scoreY - scoreX });
  }
  return {
    botX: botX.id, botY: botY.id, rows, totalX, totalY, totalDiff: totalY - totalX,
    ordersWonX, ordersWonY, duelsWonX, duelsWonY,
    duelsPlayed: opponents.length * seeds.length, changedOrders,
  };
}

/** Export a duel as a JSON log string (developer page). */
export function exportDuelLog(duel) {
  return JSON.stringify({ kind: 'botarena-duel-log', version: 1, duel }, null, 2);
}

/** Import a duel log written by exportDuelLog; throws on anything else. */
export function importDuelLog(text) {
  const parsed = JSON.parse(text);
  if (!parsed || parsed.kind !== 'botarena-duel-log' || !parsed.duel) {
    throw new Error('Not a BotArena duel log.');
  }
  const duel = parsed.duel;
  if (duelLogHash(duel) !== duel.hash) {
    throw new Error('Duel log hash does not match its contents.');
  }
  return duel;
}

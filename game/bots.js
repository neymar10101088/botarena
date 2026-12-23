// Built-in bots for BotArena. A bot is a plain object:
//
//   {
//     id: 'unique-id',
//     name: 'Display name',
//     version: 'v1',
//     description: 'What it does, one line.',
//     bid(view) { return integerBidOrNull; }
//   }
//
// view is everything a bot may see on one order:
//   orderIndex, ordersLeft   position in the 30-order sequence
//   size, ceiling, cost      the order: capacity units, price ceiling, own cost
//   capacityLeft             own remaining capacity
//   opponentCapacityLeft     the other bot's remaining capacity
//   myScore, opponentScore   running score in this playing
//   seat                     0 or 1 (seat 0 wins equal bids)
//   rng()                    private deterministic random stream for this order
//
// Return an integer bid, or null to pass. A bid only counts when it is above
// cost, not above the ceiling, and the bot still has the capacity; the engine
// checks that, so a bot may also just return its wish and let invalid bids
// fall away. Every bot here is deterministic: no Date, no Math.random.

/** Smallest bid that can ever be valid on this order. */
function floorBid(view) {
  return view.cost + 1;
}

/** Can this bot take the order at all? */
function canTake(view) {
  return view.capacityLeft >= view.size && floorBid(view) <= view.ceiling;
}

/** Bid cost + margin, kept inside the valid window; pass when impossible. */
function bidAtMargin(view, margin) {
  if (!canTake(view)) return null;
  return Math.min(view.ceiling, Math.max(floorBid(view), view.cost + margin));
}

export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  version: 'v1',
  description: 'Bids just above cost to win volume before its capacity runs out.',
  bid(view) {
    // One point of margin, two on big orders where rivals must spend more.
    return bidAtMargin(view, view.size >= 4 ? 2 : 1);
  },
};

export const margeBot = {
  id: 'marge',
  name: 'Marge',
  version: 'v1',
  description: 'Only bids when the margin per capacity unit is fat; otherwise passes.',
  bid(view) {
    if (!canTake(view)) return null;
    const bestMarginPerUnit = (view.ceiling - view.cost) / view.size;
    if (bestMarginPerUnit < 2.2) return null;
    // Ask close to the ceiling, shaving a little on small orders.
    return Math.max(floorBid(view), view.ceiling - (view.size <= 2 ? 1 : 0));
  },
};

function taktikBid(view, aggression) {
  if (!canTake(view)) return null;
  // Capacity pressure: how much capacity is left per order still to come.
  // Plenty of capacity -> bid low and take work; scarce -> charge more.
  const capacityPerOrder = view.capacityLeft / view.ordersLeft;
  const scarcity = Math.max(0, 1.6 - capacityPerOrder); // 0 when comfortable
  const endgame = view.ordersLeft <= 5 ? 0.6 : 0; // spend it or lose it
  const marginPerUnit = Math.max(0.34, (0.9 + scarcity * 1.8 - endgame) * aggression);
  const margin = Math.max(1, Math.round(marginPerUnit * view.size));
  // Never bid for an order whose ceiling cannot pay the wanted margin,
  // unless capacity would otherwise go to waste at the end.
  if (view.cost + margin > view.ceiling && view.ordersLeft > 4) return null;
  return bidAtMargin(view, margin);
}

export const taktikV1Bot = {
  id: 'taktik-v1',
  name: 'Taktik',
  version: 'v1',
  description: 'Adapts its margin to remaining capacity and orders left.',
  bid(view) {
    return taktikBid(view, 1.0);
  },
};

export const taktikV2Bot = {
  id: 'taktik-v2',
  name: 'Taktik',
  version: 'v2',
  description: 'Taktik with a leaner margin curve: bids lower, wins more orders.',
  bid(view) {
    return taktikBid(view, 0.72);
  },
};

export const zufallFixBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: 'v1',
  description: 'Seeded pseudo-random bids; same seed, same bids, every time.',
  bid(view) {
    if (!canTake(view)) return null;
    const roll = view.rng();
    if (roll < 0.18) return null; // sometimes sits an order out
    const low = floorBid(view);
    const span = view.ceiling - low;
    return low + Math.floor(view.rng() * (span + 1));
  },
};

export const sniperBot = {
  id: 'sniper',
  name: 'Sniper',
  version: 'v1',
  description: 'Passes small orders, strikes low on big ones, guards its capacity.',
  bid(view) {
    if (!canTake(view)) return null;
    const lateGame = view.ordersLeft <= 6;
    if (view.size <= 2 && !lateGame) return null;
    if (view.capacityLeft <= 6 && view.size >= 4 && !lateGame) return null;
    return bidAtMargin(view, view.size >= 4 ? 1 : 2);
  },
};

/** Every bot shipped with the app, in display order. */
export const builtInBots = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, sniperBot];

export function botById(id) {
  return builtInBots.find((bot) => bot.id === id) || builtInBots[0];
}

export function botLabel(bot) {
  return `${bot.name} ${bot.version}`;
}

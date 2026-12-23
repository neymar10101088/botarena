# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/neymar10101088/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/neymar10101088/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Built for the [make.fun bounty](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

BotArena is a complete browser app in which autonomous bot strategies compete in
sealed-bid delivery-order duels. Developers watch a duel order by order, replay a
loss move by move from its seed, compare two versions of their own bot on
identical tasks, and export or import a full duel log as JSON.

The app is plain static files (`game/index.html`, `game/app.js`, `game/engine.js`,
`game/bots.js`, `game/styles.css`), runs in desktop Chrome with **no network
requests** and no build step, and every screen is driven live by the real duel
engine — there is no stored or hard-coded result anywhere.

## The duel

- A duel has exactly **30 delivery orders**. Each order needs 1–5 capacity units
  and pays at most 8–28 points (its price ceiling).
- Each bot starts each playing with **24 capacity units**. Cost is **3 points
  per capacity unit**.
- On every order both bots see the order size, the price ceiling and their own
  remaining capacity, and submit one hidden integer bid, or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and the
  bot has enough capacity left. The **lowest valid bid wins**; on equal bids the
  fixed seat priority decides — **seat 0 wins ties** (shown on screen). An order
  with no valid bid goes to nobody.
- The winner spends the capacity and earns its own bid minus its cost.
- The same 30 orders are played **twice with the seats swapped**, capacity reset
  to 24 for the second playing. The higher combined score wins the duel; equal
  totals are a draw.
- **Determinism:** the order sequence comes only from the seed, and every bot is
  a pure function of the visible state plus its own seeded random stream, so the
  same seed and the same two bots always produce exactly the same duel log. The
  seed and a short hash of the duel log are shown on the arena and replay screens.

## How to open the app

Serve the `game/` folder with any static HTTP server, then open it in desktop
Chrome. From the repository root:

```sh
node serve.ts            # serves game/ on http://localhost:8080
# or: python3 -m http.server -d game 8080
```

(ES modules do not load from a `file://` double-click in Chrome, so use a local
server; the app itself makes no network requests once loaded.)

State can be deep-linked with URL parameters, which is also how the screenshots
were taken:

```
?screen=arena&a=taktik-v1&b=taktik-v2&seed=20261223&step=16
?screen=replay&a=taktik-v1&b=taktik-v2&seed=20261223&step=54
?screen=leaderboard
?screen=compare&x=taktik-v1&y=taktik-v2
?screen=developer
```

`step` is the number of orders revealed, 0–60 across both playings.

## The five screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, and step
   forward/back order by order through both playings (seats swapped in playing
   2), with both bids, the winner, capacity left and running score visible, plus
   a 60-order timeline and the duel totals.
2. **Replay** — open any finished duel from its seed (and the two bots), step
   through every order, and read why each order was won or lost: lowest valid
   bid, equal bids settled by seat priority, invalid-bid reasons, passes, and
   orders nobody could take. Seed and duel-log hash are shown in large type.
3. **Leaderboard** — round-robin of all six built-in bots: every pair duels on
   the same 10 seeds, each duel already playing both seat orders, with wins,
   draws, losses, league points (3 per win, 1 per draw) and average score.
4. **Compare versions** — bot version X vs version Y (default Taktik v1 vs v2)
   against the same three opponents on the same seeds: per-opponent and total
   scores, the difference, and every order where the result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import
   of a full duel log (download, copy, or paste to verify the hash and load the
   duel into the replay screen).

## The bot interface

A bot is a plain JavaScript object with a `bid(view)` function. On every order
it receives everything it may see and returns one hidden integer bid, or `null`
to pass:

| Field | Meaning |
| --- | --- |
| `view.size` / `view.ceiling` / `view.cost` | the order: capacity units (1–5), price ceiling (8–28), own cost = size × 3 |
| `view.capacityLeft` | own remaining capacity (starts at 24 each playing) |
| `view.opponentCapacityLeft` | the other bot's remaining capacity |
| `view.myScore` / `view.opponentScore` | running score in this playing |
| `view.orderIndex` / `view.ordersLeft` | position in the 30-order sequence |
| `view.seat` | 0 or 1 — seat 0 wins equal bids |
| `view.rng()` | private deterministic random stream for this order (same seed, same numbers) |

```js
export const myBot = {
  id: 'my-bot',
  name: 'MyBot',
  version: 'v1',
  description: 'What it does, one line.',
  bid(view) {
    if (view.capacityLeft < view.size) return null; // pass
    const margin = view.ordersLeft <= 5 ? 1 : 3;
    const bid = view.cost + margin;
    return bid <= view.ceiling ? bid : null;
  },
};
```

Keep bots deterministic — no `Date`, no `Math.random`; use `view.rng()` — or
replays stop matching their seed. The engine validates every bid, so a bot may
also return its wish and let invalid bids fall away.

## How to add a bot

1. Add your bot object to `game/bots.js` (copy one of the built-ins as a start).
2. Add it to the exported `builtInBots` array in the same file.
3. Reload — it appears in every bot picker, the leaderboard, and version
   comparison. No other file changes.

Built-in bots: **Sprint** (bids low to win volume), **Marge** (bids only for fat
margin), **Taktik v1 / v2** (adapts its margin to remaining capacity and orders
left; v2 runs a leaner margin curve), **Zufall-fix** (seeded pseudo-random), and
**Sniper** (passes small orders, strikes low on big ones).

## Duel-log JSON

`exportDuelLog(duel)` in `game/engine.js` serialises a full duel (seed, both
bots, both playings, every order's bids, winner and reason, totals, and the log
hash) as `{ "kind": "botarena-duel-log", "version": 1, "duel": { … } }`.
`importDuelLog(text)` parses it back and refuses anything whose hash does not
match its contents. The developer screen wires both to download / copy / paste.

## Repository layout

- `game/` — the app: `index.html` at its root, `app.js` (the five screens),
  `engine.js` (deterministic duel engine: `runDuel`, `duelLogHash`,
  `runLeaderboard`, `compareVersions`, `exportDuelLog`, `importDuelLog`),
  `bots.js` (the six built-in bots), `styles.css`. No build step.
- `screenshots/` — real captures of the running app (live duel, replay,
  leaderboard, version comparison).
- `main.ts` — Node 22 program that copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library.
  Locally: `MAKEFUN_OUTPUT_DIR=out node main.ts`.
- `serve.ts` — tiny static server for local play (`node serve.ts`).
- `LICENSE` — MIT.

No third-party libraries are used; everything is original code.

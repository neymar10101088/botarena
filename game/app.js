// BotArena app: five screens, all driven live by the deterministic duel
// engine in engine.js and the built-in bots in bots.js. No network requests,
// no external fonts or images; state can be deep-linked with URL parameters
// (for example ?screen=replay&seed=20261223&a=taktik-v1&b=taktik-v2&step=54).
//
//   renderArenaLiveDuel()        choose bot A, bot B and a seed; play the duel
//                                order by order (play / pause / step), both
//                                playings with seats swapped, bids, winner,
//                                capacity left and running score visible
//   renderReplayFromSeed()       reopen a finished duel from its seed, step
//                                through every order, see why each was won
//                                or lost; seed and duel-log hash in large type
//   renderLeaderboardRoundRobin() every built-in bot duels every other on the
//                                same seeds (both seat orders): W/D/L, league
//                                points (3 per win, 1 per draw), average score
//   renderVersionComparison()    bot version X vs Y against the same three
//                                opponents on the same seeds, with the orders
//                                where the result changed
//   renderDeveloperBotInterface() the bot interface (visible state fields,
//                                return a bid or pass), how to add a bot, and
//                                JSON export / import of a full duel log
//   exportDuelLogJson()          download or copy the current duel log as JSON
//   importDuelLogJson()          paste a duel log, verify its hash, replay it

import {
  runDuel, runLeaderboard, compareVersions,
  exportDuelLog, importDuelLog,
  ORDERS_PER_DUEL, START_CAPACITY,
} from './engine.js';
import { builtInBots, botById, botLabel } from './bots.js';

/* ------------------------------------------------------------------ */
/* Screen 1: Arena / live duel                                        */
/* ------------------------------------------------------------------ */
function renderArenaLiveDuel() {
  const s = state.arena;
  const duel = currentDuel(s.a, s.b, s.seed);
  const view = duelView(duel, s.step);
  if (state.focus) {
    // Focus mode: the duel at poster size — rules, seed, hash, both bids
    // and why the order went the way it did, readable at a glance.
    screenEl.innerHTML = `
      <div class="focus-duel">
        ${seedHashBanner(duel, true,
          'Same seed + same bots always replay this exact duel.')}
        ${stageHtml(duel, view, false)}
        ${scoreTugHtml(duel, s.step)}
        <p class="focus-why">${explainOrder(duel, view)}</p>
        <p class="focus-exit"><button class="btn" id="focus-exit">Exit focus</button></p>
      </div>`;
    document.getElementById('focus-exit').onclick = () => { state.focus = false; render(); };
    return;
  }
  screenEl.innerHTML = `
    <div class="controls">
      ${botSelectField('Bot A (seat 0 first)', 'arena-a', s.a)}
      ${botSelectField('Bot B', 'arena-b', s.b)}
      <div class="field"><label for="arena-seed">Seed</label>
        <input id="arena-seed" value="${esc(s.seed)}" spellcheck="false"></div>
      <button class="btn" id="arena-apply">New duel</button>
      <button class="btn" id="arena-random">Random seed</button>
      <button class="btn" id="arena-focus" title="Poster-size duel view">Focus</button>
      ${transportHtml('arena', s)}
    </div>
    ${seedHashBanner(duel, false,
      'Same seed + same bots always replay this exact duel. Open it any time on the Replay screen.')}
    ${stageHtml(duel, view, false)}
    ${scoreTugHtml(duel, s.step)}
    ${timelineHtml(duel, s.step)}
    <div class="split">
      <div class="panel"><h3>Order log <span class="sub">— playing ${view.playing + 1} of 2, seats ${view.playing === 0 ? 'as chosen' : 'swapped'}; unrevealed bids stay sealed</span></h3>
        <div class="log-scroll" id="arena-log">${orderLogTable(duel, view.playing, view.orderIndex, false)}</div></div>
      <div class="panel"><h3>Duel score</h3>${totalsHtml(duel, s.step)}
        ${s.step >= 60 ? resultBanner(duel) : `<p class="muted small">Playing 2: same orders, seats swapped, capacity reset to ${START_CAPACITY}.</p>`}
      </div>
    </div>`;
  wireDuelControls('arena', s, () => {
    s.a = valueOf('arena-a'); s.b = valueOf('arena-b');
    s.seed = valueOf('arena-seed').trim() || '1'; s.step = 0;
  });
  document.getElementById('arena-focus').onclick = () => { state.focus = true; render(); };
  document.getElementById('arena-random').onclick = () => {
    s.seed = String(Math.floor(Math.random() * 90000000) + 10000000);
    s.step = 0; stopPlaying(); render();
  };
  scrollLogToCurrent('arena-log');
}

/* ------------------------------------------------------------------ */
/* Screen 2: Replay a finished duel from its seed                     */
/* ------------------------------------------------------------------ */
function renderReplayFromSeed() {
  const s = state.replay;
  const duel = s.importedDuel || currentDuel(s.a, s.b, s.seed);
  const view = duelView(duel, s.step);
  screenEl.innerHTML = `
    ${seedHashBanner(duel, true,
      s.importedDuel
        ? 'Imported duel log — hash verified against its contents. Step through every order below.'
        : 'Deterministic replay: this seed and these two bots always produce this exact log and hash.')}
    <div class="controls" style="margin-top:12px">
      ${botSelectField('Bot A', 'replay-a', duel.botA)}
      ${botSelectField('Bot B', 'replay-b', duel.botB)}
      <div class="field"><label for="replay-seed">Seed</label>
        <input id="replay-seed" value="${esc(duel.seed)}" spellcheck="false"></div>
      <button class="btn primary" id="replay-apply">Open replay</button>
      ${transportHtml('replay', s)}
    </div>
    ${stageHtml(duel, view, true)}
    ${scoreTugHtml(duel, s.step)}
    <div class="split">
      <div class="panel"><h3>Full duel log <span class="sub">— both playings, 60 orders</span></h3>
        <div class="log-scroll" id="replay-log">${fullLogTable(duel, s.step)}</div></div>
      <div class="panel"><h3>Why this order went the way it did</h3>
        <div class="why-box">${explainOrder(duel, view)}</div>
        <div class="result-banner" style="margin-top:14px">${duel.winnerBotId
          ? `🏆 Final: ${esc(labelOf(duel.winnerBotId))} wins ${duel.totalA} : ${duel.totalB}`
          : `Final: draw ${duel.totalA} : ${duel.totalB}`}</div>
        <p class="muted small" style="margin:8px 0 0">Playing 1 ${duel.playings[0].score.join(' : ')} ·
        playing 2 (swapped) ${duel.playings[1].score.join(' : ')} · totals ${esc(labelOf(duel.botA))} ${duel.totalA} — ${esc(labelOf(duel.botB))} ${duel.totalB}</p>
      </div>
    </div>`;
  wireDuelControls('replay', s, () => {
    s.a = valueOf('replay-a'); s.b = valueOf('replay-b');
    s.seed = valueOf('replay-seed').trim() || '1';
    s.importedDuel = null; s.step = 0;
  });
  scrollLogToCurrent('replay-log');
}

/* ------------------------------------------------------------------ */
/* Screen 3: Leaderboard (round-robin of the built-in bots)           */
/* ------------------------------------------------------------------ */
function renderLeaderboardRoundRobin() {
  const rows = runLeaderboard(builtInBots, LEADERBOARD_SEEDS);
  const maxPts = Math.max(...rows.map((row) => row.leaguePoints));
  const medals = ['🥇', '🥈', '🥉'];
  const body = rows.map((row, i) => {
    const bot = botById(row.botId);
    const pct = (n) => `${(n / row.played) * 100}%`;
    return `<tr class="${i === 0 ? 'champion' : ''}">
      <td><span class="rank">${medals[i] || i + 1}</span></td>
      <td class="txt bot-cell"><span class="bot-dot" style="background:${botColor(row.botId)}"></span><b>${esc(botLabel(bot))}</b>
        <span class="bot-desc">${esc(bot.description)}</span></td>
      <td>${row.played}</td>
      <td class="wdl"><b class="w">${row.wins}W</b> <span class="d">${row.draws}D</span> <span class="l">${row.losses}L</span>
        <span class="wdl-bar"><i class="w" style="width:${pct(row.wins)}"></i><i class="d" style="width:${pct(row.draws)}"></i><i class="l" style="width:${pct(row.losses)}"></i></span></td>
      <td class="pts-cell"><span class="pts">${row.leaguePoints}</span>
        <span class="pts-bar"><i style="width:${(row.leaguePoints / maxPts) * 100}%;background:${botColor(row.botId)}"></i></span></td>
      <td>${row.averageScore.toFixed(1)}</td>
      <td>${Math.round((row.wins / row.played) * 100)}%</td></tr>`;
  }).join('');
  screenEl.innerHTML = `
    <div class="screen-title">Leaderboard
      <span class="sub">round-robin of all ${builtInBots.length} built-in bots, every pair on
      ${LEADERBOARD_SEEDS.length} seeds (${LEADERBOARD_SEEDS[0]} … ${LEADERBOARD_SEEDS[LEADERBOARD_SEEDS.length - 1]}),
      both seat orders in each duel · 3 pts per win, 1 per draw</span></div>
    <div class="lb-split">
      <div class="panel"><table class="lb-table">
        <thead><tr><th>#</th><th style="text-align:left">Bot</th><th>Duels</th><th>W · D · L</th>
        <th>League pts</th><th>Avg / duel</th><th>Win %</th></tr></thead>
        <tbody>${body}</tbody></table>
        <p class="muted small">Computed live by <code>runLeaderboard(builtInBots, seeds)</code> in engine.js —
        ${rows[0].played} duels per bot, no stored results. Avg/duel is points scored, not margin:
        a selective bot can average more per duel than the league leader while losing
        more duels, because league points reward winning, not running up the score.</p></div>
      <div class="panel"><h3>Developer</h3>
        <p class="small muted">A bot is one function: it receives the visible state and returns an
        integer bid, or <code>null</code> to pass.</p>
        <pre class="code">export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  bid(view) {
    // view: size, ceiling, cost,
    // capacityLeft, ordersLeft, seat, rng()
    if (view.capacityLeft &lt; view.size) return null;
    return view.cost + 2; // bid, or null to pass
  },
};</pre>
        <p class="small muted">Full interface, how to add a bot, and JSON export / import of a duel log
        (import verifies the log hash before replaying it):</p>
        <button class="btn primary" id="lb-goto-dev">Open developer page</button>
        <button class="btn" id="lb-export">Export duel log JSON</button>
        <div class="status-line" id="lb-status"></div></div>
    </div>`;
  document.getElementById('lb-goto-dev').onclick = () => showScreen('developer');
  document.getElementById('lb-export').onclick = () => exportDuelLogJson('copy', 'lb-status');
}

/* ------------------------------------------------------------------ */
/* Screen 4: Version comparison (X vs Y, same opponents, same seeds)  */
/* ------------------------------------------------------------------ */
function renderVersionComparison() {
  const s = state.compare;
  const botX = botById(s.x);
  const botY = botById(s.y);
  const opponents = COMPARE_OPPONENTS.map(botById);
  const cmp = compareVersions(botX, botY, opponents, COMPARE_SEEDS);
  const diffHtml = (d) => d === 0 ? '±0'
    : `<span class="${d > 0 ? 'diff-pos' : 'diff-neg'}">${d > 0 ? '+' : ''}${d}</span>`;
  const maxDiff = Math.max(1, ...cmp.rows.map((row) => Math.abs(row.diff)));
  const rows = cmp.rows.map((row) => `<tr>
      <td class="txt"><span class="bot-dot" style="background:${botColor(row.opponentId)}"></span><b>${esc(row.opponentName)}</b></td>
      <td>${row.scoreX}</td><td>${row.againstX}</td>
      <td>${row.scoreY}</td><td>${row.againstY}</td>
      <td class="diff-cell">${diffHtml(row.diff)}
        <span class="diff-bar"><i class="${row.diff >= 0 ? 'pos' : 'neg'}" style="width:${(Math.abs(row.diff) / maxDiff) * 100}%"></i></span></td></tr>`).join('');
  const changed = cmp.changedOrders.slice(0, 400).map((c) => `<tr>
      <td class="txt">${esc(labelOf(c.opponentId))}</td><td>${esc(c.seed)}</td>
      <td>P${c.playing} #${c.index + 1}</td><td>${c.size}</td><td>${c.ceiling}</td>
      <td>${bidText(c.bidX)} ${c.wonX ? `<span class="win-tag">won +${c.earnedX}</span>` : '<span class="muted">lost</span>'}</td>
      <td>${bidText(c.bidY)} ${c.wonY ? `<span class="win-tag">won +${c.earnedY}</span>` : '<span class="muted">lost</span>'}</td></tr>`).join('');
  screenEl.innerHTML = `
    <div class="controls">
      ${botSelectField('Version X (before)', 'compare-x', s.x)}
      ${botSelectField('Version Y (after)', 'compare-y', s.y)}
      <div class="field"><label>Same 3 opponents</label>
        <div style="padding:8px 2px;font-weight:600">${opponents.map((o) => esc(botLabel(o))).join(' · ')}</div></div>
      <div class="field"><label>Same seeds</label>
        <div style="padding:8px 2px;font-family:var(--mono)">${COMPARE_SEEDS.join(' · ')}</div></div>
    </div>
    <div class="panel" style="margin-top:12px">
      <div class="compare-head">
        <div><div class="muted small"><span class="bot-dot" style="background:${botColor(s.x)}"></span>${esc(botLabel(botX))} total</div>
          <div class="big-total">${cmp.totalX}</div></div>
        <div class="vs">VS</div>
        <div><div class="muted small"><span class="bot-dot" style="background:${botColor(s.y)}"></span>${esc(botLabel(botY))} total</div>
          <div class="big-total">${cmp.totalY}</div></div>
        <div style="margin-left:auto;text-align:right">
          <div class="muted small">Difference (Y − X)</div>
          <div class="big-total">${diffHtml(cmp.totalDiff)}</div></div>
      </div>
      <div class="compare-chips">
        <span class="chip">${cmp.duelsPlayed} duels each · same 3 opponents · same 5 seeds</span>
        <span class="chip">duels won <b>${cmp.duelsWonX}</b> → <b>${cmp.duelsWonY}</b></span>
        <span class="chip">orders won <b>${cmp.ordersWonX}</b> → <b>${cmp.ordersWonY}</b></span>
        <span class="chip">${cmp.changedOrders.length} orders changed result</span>
      </div>
      <p class="muted small" style="margin:6px 0 0">Identical opponents, identical seeds, identical order
      sequences — only the bot version changed, so every point of difference is the version's own doing.
      ${cmp.totalDiff < 0
        ? `<b class="diff-neg">Verdict: ${esc(botLabel(botY))} scores ${Math.abs(cmp.totalDiff)} less</b> — it bids lower and wins orders cheaper, but earns so much less per order that the change does not pay.`
        : cmp.totalDiff > 0
          ? `<b class="diff-pos">Verdict: ${esc(botLabel(botY))} scores ${cmp.totalDiff} more</b> on exactly the same tasks — the change pays.`
          : '<b>Verdict: dead level</b> on exactly the same tasks.'}</p>
      <table style="margin-top:10px"><thead><tr>
        <th style="text-align:left">Opponent</th><th>${esc(botLabel(botX))} scored</th><th>conceded</th>
        <th>${esc(botLabel(botY))} scored</th><th>conceded</th><th>Diff</th></tr></thead>
        <tbody>${rows}</tbody></table>
    </div>
    <div class="panel" style="margin-top:12px">
      <h3>Orders where the result changed <span class="sub">— ${cmp.changedOrders.length} of
      ${opponents.length * COMPARE_SEEDS.length * 60} orders across both playings of every duel</span></h3>
      <div class="log-scroll" style="max-height:186px"><table>
        <thead><tr><th style="text-align:left">Opponent</th><th>Seed</th><th>Order</th><th>Size</th><th>Ceiling</th>
        <th>${esc(botLabel(botX))} bid → result</th><th>${esc(botLabel(botY))} bid → result</th></tr></thead>
        <tbody>${changed}</tbody></table></div></div>`;
  document.getElementById('compare-x').onchange = (e) => { s.x = e.target.value; render(); };
  document.getElementById('compare-y').onchange = (e) => { s.y = e.target.value; render(); };
}

/* ------------------------------------------------------------------ */
/* Screen 5: Developer — bot interface + duel-log JSON export/import  */
/* ------------------------------------------------------------------ */
function renderDeveloperBotInterface() {
  const s = state.arena;
  const duel = currentDuel(s.a, s.b, s.seed);
  screenEl.innerHTML = `
    <div class="screen-title">Developer
      <span class="sub">write a bot, add it to the arena, export and import duel logs as JSON</span></div>
    <div class="dev-grid">
      <div class="panel"><h3>The bot interface</h3>
        <p class="small muted">A bot is a plain JavaScript object with a <code>bid(view)</code> function.
        On every order it receives everything it may see and returns one hidden integer bid,
        or <code>null</code> to pass. A bid counts only when it is <b>above cost</b>
        (3 pts per capacity unit), <b>not above the ceiling</b>, and the bot still has the capacity;
        the lowest valid bid wins, seat 0 wins equal bids.</p>
        <table class="view-fields"><tbody>
          <tr><td>view.size / ceiling / cost</td><td>the order: capacity units (1–5), price ceiling (8–28), own cost = size × 3</td></tr>
          <tr><td>view.capacityLeft</td><td>own remaining capacity (starts at ${START_CAPACITY} each playing)</td></tr>
          <tr><td>view.opponentCapacityLeft</td><td>the other bot's remaining capacity</td></tr>
          <tr><td>view.myScore / opponentScore</td><td>running score in this playing</td></tr>
          <tr><td>view.orderIndex / ordersLeft</td><td>position in the ${ORDERS_PER_DUEL}-order sequence</td></tr>
          <tr><td>view.seat</td><td>0 or 1 — seat 0 wins equal bids</td></tr>
          <tr><td>view.rng()</td><td>private deterministic random stream for this order (same seed, same numbers)</td></tr>
        </tbody></table>
        <pre class="code">// bots.js — add your bot to builtInBots and it
// appears in every picker, the leaderboard included.
export const myBot = {
  id: 'my-bot',
  name: 'MyBot',
  version: 'v1',
  description: 'What it does, one line.',
  bid(view) {
    if (view.capacityLeft &lt; view.size) return null; // pass
    const margin = view.ordersLeft &lt;= 5 ? 1 : 3;
    const bid = view.cost + margin;
    return bid &lt;= view.ceiling ? bid : null;
  },
};</pre>
        <p class="small muted">Keep bots deterministic — no <code>Date</code>, no <code>Math.random</code>;
        use <code>view.rng()</code> — or replays stop matching their seed.</p></div>
      <div class="panel"><h3>Duel log JSON — export / import</h3>
        <p class="small muted">Current arena duel: <b>${esc(labelOf(duel.botA))}</b> vs
        <b>${esc(labelOf(duel.botB))}</b>, seed <code>${esc(duel.seed)}</code>,
        log hash <code>${duel.hash}</code>, final ${duel.totalA} : ${duel.totalB}.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn primary" id="dev-download">Download duel log JSON</button>
          <button class="btn" id="dev-copy">Copy to clipboard</button>
          <button class="btn" id="dev-fill">Show in box below</button>
        </div>
        <p class="small muted" style="margin-top:14px">Import: paste a duel log, and BotArena verifies
        its hash against its contents before loading it into the replay screen.</p>
        <textarea class="log-io" id="dev-import-text" spellcheck="false"
          placeholder='{"kind": "botarena-duel-log", "version": 1, "duel": { … }}'></textarea>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="btn primary" id="dev-import">Verify &amp; load into replay</button>
        </div>
        <div class="status-line" id="dev-status"></div>
        <h3 style="margin-top:16px">Determinism</h3>
        <p class="small muted">The order sequence comes only from the seed and every bot is a pure
        function of the visible state plus its seeded stream, so the same seed and the same two bots
        always produce exactly the same duel log — check the hash on the replay screen.</p></div>
    </div>
    <div class="panel" style="margin-top:14px"><h3>Try your own strategy — no code needed</h3>
      <p class="small muted">Tune the two knobs every built-in bot is built from, then run your
      strategy against a built-in opponent on the same 10 seeds the leaderboard uses.
      It bids <code>cost + margin × size</code> and passes when the best possible margin
      per unit is below your selectivity floor.</p>
      <div class="controls" style="border:none;padding:4px 0;background:none">
        <div class="field"><label for="dev-margin">Margin per unit: <span id="dev-margin-v">1.0</span> pts</label>
          <input type="range" id="dev-margin" min="0.2" max="3" step="0.1" value="1"></div>
        <div class="field"><label for="dev-floor">Pass below margin/unit: <span id="dev-floor-v">1.5</span></label>
          <input type="range" id="dev-floor" min="0" max="4" step="0.1" value="1.5"></div>
        ${botSelectField('Opponent', 'dev-opponent', 'taktik-v1')}
        <button class="btn primary" id="dev-run">Run 10 seeds</button>
      </div>
      <div class="status-line" id="dev-play-status">Not run yet.</div>
    </div>`;
  document.getElementById('dev-download').onclick = () => exportDuelLogJson('download', 'dev-status');
  document.getElementById('dev-copy').onclick = () => exportDuelLogJson('copy', 'dev-status');
  document.getElementById('dev-fill').onclick = () => {
    document.getElementById('dev-import-text').value = exportDuelLog(duel);
    setStatus('dev-status', 'Duel log JSON shown below — copy it, or verify & load it straight into replay.', true);
  };
  document.getElementById('dev-import').onclick = () => importDuelLogJson('dev-import-text', 'dev-status');
  const marginEl = document.getElementById('dev-margin');
  const floorEl = document.getElementById('dev-floor');
  marginEl.oninput = () => { document.getElementById('dev-margin-v').textContent = Number(marginEl.value).toFixed(1); };
  floorEl.oninput = () => { document.getElementById('dev-floor-v').textContent = Number(floorEl.value).toFixed(1); };
  document.getElementById('dev-run').onclick = () => {
    const marginPerUnit = Number(marginEl.value);
    const floor = Number(floorEl.value);
    const opponent = botById(valueOf('dev-opponent'));
    const mine = {
      id: 'your-bot', name: 'YourBot', version: 'draft',
      description: 'Developer-page strategy.',
      bid(view) {
        if (view.capacityLeft < view.size) return null;
        if ((view.ceiling - view.cost) / view.size < floor && view.ordersLeft > 5) return null;
        const bid = view.cost + Math.max(1, Math.round(marginPerUnit * view.size));
        return bid <= view.ceiling ? bid : null;
      },
    };
    let wins = 0; let draws = 0; let mineTotal = 0; let oppTotal = 0;
    for (const seed of LEADERBOARD_SEEDS) {
      const duel = runDuel(mine, opponent, seed);
      mineTotal += duel.totalA; oppTotal += duel.totalB;
      if (duel.winnerBotId === mine.id) wins++;
      else if (duel.winnerBotId === null) draws++;
    }
    setStatus('dev-play-status',
      `YourBot (margin ${marginPerUnit.toFixed(1)}/unit, floor ${floor.toFixed(1)}) vs ${botLabel(opponent)}: ` +
      `${wins}W ${draws}D ${LEADERBOARD_SEEDS.length - wins - draws}L, scored ${mineTotal} : ${oppTotal} ` +
      `over ${LEADERBOARD_SEEDS.length} seeds. Same seeds as the leaderboard — tweak and re-run.`, wins >= draws);
  };
}

/** Export the current arena duel log as JSON: download it or copy it. */
function exportDuelLogJson(mode, statusId) {
  const s = state.arena;
  const duel = currentDuel(s.a, s.b, s.seed);
  const text = exportDuelLog(duel);
  if (mode === 'download') {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `botarena-duel-${duel.seed}-${duel.hash}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus(statusId, `Downloaded duel log for seed ${duel.seed} (hash ${duel.hash}).`, true);
  } else if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => setStatus(statusId, `Copied duel log JSON for seed ${duel.seed} (hash ${duel.hash}).`, true),
      () => setStatus(statusId, 'Clipboard blocked by the browser — use Download instead.', false));
  } else {
    setStatus(statusId, 'Clipboard unavailable here — use Download instead.', false);
  }
}

/** Import a pasted duel log: verify its hash, then open it in replay. */
function importDuelLogJson(textareaId, statusId) {
  const text = document.getElementById(textareaId).value.trim();
  if (!text) { setStatus(statusId, 'Paste a duel log JSON first.', false); return; }
  try {
    const duel = importDuelLog(text);
    state.replay.importedDuel = duel;
    state.replay.a = duel.botA; state.replay.b = duel.botB;
    state.replay.seed = duel.seed; state.replay.step = 60;
    showScreen('replay');
  } catch (err) {
    setStatus(statusId, `Import refused: ${err.message}`, false);
  }
}

/* ------------------------------------------------------------------ */
/* Shared duel rendering                                              */
/* ------------------------------------------------------------------ */

/** Where a step count (0..60 revealed orders) sits inside the duel. */
function duelView(duel, step) {
  const playing = step === 0 ? 0 : Math.floor((step - 1) / ORDERS_PER_DUEL);
  const orderIndex = step === 0 ? -1 : (step - 1) % ORDERS_PER_DUEL;
  return { playing, orderIndex, order: orderIndex >= 0 ? duel.playings[playing].orders[orderIndex] : null };
}

function seedHashBanner(duel, big, note) {
  // Determinism, checked live: re-run the duel from its seed and compare
  // the log hash. Imported logs verify against their own contents instead.
  const rerun = runDuel(botById(duel.botA), botById(duel.botB), duel.seed);
  const verified = rerun.hash === duel.hash;
  return `<div class="seed-banner${big ? ' big' : ''}">
    <div class="pair"><span class="k">SEED</span><span class="v">${esc(duel.seed)}</span></div>
    <div class="pair"><span class="k">DUEL-LOG HASH</span><span class="v hash">${esc(duel.hash)}</span></div>
    <div class="verify-chip${verified ? ' ok' : ' bad'}">${verified
      ? '✓ re-run from seed matches hash'
      : 'hash verified against log contents'}</div>
    <div class="note">${esc(note)}</div></div>`;
}

function stageHtml(duel, view, isReplay) {
  const playing = duel.playings[view.playing];
  const shownIndex = view.orderIndex >= 0 ? view.orderIndex : 0;
  const order = playing.orders[shownIndex];
  const revealed = view.orderIndex >= 0;
  const seatCard = (seat) => {
    const botId = playing.seatBotIds[seat];
    const bot = knownBot(botId);
    const score = revealed ? order.score[seat] : 0;
    const cap = revealed ? order.capacityLeft[seat] : START_CAPACITY;
    const won = revealed && order.winnerSeat === seat;
    let chip;
    if (!revealed) chip = '<span class="bid-chip">bid sealed</span>';
    else if (order.bids[seat] === null) chip = '<span class="bid-chip bad">passed</span>';
    else if (order.problems[seat]) chip = `<span class="bid-chip bad">bid ${order.bids[seat]} <span class="why">invalid: ${esc(order.problems[seat])}</span></span>`;
    else chip = `<span class="bid-chip${won ? ' won' : ''}">bid ${order.bids[seat]}${won ? ` · +${order.earned} pts` : ''}</span>`;
    const ordersWon = revealed
      ? playing.orders.slice(0, shownIndex + 1).filter((o) => o.winnerSeat === seat).length : 0;
    const pips = Array.from({ length: START_CAPACITY }, (_, i) =>
      `<i class="${i < cap ? 'on' : ''}"></i>`).join('');
    return `<div class="bot-card${won ? ' winner' : ''}" style="--bot:${botColor(botId)}">
      <div class="seat">Seat ${seat}${seat === 0 ? ' · <span class="tie">wins equal bids</span>' : ''}${won ? ' · <span class="won-tag">★ order won</span>' : ''}</div>
      <div class="name-row"><span class="avatar">${esc((bot ? bot.name : botId).slice(0, 1))}</span>
        <span class="name">${esc(bot ? bot.name : botId)} <span class="ver">${esc(bot ? bot.version : '')}</span></span></div>
      <div class="desc">${esc(bot ? bot.description : 'Imported duel log bot.')}</div>
      <div class="nums"><div><div class="score">${score}</div><div class="score-k">score · playing ${view.playing + 1} · ${ordersWon} won</div></div>
        ${chip}</div>
      <div class="capbar"><div class="cap-pips" aria-label="capacity left ${cap} of ${START_CAPACITY}">${pips}</div>
        <div class="cap-k">capacity left <b>${cap} / ${START_CAPACITY}</b></div></div></div>`;
  };
  const verdict = !revealed
    ? 'Bids are sealed. Press play or step forward to reveal order 1.'
    : order.winnerSeat === null
      ? `No valid bid — order goes to nobody.`
      : `<b>${esc(labelOf(order.winnerBotId))}</b> wins <span class="earned">+${order.earned} pts</span><br>
         <span class="muted small">${esc(order.reason)}</span>`;
  return `<div class="stage">${seatCard(0)}
    <div class="order-card">
      <div class="playing">Playing ${view.playing + 1} of 2${view.playing === 1 ? ' · seats swapped' : ''}</div>
      <div class="order-no">Order ${shownIndex + 1} / ${ORDERS_PER_DUEL}</div>
      <div class="pips">${'▮'.repeat(order.size)}${'▯'.repeat(5 - order.size)}</div>
      <div class="facts">
        <div class="fact"><div class="n">${order.size}</div><div class="k">size (units)</div></div>
        <div class="fact"><div class="n">${order.ceiling}</div><div class="k">ceiling (pts)</div></div>
        <div class="fact"><div class="n">${order.cost}</div><div class="k">cost (3/unit)</div></div>
      </div>
      <div class="verdict">${verdict}</div>
      ${bidLadderHtml(playing, order, revealed)}
    </div>${seatCard(1)}</div>`;
}

/**
 * The bid ladder: where each sealed bid sits between cost and ceiling.
 * A bid only counts above cost and at or under the ceiling; the marker
 * furthest left (lowest valid bid) takes the order.
 */
function bidLadderHtml(playing, order, revealed) {
  const lo = Math.max(0, order.cost - 2);
  const hi = Math.max(order.ceiling + 1, lo + 4);
  const pos = (v) => Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));
  const markers = playing.seatBotIds.map((botId, seat) => {
    const bid = order.bids[seat];
    if (!revealed || bid === null || bid === undefined) return '';
    const valid = !order.problems[seat];
    // Seat 0 rides the top lane, seat 1 the bottom, so equal bids (the
    // tie-break case) stay two visible markers instead of one overlap.
    return `<span class="ladder-mark seat-${seat}${valid ? '' : ' invalid'}${order.winnerSeat === seat ? ' won' : ''}"
      style="left:${pos(bid)}%;--bot:${botColor(botId)}" title="${esc(labelOf(botId))} bid ${bid}">${seat}</span>`;
  }).join('');
  return `<div class="ladder" aria-label="Bids between cost ${order.cost} and ceiling ${order.ceiling}">
    <div class="ladder-track">
      <span class="ladder-valid" style="left:${pos(order.cost)}%;width:${pos(order.ceiling) - pos(order.cost)}%"></span>
      ${markers}</div>
    <div class="ladder-k"><span>cost ${order.cost} · bid must beat it</span><span>ceiling ${order.ceiling}</span></div>
  </div>`;
}

/** Running duel-total tug bar: who leads across both playings so far. */
function scoreTugHtml(duel, step) {
  const partial = (p) => {
    const revealed = Math.min(ORDERS_PER_DUEL, Math.max(0, step - p * ORDERS_PER_DUEL));
    if (revealed === 0) return [0, 0];
    const order = duel.playings[p].orders[revealed - 1];
    return p === 0 ? order.score : [order.score[1], order.score[0]];
  };
  const [a1, b1] = partial(0);
  const [a2, b2] = partial(1);
  const totalA = a1 + a2;
  const totalB = b1 + b2;
  const share = totalA + totalB === 0 ? 50 : (totalA / (totalA + totalB)) * 100;
  return `<div class="tug" aria-label="Duel total so far ${totalA} to ${totalB}">
    <span class="tug-name" style="color:${botColor(duel.botA)}">${esc(labelOf(duel.botA))} <b>${totalA}</b></span>
    <span class="tug-track"><i style="width:${share}%;background:${botColor(duel.botA)}"></i><i style="width:${100 - share}%;background:${botColor(duel.botB)}"></i></span>
    <span class="tug-name right"><b>${totalB}</b> <span style="color:${botColor(duel.botB)}">${esc(labelOf(duel.botB))}</span></span>
    <span class="tug-k">duel total${step < 60 ? ' so far' : ''} · both playings</span></div>`;
}

function timelineHtml(duel, step) {
  const rows = duel.playings.map((playing, p) => {
    const dots = playing.orders.map((order, i) => {
      const globalStep = p * ORDERS_PER_DUEL + i + 1;
      const revealed = globalStep <= step;
      const bg = revealed && order.winnerBotId ? `background:${botColor(order.winnerBotId)};border-color:transparent` : '';
      return `<div class="dot${globalStep === step ? ' current' : ''}" style="${bg}"
        title="Playing ${p + 1} order ${i + 1}${revealed ? `: ${order.winnerBotId ? labelOf(order.winnerBotId) + ' +' + order.earned : 'nobody'}` : ' (sealed)'}"></div>`;
    }).join('');
    return `<div class="row"><div class="row-k">Playing ${p + 1}${p === 1 ? ' swapped' : ''}</div>${dots}</div>`;
  }).join('');
  return `<div class="timeline">${rows}</div>`;
}

function orderLogTable(duel, playingIdx, currentIndex, showAll) {
  const playing = duel.playings[playingIdx];
  const [id0, id1] = playing.seatBotIds;
  const rows = playing.orders.map((order, i) => {
    const revealed = showAll || i <= currentIndex;
    const winner = !revealed ? '·'
      : order.winnerBotId ? `<span class="win-tag" style="color:${botColor(order.winnerBotId)}">${esc(labelOf(order.winnerBotId))}</span>`
      : '<span class="muted">nobody</span>';
    return `<tr class="${i === currentIndex ? 'current' : revealed ? '' : 'future'}">
      <td>#${i + 1}</td><td>${order.size}</td><td>${order.ceiling}</td><td>${order.cost}</td>
      <td>${revealed ? bidText(order.bids[0]) : '·'}</td><td>${revealed ? bidText(order.bids[1]) : '·'}</td>
      <td class="txt">${winner}</td><td>${revealed && order.winnerSeat !== null ? '+' + order.earned : '·'}</td>
      <td>${revealed ? order.capacityLeft.join(' / ') : '·'}</td>
      <td>${revealed ? order.score.join(' : ') : '·'}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Order</th><th>Size</th><th>Ceil</th><th>Cost</th>
    <th>${esc(labelOf(id0))} bid</th><th>${esc(labelOf(id1))} bid</th><th style="text-align:left">Winner</th>
    <th>Earned</th><th>Cap left</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function fullLogTable(duel, step) {
  const view = duelView(duel, step);
  const sections = duel.playings.map((playing, p) => {
    const [id0, id1] = playing.seatBotIds;
    const rows = playing.orders.map((order, i) => {
      const winner = order.winnerBotId
        ? `<span class="win-tag" style="color:${botColor(order.winnerBotId)}">${esc(labelOf(order.winnerBotId))}</span>`
        : '<span class="muted">nobody</span>';
      return `<tr class="${p === view.playing && i === view.orderIndex ? 'current' : ''}">
        <td>P${p + 1} #${i + 1}</td><td>${order.size}</td><td>${order.ceiling}</td><td>${order.cost}</td>
        <td>${bidText(order.bids[0])}</td><td>${bidText(order.bids[1])}</td>
        <td class="txt">${winner}</td><td>${order.winnerSeat !== null ? '+' + order.earned : '·'}</td>
        <td>${order.capacityLeft.join(' / ')}</td><td>${order.score.join(' : ')}</td></tr>`;
    }).join('');
    return `<tr><td colspan="10" class="txt muted" style="padding-top:9px"><b>Playing ${p + 1}</b> —
      seat 0: ${esc(labelOf(id0))}, seat 1: ${esc(labelOf(id1))}, final ${playing.score.join(' : ')}</td></tr>${rows}`;
  }).join('');
  return `<table><thead><tr><th>Order</th><th>Size</th><th>Ceil</th><th>Cost</th>
    <th>Seat 0 bid</th><th>Seat 1 bid</th><th style="text-align:left">Winner</th>
    <th>Earned</th><th>Cap left</th><th>Score</th></tr></thead><tbody>${sections}</tbody></table>`;
}

function totalsHtml(duel, step) {
  const partial = (p) => {
    const revealed = Math.min(ORDERS_PER_DUEL, Math.max(0, step - p * ORDERS_PER_DUEL));
    if (revealed === 0) return null;
    const order = duel.playings[p].orders[revealed - 1];
    // Report per bot A / bot B, whichever seat each held.
    return p === 0 ? order.score : [order.score[1], order.score[0]];
  };
  const p1 = partial(0);
  const p2 = partial(1);
  const totalA = (p1 ? p1[0] : 0) + (p2 ? p2[0] : 0);
  const totalB = (p1 ? p1[1] : 0) + (p2 ? p2[1] : 0);
  const cell = (v) => v === null ? '<span class="muted">—</span>' : v;
  return `<div class="totals">
    <div class="head"></div><div class="head" style="text-align:right">${esc(labelOf(duel.botA))}</div>
    <div class="head" style="text-align:right">${esc(labelOf(duel.botB))}</div>
    <div>Playing 1 ${step < 30 ? '(so far)' : ''}</div><div class="n">${cell(p1 && p1[0])}</div><div class="n">${cell(p1 && p1[1])}</div>
    <div>Playing 2, seats swapped ${step > 30 && step < 60 ? '(so far)' : ''}</div><div class="n">${cell(p2 && p2[0])}</div><div class="n">${cell(p2 && p2[1])}</div>
    <div class="grand">Duel total${step < 60 ? ' so far' : ''}</div>
    <div class="n grand">${totalA}</div><div class="n grand">${totalB}</div></div>`;
}

function resultBanner(duel) {
  return duel.winnerBotId
    ? `<div class="result-banner">🏆 ${esc(labelOf(duel.winnerBotId))} wins the duel ${duel.totalA} : ${duel.totalB}</div>`
    : `<div class="result-banner">Draw — ${duel.totalA} : ${duel.totalB}</div>`;
}

/** Plain-language reason the current replay order was won or lost. */
function explainOrder(duel, view) {
  if (!view.order) return 'Step forward to the first order and this panel explains every result: lowest valid bid, equal bids settled by seat priority, invalid bids and passes.';
  const order = view.order;
  const [id0, id1] = duel.playings[view.playing].seatBotIds;
  const describe = (seat, id) => {
    const bid = order.bids[seat];
    if (bid === null) return `<b>${esc(labelOf(id))}</b> passed`;
    if (order.problems[seat]) return `<b>${esc(labelOf(id))}</b> bid ${bid}, invalid (${esc(order.problems[seat])}: cost is ${order.cost}, ceiling is ${order.ceiling})`;
    return `<b>${esc(labelOf(id))}</b> bid ${bid}`;
  };
  const head = `Playing ${view.playing + 1}, order ${order.index + 1}: size ${order.size}, ceiling ${order.ceiling}, cost ${order.cost}. `
    + `${describe(0, id0)}; ${describe(1, id1)}. `;
  if (order.winnerSeat === null) {
    return head + 'No valid bid, so the order goes to nobody and no capacity is spent.';
  }
  const winner = labelOf(order.winnerBotId);
  const tail = ` <b>${esc(winner)}</b> spends ${order.size} capacity and earns bid − cost = ${order.bids[order.winnerSeat]} − ${order.cost} = <b>+${order.earned} pts</b>.`;
  if (order.reason === 'lower bid wins') {
    return head + `Both bids are valid and the lowest valid bid wins.${tail}`;
  }
  if (order.reason === 'equal bids: seat 0 priority') {
    return head + `Equal bids — the fixed seat priority decides, and seat 0 holds it.${tail}`;
  }
  return head + `Only one valid bid, so it takes the order unopposed.${tail}`;
}

/* ------------------------------------------------------------------ */
/* Controls, state, routing                                           */
/* ------------------------------------------------------------------ */
const LEADERBOARD_SEEDS = Array.from({ length: 10 }, (_, i) => `arena-${i + 1}`);
const COMPARE_OPPONENTS = ['sprint', 'marge', 'sniper'];
const COMPARE_SEEDS = ['arena-1', 'arena-2', 'arena-3', 'arena-4', 'arena-5'];
const BOT_COLORS = {
  sprint: '#38bdf8', marge: '#f472b6', 'taktik-v1': '#a78bfa',
  'taktik-v2': '#34d399', 'zufall-fix': '#fbbf24', sniper: '#f87171',
};
const screenEl = document.getElementById('screen');
const state = {
  screen: 'arena',
  focus: false,
  arena: { a: 'taktik-v1', b: 'taktik-v2', seed: '20261223', step: 0 },
  replay: { a: 'taktik-v1', b: 'taktik-v2', seed: '20261223', step: 60, importedDuel: null },
  compare: { x: 'taktik-v1', y: 'taktik-v2' },
};
let playTimer = null;
const duelCache = new Map();

function currentDuel(a, b, seed) {
  const key = `${a}|${b}|${seed}`;
  if (!duelCache.has(key)) duelCache.set(key, runDuel(botById(a), botById(b), seed));
  return duelCache.get(key);
}

function botSelectField(label, id, selectedId) {
  const options = builtInBots.map((bot) =>
    `<option value="${bot.id}"${bot.id === selectedId ? ' selected' : ''}>${esc(botLabel(bot))}</option>`).join('');
  return `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}">${options}</select></div>`;
}

function transportHtml(prefix, s) {
  const playing = playTimer !== null;
  return `<div class="transport">
    <button class="btn" id="${prefix}-back" ${s.step <= 0 ? 'disabled' : ''} title="Step back">⏮ Back</button>
    <button class="btn primary" id="${prefix}-play">${playing ? '⏸ Pause' : s.step >= 60 ? '↻ Replay duel' : '▶ Play'}</button>
    <button class="btn" id="${prefix}-fwd" ${s.step >= 60 ? 'disabled' : ''} title="Step forward">Step ⏭</button>
    <div class="step-readout">order ${s.step} / 60</div></div>`;
}

function wireDuelControls(prefix, s, apply) {
  document.getElementById(`${prefix}-apply`).onclick = () => { stopPlaying(); apply(); render(); };
  document.getElementById(`${prefix}-back`).onclick = () => { stopPlaying(); s.step = Math.max(0, s.step - 1); render(); };
  document.getElementById(`${prefix}-fwd`).onclick = () => { stopPlaying(); s.step = Math.min(60, s.step + 1); render(); };
  document.getElementById(`${prefix}-play`).onclick = () => {
    if (playTimer !== null) { stopPlaying(); render(); return; }
    if (s.step >= 60) s.step = 0;
    playTimer = setInterval(() => {
      s.step += 1;
      if (s.step >= 60) stopPlaying();
      render();
    }, 850);
    render();
  };
  const seedInput = document.getElementById(`${prefix}-seed`);
  seedInput.onkeydown = (e) => { if (e.key === 'Enter') document.getElementById(`${prefix}-apply`).click(); };
}

function stopPlaying() {
  if (playTimer !== null) { clearInterval(playTimer); playTimer = null; }
}

function showScreen(name) {
  stopPlaying();
  state.screen = name;
  render();
}

function render() {
  document.querySelectorAll('.tabs button').forEach((btn) =>
    btn.classList.toggle('active', btn.dataset.screen === state.screen));
  ({
    arena: renderArenaLiveDuel,
    replay: renderReplayFromSeed,
    leaderboard: renderLeaderboardRoundRobin,
    compare: renderVersionComparison,
    developer: renderDeveloperBotInterface,
  })[state.screen]();
  syncUrl();
}

/** Deep-link the current screen/state in the URL (handy for screenshots). */
function syncUrl() {
  const params = new URLSearchParams({ screen: state.screen });
  if (state.screen === 'arena' || state.screen === 'replay') {
    const s = state[state.screen];
    const duel = state.screen === 'replay' && s.importedDuel ? s.importedDuel : null;
    params.set('a', duel ? duel.botA : s.a);
    params.set('b', duel ? duel.botB : s.b);
    params.set('seed', duel ? duel.seed : s.seed);
    params.set('step', String(s.step));
    if (state.focus) params.set('focus', '1');
  }
  if (state.screen === 'compare') {
    params.set('x', state.compare.x);
    params.set('y', state.compare.y);
  }
  history.replaceState(null, '', `?${params.toString()}`);
}

function readUrlParams() {
  const params = new URLSearchParams(location.search);
  const screen = params.get('screen');
  if (['arena', 'replay', 'leaderboard', 'compare', 'developer'].includes(screen)) state.screen = screen;
  if (params.get('focus') === '1') state.focus = true;
  const clampStep = (v, fallback) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? Math.min(60, Math.max(0, n)) : fallback;
  };
  for (const key of ['arena', 'replay']) {
    const s = state[key];
    if (params.get('a') && knownBot(params.get('a'))) s.a = params.get('a');
    if (params.get('b') && knownBot(params.get('b'))) s.b = params.get('b');
    if (params.get('seed')) s.seed = params.get('seed');
    s.step = clampStep(params.get('step'), s.step);
  }
  if (params.get('x') && knownBot(params.get('x'))) state.compare.x = params.get('x');
  if (params.get('y') && knownBot(params.get('y'))) state.compare.y = params.get('y');
}

/* ---- small helpers ---- */
function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function knownBot(id) { return builtInBots.find((bot) => bot.id === id) || null; }
function labelOf(id) { const bot = knownBot(id); return bot ? botLabel(bot) : String(id); }
function botColor(id) { return BOT_COLORS[id] || '#93a4c7'; }
function bidText(bid) { return bid === null || bid === undefined ? 'pass' : String(bid); }
function valueOf(id) { return document.getElementById(id).value; }
function setStatus(id, message, ok) {
  const el = document.getElementById(id);
  if (el) { el.textContent = message; el.className = `status-line ${ok ? 'ok' : 'err'}`; }
}
function scrollLogToCurrent(id) {
  const box = document.getElementById(id);
  const current = box && box.querySelector('tr.current');
  if (current) box.scrollTop = Math.max(0, current.offsetTop - 104);
}

document.querySelectorAll('.tabs button').forEach((btn) =>
  btn.addEventListener('click', () => showScreen(btn.dataset.screen)));
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  const s = state[state.screen];
  if (!s || !('step' in s)) return;
  if (e.key === 'ArrowRight') { stopPlaying(); s.step = Math.min(60, s.step + 1); render(); }
  if (e.key === 'ArrowLeft') { stopPlaying(); s.step = Math.max(0, s.step - 1); render(); }
});

readUrlParams();
render();

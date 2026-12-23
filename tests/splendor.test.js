"use strict";
/* Node tests for splendor.js, the Splendor rules and scoring: npm test. */
const G = require("../splendor.js");
const { check, eq, section, done } = require("./check.js").suite();

const seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
const start = (seed = 1) => G.waiting(G.deal(G.initialState(), seeded(seed)));
/** A table with these players: { t, c, r, s } each, whatever's missing being empty. */
const table = (one = {}, two = {}, more = {}) => {
  const p = [one, two].map((x) => ({ t: [0, 0, 0, 0, 0, 0], c: [0, 0, 0, 0, 0], r: [], s: 0, ...x }));
  return { ...start(), ...more, p, b: G.bankFor(p) };
};
const card = (level, color, points, cost) => G.CARDS.findIndex((c) => c.level === level && c.color === color && c.points === points && c.cost.join("") === cost);
const take = (t, b = [0, 0, 0, 0, 0, 0]) => ({ k: "take", t, b });

section("The cards and nobles", () => {
  const by = (level) => G.CARDS.filter((c) => c.level === level);
  eq("40, 30 and 20 cards", [1, 2, 3].map((l) => by(l).length), [40, 30, 20]);
  eq("the same number of each color", [1, 2, 3].map((l) => new Set([0, 1, 2, 3, 4].map((k) => by(l).filter((c) => c.color === k).length)).size), [1, 1, 1]);
  eq("each color's points are the same", [1, 2, 3].map((l) => new Set([0, 1, 2, 3, 4].map((k) => by(l).filter((c) => c.color === k).map((c) => c.points).sort().join())).size), [1, 1, 1]);
  eq("each color costs as much in all", [1, 2, 3].map((l) => new Set([0, 1, 2, 3, 4].map((k) => G.sum(by(l).filter((c) => c.color === k).flatMap((c) => c.cost)))).size), [1, 1, 1]);
  eq("and each color is asked for as often", [1, 2, 3].map((l) => new Set([0, 1, 2, 3, 4].map((k) => G.sum(by(l).map((c) => c.cost[k])))).size), [1, 1, 1]);
  eq("no two cards are the same", new Set(G.CARDS.map((c) => JSON.stringify(c))).size, 90);
  eq("ten nobles, for 8 or 9 cards", [G.NOBLES.length, [...new Set(G.NOBLES.map(G.sum))].sort()], [10, [8, 9]]);
});

section("Setting up", () => {
  const empty = G.initialState(), s = start();
  eq("everything's to be turned over", G.gaps(empty).length, 15);
  check("MinnieMax waits meanwhile", G.isOver(empty) && !G.isOver(s));
  eq("cards go in their own rows", s.m.map((c) => G.CARDS[c].level), [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
  eq("three different nobles", new Set(s.o).size, 3);
  eq("the decks have the rest", [1, 2, 3].map((l) => G.deckSize(s, l)), [36, 26, 16]);
  eq("four of each gem, and five gold", s.b, [4, 4, 4, 4, 4, 5]);
});

section("Taking gems", () => {
  const s = start();
  eq("ten ways to take three, five to take two", G.takes(s).length, 15);
  const next = G.getNextState(s, 1, take([1, 1, 0, 1, 0]));
  eq("they move from the bank", [next.state.b, next.state.p[0].t, next.player], [[3, 3, 4, 3, 4, 5], [1, 1, 0, 1, 0, 0], 2]);
  check("two of a color need four in the bank", !G.isLegal(next.state, 2, take([2, 0, 0, 0, 0])) && G.isLegal(next.state, 2, take([0, 0, 2, 0, 0])));
  check("not two and one", !G.isLegal(s, 1, take([2, 1, 0, 0, 0])));
  check("nor fewer than there are", !G.isLegal(s, 1, take([1, 1, 0, 0, 0])));
  const few = table({ t: [4, 4, 0, 0, 0, 0] }, { t: [0, 0, 4, 2, 0, 0], c: [0, 0, 0, 0, 0] });
  few.b[4] = 0;
  eq("with one color left, take that", G.takes(few), [[0, 0, 0, 1, 0]]);
  const full = table({ t: [2, 2, 2, 2, 1, 0] });
  eq("over ten, some go back", G.tooMany(full, 1, take([1, 1, 1, 0, 0])), 2);
  check("any two you hold", G.isLegal(full, 1, take([1, 1, 1, 0, 0], [0, 0, 0, 1, 1, 0])) && !G.isLegal(full, 1, take([1, 1, 1, 0, 0])) && !G.isLegal(full, 1, take([1, 1, 1, 0, 0], [0, 0, 0, 0, 2, 0])));
});

section("Reserving", () => {
  const s = start(), c = s.m[5], next = G.getNextState(s, 1, { k: "hold", c, b: G.NONE }).state;
  eq("the card, a gold, and a gap", [next.p[0].r, next.p[0].t[5], next.m[5], next.b[5]], [[c], 1, -1, 4]);
  const top = G.getNextState(s, 1, { k: "hold", c: -3, b: G.NONE }).state;
  eq("the top of a deck is hidden", [top.p[0].r, G.deckSize(top, 3), G.gaps(top).length], [[-3], 15, 0]);
  const known = G.reveal(top, 1, G.deckOf(top, 3)[4]);
  eq("until someone says what it is", [known.p[0].r[0] >= 0, G.deckSize(known, 3)], [true, 15]);
  eq("three at most", G.holds(table({ r: [-1, -1, -2] }), 1), []);
  const none = table({ t: [0, 0, 0, 0, 0, 2] }, { t: [0, 0, 0, 0, 0, 3] });
  eq("no gold left, none taken", G.getNextState(none, 1, { k: "hold", c: none.m[0], b: G.NONE }).state.p[0].t[5], 2);
});

section("Buying", () => {
  const c = card(1, 0, 0, "03000"), s = table({ t: [0, 1, 0, 0, 0, 1], c: [0, 1, 0, 0, 0], r: [c] });
  s.m = s.m.map((x) => (x === c ? -1 : x));
  eq("cards bought save gems, and gold is any color", [G.goldFor(s.p[0], c), G.payment(s.p[0], c)], [1, [0, 1, 0, 0, 0, 1]]);
  const next = G.getNextState(s, 1, { k: "buy", c }).state;
  eq("paid for and kept", [next.p[0].t, next.p[0].c, next.p[0].r, next.b, next.x], [[0, 0, 0, 0, 0, 0], [1, 1, 0, 0, 0], [], [4, 4, 4, 4, 4, 5], [c]]);
  check("not without the gems", !G.isLegal(table(), 1, { k: "buy", c: start().m[0] }));
  check("nor the other player's reserved card", !G.isLegal(table({ t: [0, 3, 0, 0, 0, 0] }, { r: [c] }, { m: start().m.map((x) => (x === c ? -1 : x)) }), 1, { k: "buy", c }));
});

section("Nobles", () => {
  const c = card(1, 0, 0, "03000"), at = (o, two = {}) => table({ t: [0, 3, 0, 0, 0, 0], c: [3, 0, 3, 3, 4], r: [c] }, two, { o, m: start().m.map((x) => (x === c ? -1 : x)) });
  const one = G.getNextState(at([4, 1, 0]), 1, { k: "buy", c }).state;
  eq("one comes when you have the cards, for 3 points", [one.p[0].s, one.o], [3, [1, 0]]);
  const two = at([4, 8, 1], { c: [2, 0, 0, 3, 3] }), next = G.getNextState(two, 1, { k: "buy", c }).state;
  eq("only one a turn, the one the other player is closer to", [next.p[0].s, next.o], [3, [4, 1]]);
  eq("and the other the turn after", G.getNextState(next, 1, take([1, 1, 1, 0, 0])).state.p[0].s, 6);
});

section("The end", () => {
  const c = card(3, 0, 4, "00007");
  const rich = (s1, s2, turn) => table({ ...(turn === 1 ? { t: [0, 0, 0, 0, 4, 3], r: [c] } : {}), s: s1, c: [1, 0, 0, 0, 0] }, { ...(turn === 2 ? { t: [0, 0, 0, 0, 4, 3], r: [c] } : {}), s: s2, c: [1, 0, 0, 0, 0] }, { m: start().m.map((x) => (x === c ? -1 : x)), o: [] });
  const buy = { k: "buy", c };
  eq("Player 2 gets a last turn", G.getNextState(rich(12, 9, 1), 1, buy).state.w, 0);
  eq("then it's over", G.getNextState(rich(16, 9, 2), 2, buy).state.w, 1);
  eq("15 on the last turn wins", G.getNextState(rich(9, 12, 2), 2, buy).state.w, 2);
  eq("level on points, fewer cards wins", G.getNextState(rich(16, 12, 2), 2, buy).state.w, 1);
  eq("level on both is a tie", G.winnerOf([{ s: 15, c: [3] }, { s: 15, c: [3] }]), 3);
});

section("Random games", () => {
  const rng = seeded(8), bad = { valid: 0, moves: 0, cards: 0, gems: 0, key: 0, points: 0 };
  let steps = 0, wins = 0, missed = 0, ended = 0, passes = 0;
  for (let g = 0; g < 50; g++) {
    let s = start(g + 2), player = 1, nobles = [0, 0], bought = [0, 0];
    for (let k = 0; k < 200 && !s.w; k++) {
      const moves = G.getMoves(s, player);
      if (!moves.length || moves.some((m) => !G.isLegal(s, player, m))) bad.moves++;
      if (player === 2) {
        const every = G.buys(s, 2).map((c) => ({ k: "buy", c })), winning = every.filter((m) => G.getNextState(s, 2, m).state.w === 2);
        if (winning.length) { wins++; if (!moves.some((m) => G.getNextState(s, 2, m).state.w === 2)) missed++; }
      }
      const move = pick(moves.slice(0, 4), rng);
      if (move.k === "pass") passes++;
      const before = s, next = G.getNextState(s, player, move);
      if (move.k === "buy") bought[player - 1] += G.CARDS[move.c].points;
      if (next.state.o.length < before.o.length) nobles[player - 1] += 3;
      s = next.state;
      for (const who of [1, 2]) for (const c of s.p[who - 1].r) if (c < 0) s = G.reveal(s, who, pick(G.deckOf(s, -c), rng));
      s = G.waiting(G.deal(s, rng));
      if (s.p.some((p, i) => p.s !== bought[i] + nobles[i])) bad.points++;
      if (s.b.some((n, i) => n < 0 || n + s.p[0].t[i] + s.p[1].t[i] !== (i === 5 ? 5 : 4)) || s.p.some((p) => G.sum(p.t) > 10)) bad.gems++;
      if (G.sum([1, 2, 3].map((l) => G.deckSize(s, l))) + s.m.filter((c) => c >= 0).length + s.x.length + s.p[0].r.length + s.p[1].r.length !== 90) bad.cards++;
      const saved = JSON.parse(JSON.stringify(s));
      if (!G.isValid(saved)) bad.valid++;
      if (G.keyOf(saved) !== G.keyOf(s)) bad.key++;
      player = next.player;
      steps++;
    }
    if (s.w) ended++;
  }
  check(`played enough (${steps} turns, ${ended} games to the end, ${wins} chances to win, ${passes} passes)`, steps > 2000 && ended > 40 && wins > 10);
  eq("cards, gems, points, moves and saves add up", bad, { valid: 0, moves: 0, cards: 0, gems: 0, key: 0, points: 0 });
  eq("MinnieMax is always shown a win", missed, 0);
});

section("Tables set by hand, and saves", () => {
  eq("nonsense isn't valid", [null, {}, { ...start(), m: [1] }, { ...start(), o: [77] }, { ...start(), b: [4, 4, 4, 4, 4, 4] }].map(G.isValid), Array(5).fill(false));
  const twice = start();
  twice.m[1] = twice.m[0];
  check("nor the same card twice", !G.isValid(twice));
  eq("too many of a gem", G.problemWith(table({ t: [3, 0, 0, 0, 0, 0] }, { t: [2, 0, 0, 0, 0, 0] }), 1), { why: "gems", color: 0 });
  eq("too many gems", G.problemWith(table({ t: [3, 3, 3, 2, 0, 0] }), 1), { why: "many", player: 1 });
  eq("a game that's over", [G.problemWith(table({ s: 15 }), 1).why, G.problemWith(table({ s: 15 }), 2)], ["over", ""]);
  const made = start();
  made.m[3] = -1;
  eq("a missing card is asked for", G.stateFor(made).q, 1);
});

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const search = (state, player, movesAhead) =>
  new MinnieMax({
    getMoves: (a) => G.getMoves(a.state, a.player),
    getNextState: (a) => G.getNextState(a.state, a.player, a.move),
    getStateScore: (a) => G.getStateScore(a.state, a.player, a.movesRemaining),
    isGameOver: (a) => G.isOver(a.state),
    getStateKey: (a) => G.keyOf(a.state) + a.player,
    maxMovesAhead: movesAhead, efforts: { medium: Infinity },
  }).getScoredMoves(state, player);

/** The value of a position, trying everything it's shown. */
function plain(state, player, me, depth) {
  if (G.isOver(state) || depth === 0) return G.getStateScore(state, me, depth) - G.getStateScore(state, G.other(me), depth);
  const values = G.getMoves(state, player).map((m) => G.getNextState(state, player, m)).map((s) => plain(s.state, s.player, me, depth - 1));
  return player === me ? Math.max(...values) : Math.min(...values);
}

section("MinnieMax", async () => {
  const rng = seeded(4);
  let wrong = 0, tried = 0;
  for (let g = 0; g < 24; g++) {
    let s = start(g + 60), player = 1;
    for (let k = 0; k < g * 3 && !s.w; k++) {
      const next = G.getNextState(s, player, pick(G.getMoves(s, player).slice(0, 3), rng));
      s = next.state;
      for (const who of [1, 2]) for (const c of s.p[who - 1].r) if (c < 0) s = G.reveal(s, who, pick(G.deckOf(s, -c), rng));
      s = G.waiting(G.deal(s, rng));
      player = next.player;
    }
    if (s.w) continue;
    tried++;
    const mine = (await search(s, player, 3))[0].score, real = plain(s, player, player, 3);
    if (G.outcome(real) === "even" ? Math.abs(mine - real) > 1e-6 : G.outcome(mine) !== G.outcome(real)) wrong++;
  }
  eq(`scores ${tried} tables as a plain search does`, wrong, 0);
}).then(() => done());

/* Splendor rules and scoring for MinnieMax, shared by the page and the tests. For two players.
 *
 * Colors are numbers: 0 white, 1 blue, 2 green, 3 red, 4 black, and 5 for gold.
 * A state is { m, b, o, p, x, w, q, l }:
 *   m  the cards face up: twelve places, four each of level 1, 2 and 3. A card is its number in
 *      CARDS, or -1 for a place with no card.
 *   b  the gems in the bank, six numbers
 *   o  the nobles still to be won, as numbers in NOBLES (-1 for one that isn't known yet)
 *   p  the two players, each { t, c, r, s }:
 *        t  gems held, six numbers       c  cards bought, five numbers (what each color saves them)
 *        r  cards reserved, three at most. -1, -2 or -3 is a hidden card of that level.
 *        s  points
 *   x  the cards that have been bought, so they aren't turned over again
 *   w  0, or who has won: 1, 2, or 3 for a tie
 *   q  1 while the page waits for new cards to be turned over, so MinnieMax does too
 *   l  the last move, to mark it
 * The decks are every card that isn't somewhere else: nobody knows their order.
 *
 * A move is one of:
 *   { k: "take", t, b }  take gems (five numbers), and give some back (six) when that makes over ten
 *   { k: "hold", c, b }  reserve a card, or the top one of a deck (-1, -2, -3), with a gold if there is one
 *   { k: "buy", c }      buy a card, face up or reserved
 *   { k: "pass" }        when nothing else can be done
 *
 * MinnieMax doesn't know which card comes next either, so ahead of the real game a place stays empty.
 */
(function (root) {
  "use strict";

  /** As far ahead as MinnieMax looks. Cards that are bought leave gaps, so further on there's little left to see. */
  const AHEAD = 8;
  const GOLD = 5, GEMS = 4, GOLDS = 5, MOST = 10, HOLD = 3, GOAL = 15, NOBLE = 3;
  const COLOR_NAMES = ["white", "blue", "green", "red", "black", "gold"];
  const WIN = 100000;

  // Every card, as points then what it costs in white, blue, green, red and black. By level, then by the color it gives.
  const TABLE = [
    [
      "000021 001111 001211 002002 002201 003000 031001 100400",
      "000003 000202 001310 010002 010111 010121 010220 100040",
      "000030 001022 002020 011011 011012 013100 021000 100004",
      "002100 010013 011101 020020 020102 021101 030000 140000",
      "000131 000210 000300 011110 012110 020200 022010 104000",
    ],
    [
      "100322 123030 200050 200053 200142 360000",
      "102230 102303 205000 220014 253000 306000",
      "123002 130230 200500 205300 242001 300600",
      "103023 120023 200005 214200 230005 300060",
      "130302 132200 200530 201420 250000 300006",
    ],
    ["303353 400007 430036 530007", "330335 463003 470000 573000", "353033 407000 436300 507300", "335303 400700 403630 500730", "333530 400070 400363 500073"],
  ];
  const CARDS = TABLE.flatMap((level, i) => level.flatMap((list, color) => list.split(" ").map((code) => {
    const [points, ...cost] = [...code].map(Number);
    return { level: i + 1, color, points, cost };
  })));
  const NOBLES = ["44000", "04400", "00440", "00044", "40004", "33300", "03330", "00333", "30033", "33003"].map((code) => [...code].map(Number));

  const other = (player) => (player === 1 ? 2 : 1);
  const sum = (list) => { let n = 0; for (const x of list) n += x; return n; };
  const levelOfPlace = (place) => 1 + (place >> 2);
  const levelOf = (c) => (c < 0 ? -c : CARDS[c].level);

  const newPlayer = () => ({ t: [0, 0, 0, 0, 0, 0], c: [0, 0, 0, 0, 0], r: [], s: 0 });
  /** A new game, with every card and noble still to turn over. */
  const initialState = () => ({ m: new Array(12).fill(-1), b: [GEMS, GEMS, GEMS, GEMS, GEMS, GOLDS], o: [-1, -1, -1], p: [newPlayer(), newPlayer()], x: [], w: 0, q: 1, l: null });

  const isOver = (state) => state.w > 0 || state.q === 1;

  /* ---------- the decks ---------- */

  /** The cards of a level that could be turned over next. */
  function deckOf(state, level) {
    const out = [];
    for (let c = 0; c < CARDS.length; c++) {
      if (CARDS[c].level === level && !state.m.includes(c) && !state.x.includes(c) && !state.p[0].r.includes(c) && !state.p[1].r.includes(c)) out.push(c);
    }
    return out;
  }

  /** How many cards a deck has left. A hidden card that's reserved has left it, though nobody can say which it is. */
  const deckSize = (state, level) => Math.max(0, deckOf(state, level).length - sum(state.p.map(({ r }) => r.filter((c) => c === -level).length)));

  /** What's still to be turned over: { at: "m", place } or { at: "o", place }, in the order to do it. */
  function gaps(state) {
    const out = [], size = [0, deckSize(state, 1), deckSize(state, 2), deckSize(state, 3)];
    state.m.forEach((c, place) => { if (c < 0 && size[levelOfPlace(place)]-- > 0) out.push({ at: "m", place }); });
    state.o.forEach((n, place) => { if (n < 0) out.push({ at: "o", place }); });
    return out;
  }

  const noblesLeft = (state) => NOBLES.map((_, n) => n).filter((n) => !state.o.includes(n));

  /** Put a card (or a noble) in a gap. */
  function turnOver(state, { at, place }, id) {
    const list = state[at].slice();
    list[place] = id;
    return { ...state, [at]: list };
  }

  /** Turn over everything that's missing, at random. */
  function deal(state, rng = Math.random) {
    for (const gap of gaps(state)) {
      const from = gap.at === "o" ? noblesLeft(state) : deckOf(state, levelOfPlace(gap.place));
      state = turnOver(state, gap, from[Math.floor(rng() * from.length)]);
    }
    return state;
  }

  /** Say which card a hidden one is. */
  function reveal(state, player, card) {
    const p = state.p.slice(), r = p[player - 1].r.slice(), at = r.indexOf(-CARDS[card].level);
    if (at < 0) return state;
    r[at] = card;
    p[player - 1] = { ...p[player - 1], r };
    return { ...state, p };
  }

  /** The state with `q` set to say whether it's waiting for cards. */
  const waiting = (state) => { const q = !state.w && gaps(state).length ? 1 : 0; return q === state.q ? state : { ...state, q }; };

  /* ---------- moves ---------- */

  /** How many gold a player needs to buy a card, or -1 if they can't. */
  function goldFor(me, card) {
    const { cost } = CARDS[card];
    let gold = 0;
    for (let i = 0; i < 5; i++) {
      const need = cost[i] - me.c[i] - me.t[i];
      if (need > 0) gold += need;
    }
    return gold <= me.t[GOLD] ? gold : -1;
  }

  /** What a player pays for a card: their own gems first, then gold. */
  function payment(me, card) {
    const { cost } = CARDS[card], pay = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 5; i++) {
      const need = Math.max(0, cost[i] - me.c[i]);
      pay[i] = Math.min(need, me.t[i]);
      pay[GOLD] += need - pay[i];
    }
    return pay;
  }

  const NONE = [0, 0, 0, 0, 0, 0];
  const TRIPLES = [], DOUBLES = [];
  for (let a = 0; a < 5; a++) {
    DOUBLES.push([0, 1, 2, 3, 4].map((i) => (i === a ? 2 : 0)));
    for (let b = a + 1; b < 5; b++) for (let c = b + 1; c < 5; c++) TRIPLES.push([0, 1, 2, 3, 4].map((i) => (i === a || i === b || i === c ? 1 : 0)));
  }

  /** The gems a player may take: three colors (or all there are, if fewer), or two of a color with four in the bank. */
  function takes(state) {
    const { b } = state, colors = b.slice(0, 5).filter((n) => n > 0).length;
    const out = colors >= 3 ? TRIPLES.filter((t) => t.every((n, i) => n <= b[i])) : colors ? [b.slice(0, 5).map((n) => (n > 0 ? 1 : 0))] : [];
    return out.concat(DOUBLES.filter((t) => t.every((n, i) => !n || b[i] >= 4)));
  }

  /** The gems a player would have, before giving any back. */
  function gemsAfter(state, player, move) {
    const t = state.p[player - 1].t.slice();
    if (move.k === "take") move.t.forEach((n, i) => { t[i] += n; });
    if (move.k === "hold" && state.b[GOLD] > 0) t[GOLD]++;
    return t;
  }
  /** How many gems a move makes a player give back. */
  const tooMany = (state, player, move) => Math.max(0, sum(gemsAfter(state, player, move)) - MOST);

  /** What a player could reserve: the cards face up, and the top of each deck. */
  function holds(state, player) {
    if (state.p[player - 1].r.length >= HOLD) return [];
    return state.m.filter((c) => c >= 0).concat([1, 2, 3].filter((level) => deckSize(state, level) > 0).map((level) => -level));
  }

  const buys = (state, player) => state.m.concat(state.p[player - 1].r).filter((c) => c >= 0 && goldFor(state.p[player - 1], c) >= 0);

  const canDoAnything = (state, player) => takes(state).length > 0 || buys(state, player).length > 0 || holds(state, player).length > 0;

  const sameGems = (a, b) => a.every((n, i) => n === b[i]);

  function isLegal(state, player, move) {
    if (isOver(state) || !move) return false;
    if (move.k === "pass") return !canDoAnything(state, player);
    if (move.k === "buy") return buys(state, player).includes(move.c);
    if (move.k === "take" ? !takes(state).some((t) => sameGems(t, move.t)) : move.k !== "hold" || !holds(state, player).includes(move.c)) return false;
    const have = gemsAfter(state, player, move);
    return move.b.length === 6 && move.b.every((n, i) => n >= 0 && n <= have[i]) && sum(move.b) === tooMany(state, player, move);
  }

  /** The place in `o` of the noble who comes to a player, or -1. With a choice, it's the one the other player is closest to. */
  function visitor(state, me, them) {
    let best = -1, least = 99;
    for (let k = 0; k < state.o.length; k++) {
      if (state.o[k] < 0) continue;
      const cost = NOBLES[state.o[k]];
      let mine = true, theirs = 0;
      for (let i = 0; i < 5; i++) {
        if (me.c[i] < cost[i]) { mine = false; break; }
        if (them.c[i] < cost[i]) theirs += cost[i] - them.c[i];
      }
      if (mine && theirs < least) { best = k; least = theirs; }
    }
    return best;
  }

  /** Who wins: more points, then fewer cards. */
  function winnerOf([one, two]) {
    if (one.s !== two.s) return one.s > two.s ? 1 : 2;
    const more = sum(one.c) - sum(two.c);
    return more < 0 ? 1 : more > 0 ? 2 : 3;
  }

  /** The state after a legal move. A card that's taken leaves its place empty. */
  function getNextState(state, player, move) {
    const k = player - 1, was = state.p[k], them = state.p[1 - k];
    const me = { t: was.t, c: was.c, r: was.r, s: was.s };
    let { m, b, o, x } = state;
    if (move.k === "take" || move.k === "hold") {
      me.t = me.t.slice();
      b = b.slice();
      if (move.k === "take") for (let i = 0; i < 5; i++) { me.t[i] += move.t[i]; b[i] -= move.t[i]; }
      else {
        if (b[GOLD] > 0) { me.t[GOLD]++; b[GOLD]--; }
        me.r = me.r.concat(move.c);
      }
      if (move.b !== NONE) for (let i = 0; i < 6; i++) { me.t[i] -= move.b[i]; b[i] += move.b[i]; }
    } else if (move.k === "buy") {
      const { color, points, cost } = CARDS[move.c];
      me.t = me.t.slice();
      b = b.slice();
      for (let i = 0; i < 5; i++) {
        const need = cost[i] - me.c[i];
        if (need <= 0) continue;
        const own = Math.min(need, me.t[i]), gold = need - own;
        me.t[i] -= own; b[i] += own;
        me.t[GOLD] -= gold; b[GOLD] += gold;
      }
      me.c = me.c.slice();
      me.c[color]++;
      me.s += points;
      x = x.concat(move.c);
      if (me.r.includes(move.c)) me.r = me.r.filter((c) => c !== move.c);
    }
    if (move.k !== "take" && m.includes(move.c)) { m = m.slice(); m[m.indexOf(move.c)] = -1; }
    const noble = visitor(state, me, them);
    if (noble >= 0) { me.s += NOBLE; o = o.filter((_, i) => i !== noble); }
    const p = k ? [them, me] : [me, them];
    // Player 1 went first, so the game ends after Player 2's turn and both have had as many.
    const w = player === 2 && (p[0].s >= GOAL || p[1].s >= GOAL) ? winnerOf(p) : 0;
    return { state: { m, b, o, p, x, w, q: 0, l: move }, player: other(player) };
  }

  /* ---------- scoring for MinnieMax ---------- */

  // What things are worth, in points. Found by playing thousands of games.
  const WEIGHTS = { card: 2.55, gem: 0.225, gold: 0.3, near: 0.55, share: 0.47, noble: 0.64, base: 1.6, last: 7, held: -0.27, wide: 12 };

  /** What a player has, and what they're close to. */
  function worth(state, me) {
    const W = WEIGHTS, { t, c } = me, gold = t[GOLD];
    let v = me.s + gold * W.gold;
    for (let i = 0; i < 5; i++) v += c[i] * W.card + t[i] * W.gem;
    // The cards they could buy soon, the best few counting the most.
    let one = 0, two = 0, three = 0;
    const look = (id) => {
      if (id < 0) return;
      const { cost, points } = CARDS[id];
      let need = 0, most = 0;
      for (let i = 0; i < 5; i++) {
        const n = cost[i] - c[i] - t[i];
        if (n > 0) { need += n; if (n > most) most = n; }
      }
      need -= gold;
      const turns = need <= 0 ? 0 : Math.max(need / 2.6, (most - gold) / 1.4);
      const worthIt = (points + W.base) * W.near ** (turns + 1);
      if (worthIt > one) { three = two; two = one; one = worthIt; }
      else if (worthIt > two) { three = two; two = worthIt; }
      else if (worthIt > three) three = worthIt;
    };
    for (let i = 0; i < 12; i++) look(state.m[i]);
    for (let i = 0; i < me.r.length; i++) look(me.r[i]);
    v += one + W.share * (two + W.share * three) + me.r.length * W.held;
    for (let k = 0; k < state.o.length; k++) {
      if (state.o[k] < 0) continue;
      const cost = NOBLES[state.o[k]];
      let need = 0;
      for (let i = 0; i < 5; i++) if (cost[i] > c[i]) need += cost[i] - c[i];
      v += NOBLE * W.noble ** need;
    }
    return v;
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining = 0) {
    if (state.w) return state.w === player ? WIN + movesRemaining : 0;
    const me = state.p[player - 1];
    return worth(state, me) + (me.s >= GOAL ? WEIGHTS.last : 0);
  }

  /** Give back the gems that are missed the least, one at a time. */
  function giveBack(state, player, move) {
    let over = tooMany(state, player, move);
    if (!over) return NONE;
    const back = [0, 0, 0, 0, 0, 0], t = gemsAfter(state, player, move), me = { ...state.p[player - 1], t };
    for (; over > 0; over--) {
      let best = -1, most = -Infinity;
      for (let i = 0; i < 6; i++) {
        if (!t[i]) continue;
        t[i]--;
        const v = worth(state, me);
        t[i]++;
        if (v > most) { most = v; best = i; }
      }
      t[best]--;
      back[best]++;
    }
    return back;
  }

  /** The moves MinnieMax looks at: the most promising, the best first, which helps it see further. */
  function getMoves(state, player) {
    const list = [], add = (move) => {
      const next = getNextState(state, player, move).state;
      list.push({ move, rank: getStateScore(next, player) - getStateScore(next, other(player)) });
    };
    for (const c of buys(state, player)) add({ k: "buy", c });
    for (const t of takes(state)) { const move = { k: "take", t, b: NONE }; move.b = giveBack(state, player, move); add(move); }
    for (const c of holds(state, player)) { const move = { k: "hold", c, b: NONE }; move.b = giveBack(state, player, move); add(move); }
    if (!list.length) return [{ k: "pass" }];
    // Taking gems and giving the same ones back does nothing, so it's only for when there's no other move.
    const real = list.filter(({ move }) => move.k !== "take" || move.t.some((n, i) => n !== move.b[i]));
    return (real.length ? real : list).sort((a, b) => b.rank - a.rank).slice(0, WEIGHTS.wide).map(({ move }) => move);
  }

  const outcome = (score) => (score >= WIN ? "win" : score <= -WIN ? "lose" : "even");

  const playerKey = (p) => `${p.t.join("")}${p.c.join()}/${p.r.slice().sort().join()}/${p.s}`;
  const keyOf = (state) => `${state.m.join()}|${state.o.join()}|${playerKey(state.p[0])}|${playerKey(state.p[1])}|${state.w}${state.q}`;

  /* ---------- tables set up by hand, and saved games ---------- */

  const isCount = (n, most) => Number.isInteger(n) && n >= 0 && n <= most;
  const counts = (list, length, most) => Array.isArray(list) && list.length === length && list.every((n) => isCount(n, most));
  const isCard = (c) => isCount(c, CARDS.length - 1);

  /** The bank, from what the players hold. */
  const bankFor = (p) => [0, 1, 2, 3, 4, 5].map((i) => (i === GOLD ? GOLDS : GEMS) - p[0].t[i] - p[1].t[i]);

  /** Does a saved state make sense? */
  function isValid(state) {
    if (!state || !counts(state.b, 6, 5) || !Array.isArray(state.m) || state.m.length !== 12 || !Array.isArray(state.p) || state.p.length !== 2) return false;
    if (!state.m.every((c, place) => c === -1 || (isCard(c) && CARDS[c].level === levelOfPlace(place)))) return false;
    if (!Array.isArray(state.o) || state.o.length > 3 || !state.o.every((n) => n === -1 || isCount(n, NOBLES.length - 1))) return false;
    if (!state.p.every((p) => p && counts(p.t, 6, 5) && sum(p.t) <= MOST && counts(p.c, 5, 18) && isCount(p.s, 99) && Array.isArray(p.r) && p.r.length <= HOLD && p.r.every((c) => isCard(c) || [-1, -2, -3].includes(c)))) return false;
    if (!Array.isArray(state.x) || !state.x.every(isCard) || ![0, 1, 2, 3].includes(state.w) || ![0, 1].includes(state.q)) return false;
    const cards = [...state.m, ...state.x, ...state.p[0].r, ...state.p[1].r].filter((c) => c >= 0), nobles = state.o.filter((n) => n >= 0);
    return new Set(cards).size === cards.length && new Set(nobles).size === nobles.length && sameGems(bankFor(state.p), state.b);
  }

  /** What's wrong with a table set up by hand: "" when nothing is, or { why, player, color }. */
  function problemWith(state, player) {
    const color = bankFor(state.p).findIndex((n) => n < 0);
    if (color >= 0) return { why: "gems", color };
    const many = state.p.findIndex((p) => sum(p.t) > MOST);
    if (many >= 0) return { why: "many", player: many + 1 };
    if (player === 1 && state.p.some((p) => p.s >= GOAL)) return { why: "over" };
    return "";
  }

  /** The game for a table set up by hand. */
  const stateFor = (state) => waiting({ ...state, b: bankFor(state.p), w: 0, q: 0, l: null });

  const api = {
    AHEAD, GOLD, GEMS, GOLDS, MOST, HOLD, GOAL, NOBLE, COLOR_NAMES, WIN, CARDS, NOBLES, NONE, WEIGHTS, other, sum, levelOf, levelOfPlace, initialState, isOver, deckOf, deckSize, gaps,
    noblesLeft, turnOver, deal, reveal, waiting, goldFor, payment, takes, gemsAfter, tooMany, holds, buys, isLegal, visitor, winnerOf, getNextState, worth, getStateScore, giveBack,
    getMoves, outcome, keyOf, bankFor, isValid, problemWith, stateFor,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Splendor = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

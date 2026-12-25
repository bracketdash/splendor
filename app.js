const G = window.Splendor;
const STORAGE_KEY = "splendor", DEAL_KEY = "splendor-deal";
const GEMS = [0, 1, 2, 3, 4, 5];

const $ = (id) => document.getElementById(id);
const marketEl = $("market"), noblesEl = $("nobles"), bankEl = $("bank"), actionEl = $("action"), layerEl = $("layer");
const statusEl = $("status"), hintEl = $("hint"), dealEl = $("deal"), undoEl = document.getElementById("undo");
const turnEl = $("switch-turn"), editEl = $("edit");
const playerEls = { 1: $("player1"), 2: $("player2") };

let scores = null;     // every move with its score, best first, for the table shown
let doing = null;      // what's being put together: { k: "take", t }, { k: "card", c }, or { k: "give", move, b }
let picker = null;     // a card or noble being looked up: { at: "m" | "o" | "r", place, player, level }
let shade = 0;         // the color the picker shows
let choosing = "random"; // how new cards are turned over: "random", or "pick" to say which came up
try { if (localStorage.getItem(DEAL_KEY) === "pick") choosing = "pick"; } catch (e) { /* no storage here */ }
let ui = null;         // the page's elements, once they're built

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state, player: player === 2 ? 2 : 1 };
};

/** What's on the page: the game, or the table being edited. */
function shown(minnie) {
  if (!minnie.editing) return current(minnie);
  const { state, player } = minnie.editing;
  return { state: { ...state, b: G.bankFor(state.p), w: 0, q: 0 }, player };
}

/** Is the board being edited still the way it was? Then Done just goes back to the game, even one that's over. */
const asItWas = (minnie) => JSON.stringify(minnie.editing.state) === JSON.stringify(current(minnie).state);

const listOf = (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
const gemWords = (t) => listOf(GEMS.filter((i) => t[i]).map((i) => (t[i] > 1 ? `${t[i]} ${G.COLOR_NAMES[i]}` : G.COLOR_NAMES[i])));
const points = (n) => `${n} point${n === 1 ? "" : "s"}`;
const cardWords = (c) => {
  const { color, points: n, cost } = G.CARDS[c];
  return `${G.COLOR_NAMES[color]} card${n ? `, ${points(n)}` : ""}, costs ${gemWords(cost)}`;
};
const shortCard = (c) => `${G.COLOR_NAMES[G.CARDS[c].color]} card${G.CARDS[c].points ? ` for ${points(G.CARDS[c].points)}` : ""}`;

const gem = (i, text = "") => `<span class="gem g${i}">${text}</span>`;
const costOf = (cost) => cost.map((n, i) => (n ? gem(i, n) : "")).join("");
const faceOf = (c) => `<span class="top"><b>${G.CARDS[c].points || ""}</b>${gem(G.CARDS[c].color)}</span><span class="cost">${costOf(G.CARDS[c].cost)}</span>`;

/* ---------- building the page ---------- */

function make(cls, html = "") {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `ps-plain ${cls}`;
  el.innerHTML = html;
  return el;
}

function build() {
  ui = { decks: {}, cards: [], nobles: [], piles: [], players: {} };
  for (const level of [3, 2, 1]) {
    const deck = make("card deck", `<b>${"I".repeat(level)}</b><small></small>`);
    deck.dataset.c = -level;
    marketEl.append((ui.decks[level] = deck));
    for (let place = level * 4 - 4; place < level * 4; place++) {
      const el = make("card none");
      el.dataset.place = place;
      marketEl.append((ui.cards[place] = el));
    }
  }
  for (let k = 0; k < 3; k++) {
    const el = make("noble");
    el.dataset.place = k;
    noblesEl.append((ui.nobles[k] = el));
  }
  for (const i of GEMS) {
    const el = make("pile", `${gem(i)}<small hidden></small>`);
    el.dataset.i = i;
    bankEl.append((ui.piles[i] = el));
  }
  for (const who of [1, 2]) {
    const el = playerEls[who];
    el.innerHTML = `<header><h2 id="p${who}">Player ${who}</h2><span class="did"></span><span class="score"></span></header>
      <div class="has"><div class="counts"></div><div class="held"></div></div>`;
    const gems = GEMS.map((i) => make("count", gem(i))), owned = GEMS.slice(0, 5).map((i) => make(`count owned g${i}`));
    gems.forEach((x, i) => { x.dataset.gem = i; });
    owned.forEach((x, i) => { x.dataset.owned = i; });
    const held = [0, 1, 2].map((k) => { const x = make("card none"); x.dataset.held = k; return x; });
    el.querySelector(".counts").append(...gems, ...owned);
    el.querySelector(".held").append(...held);
    ui.players[who] = { el, gems, owned, held, did: el.querySelector(".did"), score: el.querySelector(".score") };
  }
}

/** On a big screen the players go beside the cards, so everything fits. On a phone they're above and below. */
const wide = matchMedia("(min-width: 960px)");
function placePlayers() {
  if (wide.matches) $("beside").append(playerEls[2], playerEls[1]);
  else {
    noblesEl.before(playerEls[2]);
    hintEl.before(playerEls[1]);
  }
}

/* ---------- drawing ---------- */

/** Fill in a card's button. */
function drawCard(el, c, cls = "") {
  const color = c >= 0 ? ` g${G.CARDS[c].color}` : "";
  el.className = `ps-plain card${color}${c >= 0 ? "" : " none"}${cls}`;
  if (el.dataset.c !== String(c)) {
    el.dataset.c = c;
    el.innerHTML = c >= 0 ? faceOf(c) : "";
  }
}

const sameGap = (a, b) => !!a && !!b && a.at === b.at && a.place === b.place && (a.player || 0) === (b.player || 0);

/** The gap being filled: the one tapped, or the first. */
function gapNow(state) {
  const gaps = G.gaps(state);
  return gaps.find((g) => sameGap(g, picker)) || gaps[0] || null;
}

function render(minnie) {
  const { state, player } = shown(minnie), editing = !!minnie.editing, over = !editing && state.w > 0, dealing = !editing && state.q === 1;
  const aiTurn = minnie.isAiTurn() && !dealing; // MinnieMax is choosing its own move
  const live = !editing && !over && !dealing && !aiTurn;
  const best = live && scores && !(doing && doing.k === "give") ? scores[0].move : null;
  const gap = dealing ? gapNow(state) : null;
  const { history } = minnie, before = history[history.length - 2];
  const last = !editing && before && state.l ? { ...state.l, player: before.player } : null;
  const me = state.p[player - 1];

  const marks = (c) => {
    const isPicked = !!doing && doing.k === "card" && doing.c === c, isBest = !!best && best.c === c;
    return { cls: `${isPicked ? " is-picked" : isBest ? " is-suggested" : ""}`, words: `${isPicked ? ", picked" : ""}${isBest ? `, best move: ${best.k === "buy" ? "buy" : "reserve"} this` : ""}` };
  };

  for (const level of [1, 2, 3]) {
    const el = ui.decks[level], left = G.deckSize(state, level), mark = marks(-level);
    el.className = `ps-plain card deck${mark.cls}`;
    el.lastElementChild.textContent = `${left} left`;
    el.disabled = !live || !G.holds(state, player).includes(-level);
    el.setAttribute("aria-label", `Level ${level} deck, ${left} left${mark.words}`);
  }
  ui.cards.forEach((el, place) => {
    const c = state.m[place], isGap = (dealing && gap && gap.at === "m" && gap.place === place) || (editing && sameGap(picker, { at: "m", place }));
    const can = live && c >= 0 && G.goldFor(me, c) >= 0, mark = c >= 0 ? marks(c) : { cls: "", words: "" };
    drawCard(el, c, `${can ? " can" : ""}${mark.cls}${isGap ? " gap" : ""}`);
    const open = dealing && c < 0 && G.deckSize(state, G.levelOfPlace(place)) > 0;
    el.disabled = !(editing || open || (live && c >= 0));
    el.setAttribute("aria-label", c >= 0 ? `Level ${G.levelOf(c)} ${cardWords(c)}${can ? ", you can buy it" : ""}${mark.words}${editing ? ", tap to change" : ""}` : `No level ${G.levelOfPlace(place)} card${isGap ? ", being picked" : editing || open ? ", tap to pick one" : ""}`);
  });
  ui.nobles.forEach((el, place) => {
    const n = state.o[place], gone = n === undefined, isGap = (dealing && gap && gap.at === "o" && gap.place === place) || (editing && sameGap(picker, { at: "o", place }));
    el.hidden = gone && !editing;
    el.className = `ps-plain noble${isGap ? " gap" : ""}`;
    el.innerHTML = gone || n < 0 ? "" : `<b>3</b>${costOf(G.NOBLES[n])}`;
    el.disabled = !(editing || (dealing && n < 0));
    el.setAttribute("aria-label", gone || n < 0 ? "No noble yet, tap to pick one" : `Noble, 3 points for ${gemWords(G.NOBLES[n])} cards${editing ? ", tap to change" : ""}`);
  });

  const taking = doing && doing.k === "take" ? doing.t : doing && doing.k === "give" && doing.move.k === "take" ? doing.move.t : null;
  ui.piles.forEach((el, i) => {
    const n = state.b[i], mine = taking ? taking[i] || 0 : 0, isBest = !!best && best.k === "take" && best.t[i] > 0, badge = el.lastElementChild;
    el.className = `ps-plain pile${n > 0 ? "" : " empty"}${mine ? " is-picked" : isBest ? " is-suggested" : ""}`;
    el.firstElementChild.textContent = n;
    badge.hidden = !(mine || (isBest && best.t[i] > 1));
    badge.textContent = mine ? `+${mine}` : "×2";
    el.disabled = i === G.GOLD || !live || n < 1;
    el.setAttribute("aria-label", `${G.COLOR_NAMES[i]}, ${n} in the bank${mine ? `, taking ${mine}` : ""}${isBest ? `, best move: take ${best.t[i]}` : ""}`);
  });

  for (const who of [1, 2]) drawPlayer(minnie, state, who, { player, live, editing, over, dealing, last, marks });
  drawAction(minnie, state, player, { live, editing, dealing, gap });

  statusEl.classList.toggle("is-over", over);
  const [one, two] = state.p;
  if (over) statusEl.textContent = state.w === 3 ? `A tie, ${one.s} to ${two.s}` : `Player ${state.w} wins, ${state.p[state.w - 1].s} to ${state.p[2 - state.w].s}`;
  else statusEl.textContent = dealing ? "New cards" : `Player ${player}'s turn`;
  hintEl.textContent = hintText(minnie, state, player, { editing, over, dealing, aiTurn });
  dealEl.querySelectorAll("button").forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.deal === choosing)));
  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = `Player ${G.other(player)}'s turn instead`;
  turnEl.disabled = aiTurn || over || dealing;
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = editing ? !asItWas(minnie) && !!G.problemWith(state, player) : aiTurn;
  editEl.classList.toggle("ps-btn--primary", editing);
}

function drawPlayer(minnie, state, who, { player, live, editing, over, dealing, last, marks }) {
  const me = state.p[who - 1], mine = who === player, p = ui.players[who], did = last && last.player === who ? last : null;
  const giving = doing && doing.k === "give" && mine ? doing : null;
  const gems = giving ? G.gemsAfter(state, who, giving.move).map((n, i) => n - giving.b[i]) : me.t;
  p.el.classList.toggle("is-turn", mine && !over && !dealing);
  p.el.classList.toggle("editing", editing);
  p.gems.forEach((el, i) => {
    const n = gems[i];
    el.className = `ps-plain count${n ? "" : " zero"}${giving && n ? " giving" : did && did.k === "take" && did.t[i] ? " last" : ""}`;
    el.firstElementChild.textContent = n;
    el.disabled = !(editing || (giving && n));
    el.setAttribute("aria-label", `Player ${who}: ${n} ${G.COLOR_NAMES[i]}${i === G.GOLD ? "" : " gems"}${editing ? ", tap to change" : giving && n ? ", tap to give one back" : ""}`);
  });
  p.owned.forEach((el, i) => {
    const n = me.c[i];
    el.className = `ps-plain count owned g${i}${n ? "" : " zero"}${did && did.k === "buy" && G.CARDS[did.c].color === i ? " last" : ""}`;
    el.textContent = n;
    el.disabled = !editing;
    el.setAttribute("aria-label", `Player ${who}: ${n} ${G.COLOR_NAMES[i]} card${n === 1 ? "" : "s"}${editing ? ", tap to change" : ""}`);
  });
  p.held.forEach((el, k) => {
    const c = me.r[k], none = c === undefined, hidden = !none && c < 0, isGap = sameGap(picker, { at: "r", place: k, player: who });
    const can = live && mine && !none && !hidden && G.goldFor(me, c) >= 0, mark = !none && !hidden && mine ? marks(c) : { cls: "", words: "" };
    const isLast = did && did.k === "hold" && k === me.r.length - 1;
    drawCard(el, none ? -9 : c, `${can ? " can" : ""}${hidden ? " hidden" : ""}${mark.cls}${!mark.cls && isLast ? " last" : ""}${isGap ? " gap" : ""}`);
    if (hidden) el.innerHTML = `<b>?</b><small>${"I".repeat(-c)}</small>`;
    el.disabled = !(editing ? k <= me.r.length : (hidden && live) || (live && mine && !none));
    el.setAttribute("aria-label", none ? `Player ${who}: no reserved card${editing ? ", tap to add one" : ""}` : hidden ? `Player ${who}: a hidden level ${-c} card, tap to say which it is` : `Player ${who}'s reserved ${cardWords(c)}${can ? ", you can buy it" : ""}${mark.words}${editing ? ", tap to change" : ""}`);
  });
  p.did.textContent = did ? didWords(did, state) : "";
  if (editing) {
    let input = p.score.querySelector("input");
    if (!input) {
      p.score.innerHTML = `<input type="number" inputmode="numeric" min="0" max="99" aria-label="Player ${who}'s points" />`;
      input = p.score.firstChild;
    }
    if (document.activeElement !== input) input.value = me.s;
  } else p.score.innerHTML = `<b>${me.s}</b> ${me.s === 1 ? "point" : "points"}`;
}

/** A few words on the last move. */
function didWords(move) {
  if (move.k === "take") return `took ${gemWords(move.t)}`;
  if (move.k === "buy") return `bought a ${G.COLOR_NAMES[G.CARDS[move.c].color]} card`;
  if (move.k === "hold") return move.c < 0 ? `reserved from deck ${"I".repeat(-move.c)}` : "reserved a card";
  return "passed";
}

/** The line under the bank: buttons for what's being done, or the cards to pick from. */
function drawAction(minnie, state, player, { live, editing, dealing, gap }) {
  let html = "";
  const target = dealing ? gap : picker;
  if (target && (editing || dealing || target.at === "r")) html = pickerHtml(state, target, { editing, dealing });
  else if (live && doing && doing.k === "take") {
    const ok = G.takes(state).some((t) => t.join() === doing.t.join());
    html = `<button type="button" class="ps-btn--primary" data-do="take"${ok ? "" : " disabled"}>Take ${gemWords(doing.t)}</button><button type="button" data-do="cancel">Cancel</button>`;
  } else if (live && doing && doing.k === "card") {
    const { c } = doing, me = state.p[player - 1], mine = me.r.includes(c), can = c >= 0 && G.goldFor(me, c) >= 0;
    if (c >= 0) html += `<button type="button" class="${can ? "ps-btn--primary" : ""}" data-do="buy"${can ? "" : " disabled"}>${can ? "Buy" : "Can't buy yet"}</button>`;
    if (can) html += `<span class="price">${gem2(G.payment(me, c)) || "free"}</span>`;
    if (!mine) html += `<button type="button" data-do="hold"${G.holds(state, player).includes(c) ? "" : " disabled"}>${c < 0 ? "Reserve the top card" : "Reserve"}</button>`;
    html += '<button type="button" data-do="cancel">Cancel</button>';
  } else if (live && doing && doing.k === "give") {
    const left = G.tooMany(state, player, doing.move) - G.sum(doing.b);
    html = `<button type="button" class="ps-btn--primary" data-do="give"${left ? " disabled" : ""}>${left ? `Give back ${left} more` : `Give back ${gemWords(doing.b)}`}</button><button type="button" data-do="cancel">Cancel</button>`;
  } else if (live && !G.takes(state).length && !G.buys(state, player).length && !G.holds(state, player).length) {
    html = '<button type="button" class="ps-btn--primary" data-do="pass">Pass</button>';
  }
  if (actionEl.dataset.html !== html) {
    // Drawn again only when it changes, keeping the keyboard where it was.
    const had = actionEl.contains(document.activeElement) && document.activeElement.dataset;
    actionEl.dataset.html = html;
    actionEl.innerHTML = html;
    if (had) {
      const same = had.shade !== undefined ? `[data-shade="${had.shade}"]` : had.level !== undefined ? `[data-level="${had.level}"]` : null;
      (actionEl.querySelector(same || "button:not(:disabled)") || document.body).focus();
    }
  }
}
const gem2 = (pay) => pay.map((n, i) => (n ? gem(i, n) : "")).join("");

function pickerHtml(state, { at, place, player, level }, { editing, dealing }) {
  if (at === "o") {
    const now = state.o[place], list = G.NOBLES.map((_, n) => n).filter((n) => !state.o.includes(n));
    return `<div class="picker"><p>Which noble is it?</p><div class="choices wide">${list.map((n) => `<button type="button" class="ps-plain noble" data-id="${n}" aria-label="Noble for ${gemWords(G.NOBLES[n])}">${costOf(G.NOBLES[n])}</button>`).join("")}</div>
      <div class="ps-row">${dealing ? '<button type="button" data-do="deal">Turn the rest over at random</button>' : `${now >= 0 ? '<button type="button" data-do="none">No noble</button>' : ""}<button type="button" data-do="close">Close</button>`}</div></div>`;
  }
  const l = level || (at === "m" ? G.levelOfPlace(place) : 1), held = at === "r" ? state.p[player - 1].r[place] : undefined;
  const list = G.deckOf(state, l).filter((c) => G.CARDS[c].color === shade);
  const what = at === "m" ? (dealing ? `Which level ${l} card was turned over?` : `Which level ${l} card is here?`) : editing ? `Which card has Player ${player} reserved?` : `Which level ${l} card is it?`;
  const levels = at === "r" && editing ? `<div class="ps-segmented" role="group" aria-label="Level">${[1, 2, 3].map((x) => `<button type="button" data-level="${x}" aria-pressed="${x === l}">${"I".repeat(x)}</button>`).join("")}</div>` : "";
  const colors = `<div class="ps-segmented" role="group" aria-label="The gem at the top right">${[0, 1, 2, 3, 4].map((i) => `<button type="button" data-shade="${i}" aria-pressed="${i === shade}" aria-label="${G.COLOR_NAMES[i]}">${gem(i)}</button>`).join("")}</div>`;
  const cards = `<div class="choices">${list.map((c) => `<button type="button" class="ps-plain card g${shade}" data-id="${c}" aria-label="${cardWords(c)}">${faceOf(c)}</button>`).join("") || `<p>Every ${G.COLOR_NAMES[shade]} card of this level is out already.</p>`}</div>`;
  const more = dealing ? '<button type="button" data-do="deal">Turn the rest over at random</button>'
    : `${at === "r" && editing ? '<button type="button" data-do="hidden">Not known</button>' : ""}${editing && (at === "m" ? state.m[place] >= 0 : held !== undefined) ? '<button type="button" data-do="none">No card</button>' : ""}<button type="button" data-do="close">Close</button>`;
  return `<div class="picker"><p>${what}</p>${levels}${colors}${cards}<div class="ps-row">${more}</div></div>`;
}

function hintText(minnie, state, player, { editing, over, dealing, aiTurn }) {
  if (editing) {
    const wrong = !asItWas(minnie) && G.problemWith(state, player);
    if (wrong.why === "gems") return `There are only ${wrong.color === G.GOLD ? 5 : 4} ${G.COLOR_NAMES[wrong.color]} in a game for two.`;
    if (wrong.why === "many") return `Player ${wrong.player} has more than ten gems.`;
    if (wrong.why === "over") return "Someone has 15 points and the round is done, so that game would be over.";
    return "Tap a card or noble to change it. Tap a player's number to add one: after the most there can be, it goes back to 0.";
  }
  if (over) return state.p[0].s === state.p[1].s && state.w !== 3 ? `Level on points, and Player ${state.w} bought fewer cards.` : "Undo, or start a new game.";
  if (dealing) return "Pick the cards from your table, one after another. Tap another empty place to fill that one first.";
  if (aiTurn) return `MinnieMax is choosing Player ${player}'s move…`;
  if (doing && doing.k === "give") return "That makes more than ten gems. Tap the ones to give back.";
  if (state.p.some((p) => p.r.some((c) => c < 0))) return "Tap a card marked ? to say what it is. MinnieMax can't plan around it until then.";
  if (!scores) return "Thinking…";
  const { move, depth } = scores[0];
  let what = "pass";
  if (move.k === "take") what = `take ${gemWords(move.t)}`;
  if (move.k === "buy") what = `buy the ringed ${shortCard(move.c)}`;
  if (move.k === "hold") what = move.c < 0 ? `reserve the top card of deck ${"I".repeat(-move.c)}` : `reserve the ringed ${shortCard(move.c)}`;
  if (move.b && G.sum(move.b)) what += `, and give back ${gemWords(move.b)}`;
  // Nobody knows which cards come next, so a win further off than this move is only likely.
  const { outcome, moves } = MinnieMax.readScore(scores[0], G.WIN);
  if (outcome === "win") return moves === 1 ? `Best move: ${what}. That wins!` : `Best move: ${what}. Player ${player} should win from here.`;
  if (outcome === "lose") return `Best try: ${what}. Player ${G.other(player)} should win from here.`;
  return `Best move, looking ${depth} move${depth === 1 ? "" : "s"} ahead: ${what}.`;
}

/* ---------- showing a move happen ---------- */

/** How many times normal speed to play: the switch in the header (speed.js, shared by all the apps). */
const rate = () => window.AnimationSpeed?.rate() ?? 1;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let seen = null;   // the last step drawn, so only a new move is animated
let moving = [];   // the animations running now

function run(el, frames, options) {
  const a = el.animate(frames, { fill: "backwards", ...options });
  a.playbackRate = rate();
  moving.push(a);
  return a;
}

/** Stop what's playing: the table is up to date already, so it's just drawn as it is. */
function stopMoving() {
  moving.forEach((a) => a.cancel());
  moving = [];
  layerEl.textContent = "";
}

const middle = (el) => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width }; };

/** Fly something from one place to another, over the page. */
function fly(html, from, to, { delay = 0, duration = 460, shrink = 1 } = {}) {
  layerEl.insertAdjacentHTML("beforeend", html);
  const el = layerEl.lastElementChild, box = layerEl.getBoundingClientRect(), zoom = box.width / layerEl.offsetWidth; // Playset makes everything bigger on a big screen
  const at = ({ x, y }) => `translate(${(x - box.left) / zoom - el.offsetWidth / 2}px, ${(y - box.top) / zoom - el.offsetHeight / 2}px)`;
  const a = run(el, [{ transform: at(from), opacity: 1 }, { transform: `${at(to)} scale(${shrink})`, opacity: 1 }], { delay, duration, easing: "ease-in-out", fill: "both" });
  a.onfinish = a.oncancel = () => el.remove();
}

/**
 * Show the last move: gems go between the bank and the player, and a card goes to the player who took
 * it. Then the new one is turned over. The page underneath is already up to date.
 */
function animate(minnie, before) {
  const now = minnie.getState().state, move = now.l;
  if (!move || move.k === "pass") return 0;
  const p = ui.players[before.player], was = before.state.p[before.player - 1], is = now.p[before.player - 1];
  let n = 0, end = 0;
  for (const i of GEMS) {
    // Taken and given back are both shown, as they both happened.
    const back = move.b ? move.b[i] : move.k === "buy" ? was.t[i] - is.t[i] : 0, got = is.t[i] - was.t[i] + back;
    for (let k = 0; k < got; k++) fly(gem(i), middle(ui.piles[i]), middle(p.gems[i]), { delay: n++ * 90, shrink: 0.78 });
    for (let k = 0; k < back; k++) fly(gem(i), middle(p.gems[i]), middle(ui.piles[i]), { delay: (move.k === "buy" ? 0 : 420) + n++ * 60 });
  }
  if (n) end = 460 + n * 90;
  if (move.c !== undefined) {
    const place = before.state.m.indexOf(move.c), held = was.r.indexOf(move.c);
    const from = move.c < 0 ? ui.decks[-move.c] : place >= 0 ? ui.cards[place] : p.held[held];
    const to = move.k === "buy" ? p.owned[G.CARDS[move.c].color] : p.held[is.r.length - 1];
    if (!from || !to) return end; // not the step before after all
    const html = move.c < 0 ? `<span class="card deck"><b>${"I".repeat(-move.c)}</b></span>` : `<span class="card g${G.CARDS[move.c].color}">${faceOf(move.c)}</span>`;
    fly(html, middle(from), middle(to), { duration: 520, shrink: move.k === "buy" ? 0.35 : 0.52 });
    end = Math.max(end, 520);
  }
  if (now.o.length < before.state.o.length) {
    // A noble comes to the player, for 3 points.
    const at = before.state.o.findIndex((x, i) => x !== now.o[i]), row = noblesEl.getBoundingClientRect();
    fly(`<span class="noble"><b>3</b>${costOf(G.NOBLES[before.state.o[at]])}</span>`, { x: row.left + row.width / 2, y: row.top + row.height / 2 }, middle(p.score), { delay: 350, duration: 600, shrink: 0.5 });
    end = Math.max(end, 950);
  }
  return end;
}

/** Turn over the cards that are new in the market. */
function turnUp(old, now, delay) {
  now.m.forEach((c, place) => {
    if (c < 0 || old.m[place] === c) return;
    run(ui.cards[place], [{ transform: "perspective(300px) rotateY(-90deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { delay, duration: 260, easing: "ease-out" });
  });
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the table has changed since
    scores = moves;
    render(minnie);
  });
}

/** Turn over new cards, or wait to be told which they were. Returns true if that changed the step. */
function settle(minnie) {
  if (minnie.editing) return false;
  const { state, player } = current(minnie);
  if (state.w) return false;
  let next = state;
  if (choosing === "random") {
    next = G.deal(next);
    for (const who of [1, 2]) for (const c of next.p[who - 1].r) if (c < 0) { const deck = G.deckOf(next, -c); next = G.reveal(next, who, deck[Math.floor(Math.random() * deck.length)]); }
  }
  next = G.waiting(next);
  if (next === state) return false;
  minnie.replaceState(next, player); // part of the same step, so Undo doesn't stop between the two
  return true;
}

/** Something changed: turn cards over, draw it, think about it, and show how it happened if it's a new step. */
function changed(minnie) {
  if (settle(minnie)) return; // which has drawn it all
  const { history } = minnie, now = history[history.length - 1], before = history[history.length - 2], was = seen;
  const isMove = !!before && before === seen, isFill = !!was && !isMove && was !== now && was.state.q === 1 && !now.state.l === !was.state.l && G.sum(was.state.b) === G.sum(now.state.b);
  if (now !== seen) {
    seen = now;
    stopMoving();
    doing = null;
    picker = null;
  }
  think(minnie);
  if (calm() || minnie.editing) return;
  if (isMove && now.state.l) {
    const time = animate(minnie, before);
    turnUp(before.state, now.state, Math.max(0, time - 120));
    minnie.minMoveTime = (time + 500) / rate(); // MinnieMax's next move waits for this one to play out
  } else if (isFill) turnUp(was.state, now.state, 0);
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  if (minnie.editing || minnie.isAiTurn()) return false;
  const { state, player } = current(minnie);
  if (!G.isLegal(state, player, move)) return false;
  const next = G.getNextState(state, player, move);
  minnie.pushState(next.state, next.player); // onChange turns cards over and thinks
  return true;
}

/** Play a move, or first ask what to give back if it makes more than ten gems. */
function tryMove(minnie, move) {
  const { state, player } = current(minnie);
  if (G.tooMany(state, player, move)) {
    doing = { k: "give", move, b: [0, 0, 0, 0, 0, 0] };
    return render(minnie);
  }
  play(minnie, move);
}

/** Tap a pile: take one more of that color, or start again with it if they don't go together. */
function tapPile(minnie, i) {
  const { state } = current(minnie), t = doing && doing.k === "take" ? doing.t.slice() : [0, 0, 0, 0, 0];
  t[i]++;
  const fits = (x) => G.takes(state).some((y) => y.every((n, k) => x[k] <= n));
  if (fits(t)) doing = { k: "take", t };
  else if (t[i] > 1) {
    t[i] = 0; // tapped again: put it back
    doing = G.sum(t) ? { k: "take", t } : null;
  } else doing = { k: "take", t: [0, 1, 2, 3, 4].map((k) => (k === i ? 1 : 0)) };
  render(minnie);
}

const tapCard = (minnie, c) => {
  doing = doing && doing.k === "card" && doing.c === c ? null : { k: "card", c };
  picker = null;
  render(minnie);
};

const openPicker = (minnie, target) => {
  const dealing = !minnie.editing && current(minnie).state.q === 1;
  picker = !dealing && sameGap(picker, target) ? null : target;
  doing = null;
  render(minnie);
};

/** A card or noble was picked (or -1 for none, or a hidden card's level). */
function choose(minnie, id) {
  const { state, player } = shown(minnie), target = minnie.editing || state.q !== 1 ? picker : gapNow(state);
  if (!target) return;
  const { at, place } = target;
  if (minnie.editing) {
    const draft = minnie.editing.state;
    if (at === "m") draft.m[place] = id;
    else if (at === "o") { if (id < 0) draft.o.splice(place, 1); else draft.o[Math.min(place, draft.o.length)] = id; }
    else {
      const { r } = draft.p[target.player - 1];
      if (id === null) r.splice(place, 1);
      else r[Math.min(place, r.length)] = id;
    }
    picker = null;
    return render(minnie);
  }
  const next = at === "r" ? G.reveal(state, target.player, id) : G.waiting(G.turnOver(state, target, id));
  picker = null;
  minnie.replaceState(next, player);
}

function tapAction(minnie, el) {
  const { state, player } = shown(minnie), { id, shade: color, level } = el.dataset;
  if (id !== undefined) return choose(minnie, +id);
  if (color !== undefined) { shade = +color; return render(minnie); }
  if (level !== undefined) { picker = { ...picker, level: +level }; return render(minnie); }
  const what = el.dataset.do;
  if (what === "deal") return minnie.replaceState(G.waiting(G.deal(state)), player);
  if (what === "none") return choose(minnie, picker.at === "r" ? null : -1);
  if (what === "hidden") return choose(minnie, -(picker.level || 1));
  if (what === "pass") return play(minnie, { k: "pass" });
  if (what === "take") return tryMove(minnie, { k: "take", t: doing.t, b: G.NONE });
  if (what === "hold") return tryMove(minnie, { k: "hold", c: doing.c, b: G.NONE });
  if (what === "buy") return play(minnie, { k: "buy", c: doing.c });
  if (what === "give") return play(minnie, { ...doing.move, b: doing.b });
  doing = null;
  picker = null;
  render(minnie);
}

/** A tap on a player's things: give a gem back, look at a reserved card, or change it while editing. */
function tapPlayer(minnie, who, el) {
  const { gem: i, owned, held } = el.dataset;
  if (minnie.editing) {
    const p = minnie.editing.state.p, me = p[who - 1];
    if (i !== undefined) {
      const most = Math.max(0, (+i === G.GOLD ? G.GOLDS : G.GEMS) - p[2 - who].t[i]);
      me.t[i] = me.t[i] >= most ? 0 : me.t[i] + 1;
    } else if (owned !== undefined) me.c[owned] = me.c[owned] >= 9 ? 0 : me.c[owned] + 1;
    else return openPicker(minnie, { at: "r", place: +held, player: who, level: me.r[held] === undefined ? 1 : G.levelOf(me.r[held]) });
    return render(minnie);
  }
  if (i !== undefined && doing && doing.k === "give") {
    const { state, player } = current(minnie), left = G.tooMany(state, player, doing.move) - G.sum(doing.b);
    if (left > 0) doing.b[i]++;
    else doing.b = GEMS.map((k) => (k === +i ? 1 : 0)); // one too many: start again with this one
    return render(minnie);
  }
  if (held === undefined) return;
  const c = shown(minnie).state.p[who - 1].r[held];
  if (c < 0) openPicker(minnie, { at: "r", place: +held, player: who, level: -c });
  else if (c >= 0) tapCard(minnie, c);
}

/** Keep the edited table as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { state, player } = minnie.editing;
  const wrong = G.problemWith(state, player);
  if (wrong && !asItWas(minnie)) return;
  picker = null;
  if (wrong) return void minnie.cancelEditing();
  if (JSON.stringify(state) === JSON.stringify(current(minnie).state) && player === current(minnie).player) minnie.cancelEditing();
  else minnie.stopEditing(G.stateFor(state));
}

build();
placePlayers();
wide.addEventListener("change", placePlayers);

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  forceHighlight: "This trainer is for finding good moves. It isn't a replacement for Splendor, so the best move always shows. To play without it, get the real game.",
  maxMovesAhead: G.AHEAD,
  initialState: G.initialState(),
  getMoves: ({ state, player }) => G.getMoves(state, player),
  getNextState: ({ state, player, move }) => G.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => G.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => G.isOver(state),
  getStateKey: ({ state, player }) => G.keyOf(state) + player,
  isValidState: ({ state }) => G.isValid(state),
  onChange: ({ minnie }) => changed(minnie),
  onReady: ({ minnie }) => {
    seen = minnie.getState();
    const on = (el, selector, fn) => el.addEventListener("click", (e) => {
      const hit = e.target.closest(selector);
      if (hit && !hit.disabled) fn(hit);
    });
    on(marketEl, "button", (el) => {
      const { state } = shown(minnie), { place } = el.dataset;
      if (place !== undefined && (minnie.editing || state.m[place] < 0)) openPicker(minnie, { at: "m", place: +place });
      else tapCard(minnie, +el.dataset.c);
    });
    on(noblesEl, "button", (el) => openPicker(minnie, { at: "o", place: +el.dataset.place }));
    on(bankEl, "button", (el) => tapPile(minnie, +el.dataset.i));
    on(actionEl, "button", (el) => tapAction(minnie, el));
    for (const who of [1, 2]) {
      on(playerEls[who], "button", (el) => tapPlayer(minnie, who, el));
      playerEls[who].addEventListener("input", (e) => {
        if (!minnie.editing) return;
        minnie.editing.state.p[who - 1].s = Math.max(0, Math.min(99, Math.round(+e.target.value) || 0));
        render(minnie);
      });
    }
    on(dealEl, "button", (el) => {
      choosing = el.dataset.deal;
      try { localStorage.setItem(DEAL_KEY, choosing); } catch (e) { /* no storage here */ }
      if (!settle(minnie)) render(minnie);
    });
    undoEl.addEventListener("click", () => minnie.undo());
    turnEl.addEventListener("click", () => minnie.switchTurn());
    editEl.addEventListener("click", () => {
      stopMoving();
      doing = null;
      picker = null;
      if (minnie.editing) stopEditing(minnie);
      else minnie.startEditing();
    });
    window.SplendorApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
      get doing() { return doing; },
    };
  },
});

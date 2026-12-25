# Splendor Trainer

1. Go here: https://bracketdash.github.io/splendor/
2. See the best move: the gems to take or the card to buy or reserve have a blue ring, and the line under the table says what to do. To make a move, tap gems in the bank and then Take, or tap a card and then Buy or Reserve. A green bar under a card means you can buy it now. If you'd have more than ten gems, it asks which to give back.
3. Each player's panel shows their gems on top, with the cards they've bought below and the ones they've reserved on the right. What changed last has a yellow ring. Gems and cards slide to where they go; the arrow at the top right switches between normal and fast. (If your device is set to reduce motion, they just change places.)
4. Following a real game? Under New cards, choose *I'll pick them*. Whenever a card is turned over on your table, pick the same one here: its color, then the card. A card reserved from the top of a deck shows a ?, and you can tap it to say what it is once you know.
5. To match a game already in progress, tap Edit board. Tap a card or noble to change it, tap a player's numbers to count up, and type their points. Then tap Done. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
6. Or play against MinnieMax: the control bar has a row for each player, P1 and P2. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. The best move always shows on your turns (*Highlight best move*, under the rows, stays on): this is for finding good moves, not a replacement for the real game. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

It's for two players: four of each gem, five gold and three nobles.

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds. It weighs up the twelve most promising moves each turn, usually about six turns ahead and never more than eight.

Nobody knows which card comes up next, so when MinnieMax looks ahead, a card that's taken leaves a gap. That's why it says a side *should* win unless it can win with this very move, and why the advice can change when a new card is turned over.

Where it stops looking, it adds up each side's points, the cards they own, how close they are to the cards they can see and to the nobles, and a little for gems in hand. Those numbers were settled by having versions of it play each other thousands of times.

A few things to know:

- It pays with your own gems first and gold last. The rules let you spend gold sooner, which is hardly ever better.
- If two nobles could come to you at once, you get the one the other player is closer to.
- With new cards at random, a card reserved from the top of a deck is shown to both sides, and MinnieMax can see it too.
- Player 1 is whoever went first, so the game ends after a turn of Player 2's.
- After Edit board it doesn't know which cards were bought earlier, so one of them could be turned over again.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `splendor.js` (the cards, rules and scoring) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/splendor.test.js` checks the cards (how many there are, and that every color costs the same), taking, reserving, giving back and buying, the nobles, how the game ends, saves and tables set by hand. It plays random games to check that the cards, gems and points always add up and that MinnieMax is always shown a win, and checks its search against a plain one. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.

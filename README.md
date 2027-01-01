# jysim3.com

The homepage (`index.html`, static) and Game Rooms (`rooms.html`, React): Liar's Dice, King Joker
and Roulette around one table. Netlify deploys every push to `master`.

- `src/lib/logic.ts`: every rule, as pure functions. A phone never writes to a table directly; it
  sends an action, which runs through `apply` inside a database transaction.
- `src/lib/store.ts`: who is playing, and secrets. Dice and tiles stay on the phone that holds
  them; the table only stores a hash until the round opens.
- `src/lib/firebase.ts` is used by production builds only. `npm run dev` keeps tables in the
  browser (`src/lib/local.ts`), each tab being another player, so it cannot touch live data.

Liar's Dice calls are spoken by default: the table only rolls, hides and counts. `typed` on the
table switches to tapped calls, for players who are not in the same room.

`npm test` checks the rules. `tests/play.mjs` plays all three games in a real browser.

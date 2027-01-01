import assert from "node:assert/strict";
import { test } from "node:test";
import * as L from "../src/lib/logic.ts";

const S = "salt";
/** What the database does on a round trip: empty objects and arrays vanish. */
const store = (v: unknown): unknown => {
  if (!v || typeof v !== "object") return v;
  const e = Object.entries(v).map(([k, x]) => [k, store(x)] as const).filter(([, x]) => x !== undefined && x !== null);
  if (!e.length) return undefined;
  return Array.isArray(v) ? e.map(([, x]) => x) : Object.fromEntries(e);
};
const table = (...names: string[]) => {
  let t = L.newTable(0), now = 1;
  const go = (me: string, a: L.Action, ok = true) => {
    const next = L.apply(t, me, a, now++);
    assert.equal(next !== t, ok, `${me} ${JSON.stringify(a)} should ${ok ? "" : "not "}be allowed`);
    t = store(next) as L.Table;
  };
  for (const n of names) go(n, { t: "sit", name: n });
  return { go, get t() { return t; }, chips: () => names.map((n) => t.seats![n].chips), wait: (ms: number) => void (now += ms) };
};
const hands: Record<string, number[]> = { JY: [4, 4, 1, 6, 4], Mei: [4, 2, 2, 5, 1], Ken: [3, 4, 6, 6, 2], Ana: [5, 1, 3, 3, 4] };
const deal = (g: ReturnType<typeof table>, starter = "JY", typed = true) => {
  if (typed && !g.t.typed) g.go(starter, { t: "dice.typed", typed });
  g.go(starter, { t: "dice.start" });
  for (const n of g.t.dice.order!) g.go(n, { t: "dice.seal", round: g.t.dice.round, hash: L.seal(hands[n].join(""), S) });
};
const open = (g: ReturnType<typeof table>): L.Action => ({ t: "dice.open", round: g.t.dice.round, n: g.t.dice.bid!.n, face: g.t.dice.bid!.face });
const reveal = (g: ReturnType<typeof table>, n: string, ok = true, dice = hands[n]) =>
  g.go(n, { t: "dice.reveal", round: g.t.dice.round, dice, salt: S }, ok);

test("dice: a call that holds costs the opener, loser starts next", () => {
  const g = table("JY", "Mei", "Ken", "Ana");
  deal(g);
  g.go("Mei", { t: "dice.bid", n: 5, face: 4 }, false);
  g.go("JY", { t: "dice.bid", n: 7, face: 4 });
  g.go("Mei", { t: "dice.bid", n: 7, face: 3 }, false);
  g.go("Mei", { t: "dice.bid", n: 9, face: 4 });
  g.go("Mei", open(g), false);
  g.go("Ana", open(g));
  assert.ok(Object.values(g.t.dice.hands!).every((h) => !h.dice), "nobody's dice are in the room before they reveal");
  for (const n of Object.keys(hands)) reveal(g, n);
  assert.equal(g.t.dice.count, 9);
  assert.equal(g.t.dice.winner, "Mei");
  assert.deepEqual(g.chips(), [20, 22, 20, 18]);
  g.go("Ken", { t: "dice.start" });
  assert.equal(g.t.dice.turn, "Ana");
});
test("dice: swapped dice are refused", () => {
  const g = table("JY", "Mei");
  deal(g);
  g.go("JY", { t: "dice.bid", n: 3, face: 4 });
  g.go("Mei", open(g));
  reveal(g, "Mei", false, [4, 4, 4, 4, 4]);
  reveal(g, "Mei");
});
test("dice: ones wild, pure after ones are called, five alike is six", () => {
  assert.equal(L.handCount([1, 4, 4, 2, 3], 4, false), 3);
  assert.equal(L.handCount([1, 4, 4, 2, 3], 4, true), 2);
  assert.equal(L.handCount([1, 1, 4, 4, 4], 4, false), 6);
  assert.equal(L.handCount([1, 1, 1, 1, 1], 1, true), 6);
  assert.ok(L.canCall({ n: 3, face: 6, by: "x" }, 3, 1, 2));
  assert.ok(!L.canCall({ n: 3, face: 1, by: "x" }, 3, 6, 2));
});
test("dice: a phone that vanishes cannot stall the reveal", () => {
  const g = table("JY", "Mei", "Ken");
  deal(g);
  g.go("JY", { t: "dice.bid", n: 2, face: 4 });
  g.go("Mei", open(g));
  reveal(g, "JY"); reveal(g, "Mei");
  g.go("JY", { t: "dice.giveUpWaiting" }, false);
  g.wait(L.REVEAL_WAIT_MS);
  g.go("JY", { t: "dice.giveUpWaiting" });
  assert.equal(g.t.dice.phase, "done");
  assert.equal(g.t.dice.count, 6);
});
const away = (g: ReturnType<typeof table>, id: string, ok = true) => g.go("JY", { t: "away", id, away: true }, ok);
test("dice: skipping finds somebody who is here, or ends the round", () => {
  const g = table("JY", "Mei", "Ken", "Ana");
  deal(g);
  g.go("JY", { t: "dice.bid", n: 1, face: 2 });
  g.go("JY", { t: "dice.skip" }, false);
  away(g, "Mei"); away(g, "Ken");
  g.go("JY", { t: "dice.skip" });
  assert.equal(g.t.dice.turn, "Ana");
  g.go("Ana", { t: "leave" });
  g.go("JY", { t: "dice.skip" });
  assert.equal(g.t.dice.phase, "idle");
});
test("dice: a loser who leaves before the count still pays", () => {
  const g = table("JY", "Mei", "Ken");
  deal(g);
  g.go("JY", { t: "dice.bid", n: 2, face: 4 });
  g.go("Mei", open(g));
  reveal(g, "JY"); reveal(g, "Mei");
  g.go("Mei", { t: "leave" });
  reveal(g, "Ken");
  assert.deepEqual(g.chips(), [22, 18, 20]);
});
test("leaving keeps locked bets and the same chips on return", () => {
  const g = table("JY", "Mei", "Ken");
  g.go("JY", { t: "switch", game: "roulette" });
  g.go("JY", { t: "roulette.bet", on: "black" });
  g.go("Mei", { t: "roulette.bet", on: "red" });
  g.go("Mei", { t: "leave" });
  assert.equal(g.t.roulette.bets!.Mei, undefined, "an unlocked bet goes with its player");
  g.go("JY", { t: "roulette.spin", n: 32 });
  g.go("JY", { t: "leave" });
  g.wait(L.SPIN_MS);
  g.go("Ken", { t: "roulette.settle" });
  g.go("JY", { t: "sit", name: "JY" });
  assert.deepEqual(g.chips(), [19, 20, 20]);
});
test("a round that started meanwhile is not ended by a stale tap", () => {
  const g = table("JY", "Mei");
  deal(g);
  g.go("Mei", { t: "switch", game: "king" }, false);
  g.go("Mei", { t: "switch", game: "king", ending: "dice:0" }, false);
  g.go("Mei", { t: "switch", game: "king", ending: L.roundKey(g.t) });
});
test("king joker: an absent duelist can be replaced", () => {
  const g = table("JY", "Mei", "Ken");
  g.go("JY", { t: "switch", game: "king" });
  g.go("JY", { t: "king.take", role: "king" });
  g.go("Mei", { t: "king.take", role: "joker" });
  g.go("JY", { t: "king.start" });
  g.go("Ken", { t: "king.callOff" }, false);
  away(g, "Mei");
  g.go("Ken", { t: "king.callOff" });
  g.go("JY", { t: "king.start" }, false);
  g.go("Ken", { t: "king.take", role: "joker" });
  g.go("JY", { t: "king.start" });
});
test("table: a ninth player gets the chair of somebody away", () => {
  const g = table("JY", "b", "c", "d", "e", "f", "g", "h");
  g.go("Mei", { t: "sit", name: "Mei" }, false);
  away(g, "c");
  g.go("Mei", { t: "sit", name: "Mei" });
  assert.equal(L.seated(g.t).length, 8);
  assert.equal(g.t.seats!.c.left, true);
});

test("dice: spoken calls need nothing typed, and the loser owns up", () => {
  const g = table("JY", "Mei", "Ken");
  g.go("JY", { t: "dice.start" });
  const spoken: L.Action = { t: "dice.open", round: 1, n: 0, face: 0 };
  g.go("Ken", spoken, false);
  for (const n of ["JY", "Mei", "Ken"]) g.go(n, { t: "dice.seal", round: 1, hash: L.seal(hands[n].join(""), S) });
  g.go("JY", { t: "dice.bid", n: 3, face: 4 }, false);
  g.go("JY", { t: "dice.typed", typed: true }, false);
  g.go("Ken", spoken);
  for (const n of ["JY", "Mei", "Ken"]) reveal(g, n);
  assert.equal(g.t.dice.phase, "done");
  assert.deepEqual(g.chips(), [20, 20, 20]);
  g.go("JY", { t: "dice.pure", round: 0, pure: true }, false);
  g.go("JY", { t: "dice.pure", round: 1, pure: true });
  g.go("Mei", { t: "dice.lost", round: 0, lost: true }, false);
  g.go("Mei", { t: "dice.lost", round: 1, lost: true });
  g.go("Mei", { t: "dice.lost", round: 1, lost: true }, false);
  g.go("Ken", { t: "dice.lost", round: 1, lost: true }, false);
  assert.deepEqual(g.chips(), [20, 18, 20]);
  g.go("Mei", { t: "dice.lost", round: 1, lost: false });
  assert.deepEqual(g.chips(), [20, 20, 20]);
  g.t.seats!.Mei.chips = 2;
  g.go("Mei", { t: "dice.lost", round: 1, lost: true });
  g.go("Mei", { t: "topUp" });
  g.go("Mei", { t: "dice.lost", round: 1, lost: false }, false);
});
test("dice: newcomers can roll when everybody dealt in has gone", () => {
  const g = table("JY", "Mei", "Ken", "Ana");
  away(g, "Ken"); away(g, "Ana");
  g.go("JY", { t: "dice.start" });
  g.go("JY", { t: "leave" });
  g.go("Ken", { t: "away", id: "Ken", away: false });
  g.go("Ken", { t: "dice.start" }, false);
  g.go("Mei", { t: "leave" });
  g.go("Ana", { t: "away", id: "Ana", away: false });
  g.go("Ana", { t: "dice.typed", typed: true });
  g.go("Ana", { t: "dice.start" });
  assert.equal(g.t.dice.typed, true);
  assert.deepEqual(g.t.dice.order, ["Ken", "Ana"]);
});
test("dice: Open only challenges the call the player saw", () => {
  const g = table("JY", "Mei", "Ken");
  deal(g);
  g.go("JY", { t: "dice.bid", n: 3, face: 2 });
  const seen = open(g);
  g.go("Mei", { t: "dice.bid", n: 4, face: 2 });
  g.go("Ken", seen, false);
  g.go("Ken", open(g));
  g.go("Ken", { t: "switch", game: "king", ending: L.roundKey(g.t) }, false);
});
test("roulette: switching game mid-spin still pays; a lone bettor keeps the controls", () => {
  const g = table("JY", "Mei");
  g.go("JY", { t: "switch", game: "roulette" });
  g.go("JY", { t: "roulette.bet", on: "black" });
  assert.equal(L.resting(g.t), false);
  g.go("JY", { t: "roulette.spin", n: 32 });
  g.go("JY", { t: "switch", game: "dice", ending: L.roundKey(g.t) });
  assert.deepEqual(g.chips(), [19, 20]);
});

const duel = (g: ReturnType<typeof table>, king: L.KCard, joker: L.KCard) => {
  const { round, turn, king: k, joker: j } = g.t.king;
  g.go(k!, { t: "king.seal", round, turn: turn!, hash: L.seal(king, S) });
  g.go(k!, { t: "king.show", round, turn: turn!, card: king, salt: S }, false);
  g.go(j!, { t: "king.seal", round, turn: turn!, hash: L.seal(joker, S) });
  g.go(k!, { t: "king.show", round, turn: turn!, card: king, salt: S });
  g.go(j!, { t: "king.show", round, turn: turn!, card: joker, salt: S });
};
test("king joker: who beats whom, chips, side bets and the swap", () => {
  const g = table("JY", "Mei", "Ken", "Ana");
  g.go("Ken", { t: "switch", game: "king" });
  g.go("JY", { t: "king.take", role: "king" });
  g.go("Mei", { t: "king.take", role: "king" }, false);
  g.go("Mei", { t: "king.take", role: "joker" });
  g.go("Ken", { t: "king.bet", on: "joker" });
  g.go("JY", { t: "king.start" });
  g.go("Ana", { t: "king.bet", on: "king" });
  g.go("JY", { t: "king.bet", on: "king" }, false);
  duel(g, "N", "N");
  assert.equal(g.t.king.turn, 2);
  g.go("Ana", { t: "king.bet", on: "joker" }, false);
  duel(g, "K", "J");
  assert.equal(g.t.king.won, "joker");
  assert.deepEqual(g.chips(), [16, 24, 24, 16]);
  g.go("Mei", { t: "king.start" });
  assert.equal(g.t.king.king, "Mei");
  assert.equal(L.duel("K", "N"), "king");
  assert.equal(L.duel("N", "J"), "king");
});
test("king joker: always ends by turn five", () => {
  const g = table("JY", "Mei");
  g.go("JY", { t: "switch", game: "king" });
  g.go("JY", { t: "king.take", role: "king" });
  g.go("Mei", { t: "king.take", role: "joker" });
  g.go("JY", { t: "king.start" });
  for (let i = 0; i < 4; i++) duel(g, "N", "N");
  assert.deepEqual(L.kingHand(g.t.king, "king"), ["K"]);
  duel(g, "K", "J");
  assert.equal(g.t.king.phase, "done");
});
test("roulette: any phone can settle, once, and never early", () => {
  const g = table("JY", "Mei", "Ken");
  g.go("JY", { t: "switch", game: "roulette" });
  g.go("JY", { t: "roulette.spin", n: 32 }, false);
  g.go("JY", { t: "roulette.bet", on: "red" });
  g.go("JY", { t: "roulette.bet", on: "red" });
  g.go("Mei", { t: "roulette.bet", on: "odd" });
  g.go("Ken", { t: "roulette.bet", on: "d3" });
  g.go("JY", { t: "roulette.spin", n: 32 });
  g.go("Mei", { t: "roulette.bet", on: "even" }, false);
  g.go("Mei", { t: "roulette.settle" }, false);
  g.wait(L.SPIN_MS);
  g.go("Mei", { t: "roulette.settle" });
  g.go("JY", { t: "roulette.settle" }, false);
  assert.deepEqual(g.chips(), [22, 19, 22]);
});
test("roulette: the draw covers 0 to 36 and nothing else", () => {
  assert.equal(L.pickNumber(0), 0);
  assert.equal(L.pickNumber(0.9999999), 36);
  const seen = new Set(Array.from({ length: 4900 }, (_, i) => L.pickNumber(i / 4900)));
  assert.equal(seen.size, 37);
});
test("table: chips survive a game change; broke players top up; strangers cannot act", () => {
  const g = table("JY", "Mei");
  deal(g);
  g.go("JY", { t: "dice.bid", n: 9, face: 6 });
  g.go("Mei", open(g));
  reveal(g, "JY"); reveal(g, "Mei");
  g.go("Mei", { t: "switch", game: "roulette" });
  assert.deepEqual(g.chips(), [18, 22]);
  g.go("JY", { t: "topUp" }, false);
  g.go("Nobody", { t: "switch", game: "dice" }, false);
});

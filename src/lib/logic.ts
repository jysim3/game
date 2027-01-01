// The rules of the table. Pure functions only: every change a phone makes is an
// Action run through `apply` inside a database transaction, so two phones
// pressing at once can never corrupt a round.
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";

export type GameId = "dice" | "king" | "roulette";
export type Role = "king" | "joker";
export type KCard = "K" | "J" | "N";
export type Bet = "red" | "black" | "odd" | "even" | "low" | "high" | "d1" | "d2" | "d3";

/**
 * Seats are never deleted, so a leaver's chips and locked bets stay on the books.
 * `away`: the phone is off or elsewhere. `left`: they gave up the chair (always away too).
 */
export type Seat = { name: string; color: number; order: number; chips: number; away?: boolean; left?: boolean };
/** `hash` seals the dice. `dice` only exists once the round is opened. */
export type Hand = { hash?: string; dice?: number[]; missing?: boolean };
export type DiceState = {
  phase: "idle" | "bid" | "reveal" | "done";
  round: number;
  order?: string[];
  /** Calls are tapped in this round. Otherwise they are spoken, and the table only counts. */
  typed?: boolean;
  hands?: Record<string, Hand>;
  turn?: string;
  bid?: { n: number; face: number; by: string };
  /** Ones are not wild: somebody called ones, or the players said so. */
  pure?: boolean;
  openedBy?: string;
  openedAt?: number;
  count?: number;
  winner?: string;
  loser?: string;
  paid?: number;
  /** The loser has topped up since, so the loss can no longer be taken back. */
  final?: boolean;
};
export type KingState = {
  phase: "idle" | "play" | "show" | "done";
  round: number;
  king?: string;
  joker?: string;
  turn?: number;
  sealed?: Record<string, string>;
  shown?: Record<string, KCard>;
  /** Turns already played, as "king's tile + joker's tile", e.g. "NN". */
  past?: string[];
  bets?: Record<string, Role>;
  won?: Role;
  paid?: number;
};
export type RouletteState = {
  phase: "bet" | "spin" | "done";
  round: number;
  bets?: Record<string, { on: Bet; chips: number }>;
  n?: number;
  at?: number;
};
export type Table = {
  gameId: "table";
  lastUpdated: number;
  game: GameId;
  /** Liar's Dice calls are tapped in from the next round on. */
  typed?: boolean;
  seats?: Record<string, Seat>;
  dice: DiceState;
  king: KingState;
  roulette: RouletteState;
};

export type Action =
  | { t: "sit"; name: string }
  | { t: "leave" }
  /** Any phone may report that another came or went; see `useTable`. */
  | { t: "away"; id: string; away: boolean }
  | { t: "topUp" }
  /** `ending` names the running round the player agreed to end. */
  | { t: "switch"; game: GameId; ending?: string }
  | { t: "dice.typed"; typed: boolean }
  | { t: "dice.start" }
  | { t: "dice.seal"; round: number; hash: string }
  | { t: "dice.bid"; n: number; face: number }
  | { t: "dice.skip" }
  | { t: "dice.pure"; round: number; pure: boolean }
  | { t: "dice.lost"; round: number; lost: boolean }
  /** Names the call it challenges, in case a higher one lands first. Spoken calls are 0 x 0. */
  | { t: "dice.open"; round: number; n: number; face: number }
  | { t: "dice.reveal"; round: number; dice: number[]; salt: string }
  | { t: "dice.giveUpWaiting" }
  | { t: "king.take"; role: Role }
  | { t: "king.stand" }
  | { t: "king.start" }
  | { t: "king.bet"; on: Role }
  | { t: "king.seal"; round: number; turn: number; hash: string }
  | { t: "king.show"; round: number; turn: number; card: KCard; salt: string }
  | { t: "king.callOff" }
  | { t: "roulette.bet"; on: Bet }
  | { t: "roulette.clear" }
  | { t: "roulette.spin"; n: number }
  | { t: "roulette.settle" }
  | { t: "roulette.next" };

export const START_CHIPS = 20;
export const TOP_UP = 10;
export const MAX_SEATS = 8;
export const DICE_STAKE = 2;
/** King wins 4 duels in 5, so the king's side risks 4 to win 1 and the odds are fair. */
export const KING_STAKE = 4;
export const JOKER_STAKE = 1;
export const MAX_ROULETTE_BET = 5;
export const SPIN_MS = 21_600;
export const REVEAL_WAIT_MS = 8_000;
/** Carried over from the old games: zero is 13 times as likely as any other number. */
export const ZERO_WEIGHT = 13;
/** Carried over from the old games: the player with this name can change their own dice. */
export const DICE_FIXER = "JY";

export const newTable = (now: number): Table => ({
  gameId: "table",
  lastUpdated: now,
  game: "dice",
  dice: { phase: "idle", round: 0 },
  king: { phase: "idle", round: 0 },
  roulette: { phase: "bet", round: 1 },
});

export const seal = (value: string, salt: string) =>
  bytesToHex(sha256(new TextEncoder().encode(`${salt}:${value}`)));

export const seated = (t: Table) =>
  Object.entries(t.seats ?? {})
    .filter(([, s]) => !s.left)
    .map(([id, s]) => ({ id, ...s }))
    .sort((a, b) => a.order - b.order);
export const present = (t: Table) => seated(t).filter((s) => !s.away);

// Liar's dice ---------------------------------------------------------------

/** Ones are the highest face, as in 大话骰. */
const rank = (face: number) => (face === 1 ? 7 : face);
export const canCall = (bid: DiceState["bid"], n: number, face: number, players: number) =>
  Number.isInteger(n) &&
  Number.isInteger(face) &&
  n >= 1 &&
  n <= players * 6 &&
  face >= 1 &&
  face <= 6 &&
  (!bid || n > bid.n || (n === bid.n && rank(face) > rank(bid.face)));

/** How many `face` a hand is worth: ones are wild unless called, five alike counts as six. */
export const handCount = (dice: number[], face: number, pure: boolean) => {
  const hits = dice.filter((d) => d === face || (d === 1 && !pure)).length;
  return hits === 5 ? 6 : hits;
};
/** All five different: the player may roll again. */
export const canReroll = (dice: number[]) => new Set(dice).size === 5;
const validDice = (d: unknown): d is number[] =>
  Array.isArray(d) && d.length === 5 && d.every((x) => Number.isInteger(x) && x >= 1 && x <= 6);

const pay = (t: Table, from: string | undefined, to: string | undefined, amount: number) => {
  const giver = from ? t.seats?.[from] : undefined;
  const taker = to ? t.seats?.[to] : undefined;
  const paid = Math.min(amount, giver ? giver.chips : amount);
  if (giver) giver.chips -= paid;
  if (taker) taker.chips += paid;
  return paid;
};

/** Everybody who was dealt in has gone, so whoever is here may roll afresh. */
export const abandoned = (t: Table) =>
  t.dice.phase === "bid" && !t.dice.order?.some((id) => t.seats?.[id] && !t.seats[id].away);

const passTurn = (t: Table) => {
  const { order = [], turn } = t.dice;
  const at = order.indexOf(turn ?? "");
  t.dice.turn = order[(at + 1) % order.length];
};

const settleDice = (t: Table) => {
  const d = t.dice;
  const hands = Object.values(d.hands ?? {});
  if (hands.some((h) => !h.dice && !h.missing)) return;
  if (!d.bid) {
    d.phase = "done";
    return;
  }
  d.count = hands.reduce(
    (sum, h) => sum + (h.dice ? handCount(h.dice, d.bid!.face, !!d.pure) : 0),
    0,
  );
  const held = d.count >= d.bid.n;
  d.winner = held ? d.bid.by : d.openedBy;
  d.loser = held ? d.openedBy : d.bid.by;
  d.paid = pay(t, d.loser, d.winner, DICE_STAKE);
  d.phase = "done";
};

// King Joker ----------------------------------------------------------------

const roleOf = (k: KingState, id: string): Role | undefined =>
  k.king === id ? "king" : k.joker === id ? "joker" : undefined;

/** A role is only held by somebody who is here; otherwise it is free to take. */
export const holds = (t: Table, role: Role) => {
  const id = t.king[role];
  return !!id && !!t.seats?.[id] && !t.seats[id].away;
};
/** Tiles a player still holds: one special and four commoners, less what they played. */
export const kingHand = (k: KingState, role: Role): KCard[] => {
  const used = (k.past ?? []).map((p) => p[role === "king" ? 0 : 1]);
  const special: KCard = role === "king" ? "K" : "J";
  const commoners = 4 - used.filter((c) => c === "N").length;
  return [...(used.includes(special) ? [] : [special]), ...Array<KCard>(commoners).fill("N")];
};
/** King beats commoner, commoner beats joker, joker beats king. */
export const duel = (king: KCard, joker: KCard): Role | undefined =>
  king === "K" ? (joker === "J" ? "joker" : "king") : joker === "J" ? "king" : undefined;
export const betsOpen = (k: KingState) =>
  !!k.king && !!k.joker && (k.phase === "idle" || (k.phase === "play" && (k.turn ?? 1) === 1));

const stopDuel = (t: Table) => {
  const { round, king, joker } = t.king;
  t.king = { phase: "idle", round, ...(king && { king }), ...(joker && { joker }) };
};

const settleDuel = (t: Table, won: Role) => {
  const k = t.king;
  k.won = won;
  k.phase = "done";
  if (won === "king") k.paid = pay(t, k.joker, k.king, JOKER_STAKE);
  else k.paid = pay(t, k.king, k.joker, KING_STAKE);
  // Side bets are against the house.
  for (const [id, on] of Object.entries(k.bets ?? {})) {
    const stake = on === "king" ? KING_STAKE : JOKER_STAKE;
    const win = on === "king" ? JOKER_STAKE : KING_STAKE;
    if (on === won) pay(t, undefined, id, win);
    else pay(t, id, undefined, stake);
  }
};

// Roulette ------------------------------------------------------------------

export const WHEEL = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
  31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (n: number) => (n === 0 ? "green" : RED.has(n) ? "red" : "black");
export const betWins = (on: Bet, n: number): boolean => {
  if (n === 0) return false;
  switch (on) {
    case "red":
    case "black":
      return colorOf(n) === on;
    case "odd":
      return n % 2 === 1;
    case "even":
      return n % 2 === 0;
    case "low":
      return n <= 18;
    case "high":
      return n >= 19;
    default:
      return Math.ceil(n / 12) === Number(on[1]);
  }
};
export const betPays = (on: Bet) => (on.startsWith("d") ? 2 : 1);
export const pickNumber = (random: number) => {
  const roll = random * (ZERO_WEIGHT + 36);
  return roll < ZERO_WEIGHT ? 0 : 1 + Math.floor(roll - ZERO_WEIGHT);
};

const settleSpin = (t: Table) => {
  const r = t.roulette;
  for (const [id, bet] of Object.entries(r.bets ?? {})) {
    if (betWins(bet.on, r.n!)) pay(t, undefined, id, bet.chips * betPays(bet.on));
    else pay(t, id, undefined, bet.chips);
  }
  r.phase = "done";
};

// The table -----------------------------------------------------------------

export const roundKey = (t: Table) => `${t.game}:${t[t.game].round}`;
/** Nothing dealt, bet or shown: the table can offer its invite instead. */
export const resting = (t: Table) =>
  t.game === "roulette"
    ? t.roulette.phase === "bet" && !Object.keys(t.roulette.bets ?? {}).length
    : t[t.game].phase === "idle";
export const midRound = (t: Table) =>
  t.game === "dice"
    ? t.dice.phase === "bid" || t.dice.phase === "reveal"
    : t.game === "king"
      ? t.king.phase === "play" || t.king.phase === "show"
      : t.roulette.phase === "spin";

/** Returns the next table, or the same object when the action is not allowed right now. */
export function apply(current: Table, me: string, a: Action, now: number): Table {
  const t = structuredClone(current);
  const seat = t.seats?.[me]?.left ? undefined : t.seats?.[me];
  if (!step(t, me, seat, a, now)) return current;
  t.lastUpdated = now;
  // The database cannot store undefined.
  return JSON.parse(JSON.stringify(t)) as Table;
}

function step(t: Table, me: string, seat: Seat | undefined, a: Action, now: number): boolean {
  if (a.t === "sit") {
    const name = a.name.trim().slice(0, 14);
    if (!name) return false;
    if (seat) {
      seat.name = name;
      delete seat.away;
      return true;
    }
    const others = seated(t);
    if (others.length >= MAX_SEATS) {
      // A full table gives up the seat of somebody who has gone.
      const gone = others.find((s) => s.away);
      if (!gone) return false;
      leave(t, gone.id);
    }
    const taken = new Set(seated(t).map((s) => s.color));
    t.seats = {
      ...t.seats,
      [me]: {
        name,
        chips: t.seats?.[me]?.chips ?? START_CHIPS,
        color: [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !taken.has(c)) ?? 0,
        order: Math.max(0, ...others.map((s) => s.order)) + 1,
      },
    };
    return true;
  }
  if (a.t === "away") {
    const who = t.seats?.[a.id];
    if (!who || who.left || !!who.away === a.away) return false;
    if (a.away) who.away = true;
    else delete who.away;
    return true;
  }
  if (!seat) return false;
  const d = t.dice;
  const k = t.king;
  const r = t.roulette;

  // Actions only make sense for the game on the table.
  const game = a.t.includes(".") ? a.t.split(".")[0] : undefined;
  if (game && game !== t.game) return false;

  switch (a.t) {
    case "leave":
      leave(t, me);
      return true;
    case "topUp":
      if (seat.chips > 0) return false;
      seat.chips = TOP_UP;
      if (d.loser === me) d.final = true;
      return true;
    case "switch":
      if (a.game === t.game) return false;
      // A round may have started since this player looked: ask them again.
      if (midRound(t) && a.ending !== roundKey(t)) return false;
      // Once hands are being shown the result is decided; nobody can switch away from it.
      if (t.game === "dice" && d.phase === "reveal") return false;
      if (t.game === "king" && k.phase === "show") return false;
      if (r.phase === "spin") settleSpin(t);
      t.game = a.game;
      t.dice = { phase: "idle", round: d.round };
      stopDuel(t);
      t.roulette = { phase: "bet", round: r.round + 1 };
      return true;

    case "dice.typed":
      if (!!t.typed === a.typed || (midRound(t) && !abandoned(t))) return false;
      t.typed = a.typed;
      return true;
    case "dice.pure":
      if (d.typed || d.round !== a.round || (d.phase !== "reveal" && d.phase !== "done")) return false;
      if (!!d.pure === a.pure) return false;
      d.pure = a.pure;
      return true;
    case "dice.lost":
      // The table did not hear the calls, so the loser owns up. Tapping again takes it back.
      if (d.typed || d.phase !== "done" || !d.order?.includes(me)) return false;
      if (d.round !== a.round || (d.loser === me) === a.lost) return false;
      if (d.loser === me) {
        if (d.final) return false;
        seat.chips += d.paid ?? 0;
        delete d.loser;
        delete d.paid;
        return true;
      }
      if (d.loser) return false;
      d.loser = me;
      d.paid = pay(t, me, undefined, DICE_STAKE);
      return true;
    case "dice.start": {
      const order = present(t).map((s) => s.id);
      if ((d.phase !== "idle" && d.phase !== "done" && !abandoned(t)) || order.length < 2) return false;
      const first = d.loser && order.includes(d.loser) ? d.loser : me;
      t.dice = {
        phase: "bid",
        round: d.round + 1,
        order,
        ...(t.typed && { typed: true }),
        turn: order.includes(first) ? first : order[0],
      };
      return true;
    }
    case "dice.seal":
      if (d.phase !== "bid" || d.round !== a.round || !d.order?.includes(me)) return false;
      d.hands = { ...d.hands, [me]: { hash: a.hash } };
      return true;
    case "dice.bid": {
      if (!d.typed || d.phase !== "bid" || d.turn !== me || !canCall(d.bid, a.n, a.face, d.order!.length))
        return false;
      if (d.order!.some((id) => !d.hands?.[id]?.hash && !t.seats?.[id]?.away)) return false;
      d.bid = { n: a.n, face: a.face, by: me };
      if (a.face === 1) d.pure = true;
      passTurn(t);
      return true;
    }
    case "dice.skip":
      if (!d.typed || d.phase !== "bid" || !d.turn || !t.seats?.[d.turn]?.away) return false;
      {
        const at = d.order!.indexOf(d.turn);
        const next = [...d.order!.slice(at + 1), ...d.order!.slice(0, at)].find(
          (id) => id !== d.bid?.by && !t.seats?.[id]?.away,
        );
        if (next) d.turn = next;
        // Nobody is left to answer the call.
        else t.dice = { phase: "idle", round: d.round };
      }
      return true;
    case "dice.open":
      if (d.phase !== "bid" || d.round !== a.round || !d.order?.includes(me)) return false;
      if (d.typed) {
        if (!d.bid || d.bid.by === me || d.bid.n !== a.n || d.bid.face !== a.face) return false;
      } else if (d.order.some((id) => !d.hands?.[id]?.hash && !t.seats?.[id]?.away)) return false;
      d.phase = "reveal";
      d.openedBy = me;
      d.openedAt = now;
      for (const id of d.order)
        if (!d.hands?.[id]?.hash) d.hands = { ...d.hands, [id]: { missing: true } };
      return true;
    case "dice.reveal": {
      const hand = d.hands?.[me];
      if (d.phase !== "reveal" || d.round !== a.round || !hand?.hash || hand.dice) return false;
      if (!validDice(a.dice) || seal(a.dice.join(""), a.salt) !== hand.hash) return false;
      hand.dice = a.dice;
      settleDice(t);
      return true;
    }
    case "dice.giveUpWaiting":
      if (d.phase !== "reveal" || now < (d.openedAt ?? 0) + REVEAL_WAIT_MS) return false;
      for (const hand of Object.values(d.hands ?? {})) if (!hand.dice) hand.missing = true;
      settleDice(t);
      return true;

    case "king.take":
      if ((k.phase !== "idle" && k.phase !== "done") || holds(t, a.role)) return false;
      if (roleOf(k, me)) delete k[roleOf(k, me)!];
      k[a.role] = me;
      if (k.bets) delete k.bets[me];
      stopDuelKeepingBets(t);
      return true;
    case "king.stand": {
      const role = roleOf(k, me);
      if (!role || (k.phase !== "idle" && k.phase !== "done")) return false;
      delete k[role];
      stopDuel(t);
      return true;
    }
    case "king.start": {
      if (!roleOf(k, me) || !holds(t, "king") || !holds(t, "joker")) return false;
      if (k.phase !== "idle" && k.phase !== "done") return false;
      // A rematch swaps the sides, as the old game did.
      const again = k.phase === "done";
      t.king = {
        phase: "play",
        round: k.round + 1,
        turn: 1,
        king: again ? k.joker : k.king,
        joker: again ? k.king : k.joker,
        ...(!again && k.bets && { bets: k.bets }),
      };
      return true;
    }
    case "king.bet": {
      if (!betsOpen(k) || roleOf(k, me)) return false;
      if (k.bets?.[me] === a.on) {
        delete k.bets[me];
        return true;
      }
      if (seat.chips < (a.on === "king" ? KING_STAKE : JOKER_STAKE)) return false;
      k.bets = { ...k.bets, [me]: a.on };
      return true;
    }
    case "king.seal":
      if (k.phase !== "play" || k.round !== a.round || k.turn !== a.turn) return false;
      if (!roleOf(k, me) || k.sealed?.[me]) return false;
      k.sealed = { ...k.sealed, [me]: a.hash };
      if (k.sealed[k.king!] && k.sealed[k.joker!]) k.phase = "show";
      return true;
    case "king.show": {
      const role = roleOf(k, me);
      if (k.phase !== "show" || k.round !== a.round || k.turn !== a.turn) return false;
      if (!role || k.shown?.[me] || !kingHand(k, role).includes(a.card)) return false;
      if (seal(a.card, a.salt) !== k.sealed?.[me]) return false;
      k.shown = { ...k.shown, [me]: a.card };
      const king = k.shown[k.king!];
      const joker = k.shown[k.joker!];
      if (!king || !joker) return true;
      k.past = [...(k.past ?? []), king + joker];
      delete k.sealed;
      delete k.shown;
      const won = duel(king, joker);
      if (won) settleDuel(t, won);
      else {
        k.turn = (k.turn ?? 1) + 1;
        k.phase = "play";
      }
      return true;
    }
    case "king.callOff": {
      if (k.phase !== "play" && k.phase !== "show") return false;
      const gone = !holds(t, "king") || !holds(t, "joker");
      if (!gone && !roleOf(k, me)) return false;
      if (!holds(t, "king")) delete k.king;
      if (!holds(t, "joker")) delete k.joker;
      stopDuel(t);
      return true;
    }

    case "roulette.bet": {
      if (r.phase !== "bet" || seat.chips < 1) return false;
      const mine = r.bets?.[me];
      const most = Math.min(MAX_ROULETTE_BET, seat.chips);
      const chips = mine?.on === a.on ? mine.chips + 1 : Math.min(mine?.chips ?? 1, most);
      if (chips > most) return false;
      r.bets = { ...r.bets, [me]: { on: a.on, chips } };
      return true;
    }
    case "roulette.clear":
      if (r.phase !== "bet" || !r.bets?.[me]) return false;
      delete r.bets[me];
      return true;
    case "roulette.spin":
      if (r.phase !== "bet" || !Object.keys(r.bets ?? {}).length) return false;
      if (!Number.isInteger(a.n) || a.n < 0 || a.n > 36) return false;
      r.phase = "spin";
      r.n = a.n;
      r.at = now;
      return true;
    case "roulette.settle":
      if (r.phase !== "spin" || now < (r.at ?? 0) + SPIN_MS) return false;
      settleSpin(t);
      return true;
    case "roulette.next":
      if (r.phase !== "done") return false;
      t.roulette = { phase: "bet", round: r.round + 1 };
      return true;
  }
}

function stopDuelKeepingBets(t: Table) {
  const bets = t.king.phase === "idle" ? t.king.bets : undefined;
  stopDuel(t);
  if (bets) t.king.bets = bets;
}

/** Gives up the chair. Whatever is already locked in still plays out and is paid. */
function leave(t: Table, id: string) {
  const { king: k, roulette: r } = t;
  const role = roleOf(k, id);
  if (k.phase === "idle" || k.phase === "done") {
    if (role) delete k[role];
    if (k.phase === "idle" && k.bets) delete k.bets[id];
    if (role) stopDuel(t);
  }
  if (r.phase === "bet" && r.bets) delete r.bets[id];
  t.seats![id].away = true;
  t.seats![id].left = true;
}

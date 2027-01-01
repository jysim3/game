import { useCallback, useEffect, useState } from "react";
import { apply, newTable, seal, seated, type Action, type KCard, type Table } from "./logic";

export type Store = {
  /** Server time, so every phone agrees when a spin ends. */
  now: () => number;
  watch: (code: string, cb: (t: Table | null) => void) => () => void;
  change: (code: string, fn: (t: Table | null) => Table | null) => Promise<void>;
  list: () => Promise<Record<string, Table>>;
  /** Says this page is here until it closes, and reports everybody who is. */
  presence: (code: string, id: string, cb: (here: Set<string>) => void) => () => void;
};

export const isLocal = import.meta.env.MODE !== "production";
export const store: Store = isLocal
  ? (await import("./local")).localStore
  : (await import("./firebase")).firebaseStore;

// Who I am, remembered on this phone. In local mode every tab is another player.
// The preview shows four players in one tab, told apart by ?p=.
const memory = isLocal ? sessionStorage : localStorage;
const ns = `rooms${(isLocal && new URLSearchParams(window.location.search).get("p")) || ""}`;
const random = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
export const me: string = memory.getItem(`${ns}:id`) ?? random(10);
memory.setItem(`${ns}:id`, me);
export const savedName = () => memory.getItem(`${ns}:name`) ?? "";
export const saveName = (name: string) => memory.setItem(`${ns}:name`, name);

/**
 * A secret stays on this phone; the table only sees its seal until the round opens. It is
 * filed under that seal, so whichever one the table accepted can always be shown.
 */
type Secret<T> = { value: T; salt: string; at: number };
const DAY_MS = 86_400_000;
for (const k of Object.keys(memory))
  if (k.startsWith(`${ns}:secret:`) && Date.now() - JSON.parse(memory.getItem(k)!).at > DAY_MS) memory.removeItem(k);
export const keepSecret = <T extends KCard | number[]>(value: T) => {
  const salt = random(16);
  const hash = seal(Array.isArray(value) ? value.join("") : value, salt);
  memory.setItem(`${ns}:secret:${hash}`, JSON.stringify({ value, salt, at: Date.now() }));
  return hash;
};
export const readSecret = <T>(hash?: string) =>
  hash ? (JSON.parse(memory.getItem(`${ns}:secret:${hash}`) ?? "null") as Secret<T> | null) : null;

export const rollDice = () =>
  Array.from({ length: 5 }, () => Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * 6) + 1);

const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
export const openTable = async () => {
  for (;;) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => LETTERS[b % 20]).join("");
    let mine = false;
    await store.change(code, (t) => {
      mine = !t;
      return t ?? newTable(store.now());
    });
    if (mine) return code;
  }
};

export type Send = (a: Action) => void;
export function useTable(code: string) {
  // undefined: still loading. null: there is no such table.
  const [table, setTable] = useState<Table | null>();
  useEffect(() => store.watch(code, (t) => setTable(t?.gameId === "table" ? t : null)), [code]);
  const [failed, setFailed] = useState(false);
  const send = useCallback<Send>(
    (a) =>
      void store
        .change(code, (t) => (t?.gameId === "table" ? apply(t, me, a, store.now()) : t))
        .then(() => setFailed(false), () => setFailed(true)),
    [code],
  );

  // The phones that are here keep everybody's "away" right. A short wait forgives a blip.
  const [here, setHere] = useState<Set<string>>();
  useEffect(() => store.presence(code, me, setHere), [code]);
  const wrong = table && here?.has(me)
    ? seated(table).filter((s) => here.has(s.id) === !!s.away).map((s) => `${s.id}:${s.away ? "back" : "gone"}`).join()
    : "";
  useEffect(() => {
    if (!wrong) return;
    const timer = setTimeout(() => {
      for (const [id, now] of wrong.split(",").map((w) => w.split(":"))) send({ t: "away", id, away: now === "gone" });
    }, 1500);
    return () => clearTimeout(timer);
  }, [wrong, send]);
  return { table, send, failed };
}

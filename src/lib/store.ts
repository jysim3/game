import { useCallback, useEffect, useState } from "react";
import { apply, newTable, seal, type Action, type KCard, type Table } from "./logic";

export type Store = {
  /** Server time, so every phone agrees when a spin ends. */
  now: () => number;
  watch: (code: string, cb: (t: Table | null) => void) => () => void;
  change: (code: string, fn: (t: Table | null) => Table | null) => Promise<void>;
  list: () => Promise<Record<string, Table>>;
  /** Marks the seat away when this phone drops, and calls `back` whenever it is connected. */
  presence: (code: string, id: string, back: () => void) => () => void;
};

export const isLocal = import.meta.env.MODE !== "production";
export const store: Store = isLocal
  ? (await import("./local")).localStore
  : (await import("./firebase")).firebaseStore;

// Who I am, remembered on this phone. In local mode every tab is another player.
const memory = isLocal ? sessionStorage : localStorage;
const random = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
export const me: string = memory.getItem("rooms:id") ?? random(10);
memory.setItem("rooms:id", me);
export const savedName = () => memory.getItem("rooms:name") ?? "";
export const saveName = (name: string) => memory.setItem("rooms:name", name);

/** A secret stays on this phone; the table only sees its seal until the round opens. */
type Secret<T> = { value: T; salt: string };
export const keepSecret = <T extends KCard | number[]>(key: string, value: T) => {
  const salt = random(16);
  memory.setItem(`rooms:secret:${key}`, JSON.stringify({ value, salt }));
  return seal(Array.isArray(value) ? value.join("") : value, salt);
};
export const readSecret = <T>(key: string) =>
  JSON.parse(memory.getItem(`rooms:secret:${key}`) ?? "null") as Secret<T> | null;
export const forgetOldSecrets = (code: string, keep: string[]) => {
  for (const k of Object.keys(memory))
    if (k.startsWith(`rooms:secret:${code}:`) && !keep.some((p) => k.startsWith(`rooms:secret:${p}`)))
      memory.removeItem(k);
};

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
  const send = useCallback<Send>(
    (a) => void store.change(code, (t) => (t?.gameId === "table" ? apply(t, me, a, store.now()) : t)),
    [code],
  );
  return { table, send };
}

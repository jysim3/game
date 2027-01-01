import type { Table } from "./logic";
import type { Store } from "./store";

// Tables kept in this browser only, shared between its tabs. `npm run dev` and the
// browser test use it, so neither can ever touch the live database.
const key = (code: string) => `table:${code}`;
const read = (code: string) => JSON.parse(localStorage.getItem(key(code)) ?? "null") as Table | null;
const local = new EventTarget();

export const localStore: Store = {
  now: () => Date.now(),
  watch: (code, cb) => {
    const tell = () => cb(read(code));
    const other = (e: StorageEvent) => e.key === key(code) && tell();
    local.addEventListener(code, tell);
    window.addEventListener("storage", other);
    tell();
    return () => {
      local.removeEventListener(code, tell);
      window.removeEventListener("storage", other);
    };
  },
  change: (code, fn) =>
    navigator.locks.request(key(code), () => {
      const next = fn(read(code));
      if (next) localStorage.setItem(key(code), JSON.stringify(next));
      local.dispatchEvent(new Event(code));
    }),
  list: async () =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter((k) => k.startsWith("table:"))
        .map((k) => [k.slice(6), read(k.slice(6))!]),
    ),
  // A lock is let go the moment its tab closes, which is exactly what "here" means.
  presence: (code, id, cb) => {
    const prefix = `here:${code}:`;
    let leave = () => {};
    let closed = false;
    void navigator.locks.request(prefix + id, { mode: "shared" }, () => new Promise<void>((done) => (closed ? done() : (leave = done))));
    const look = async () => {
      const { held = [] } = await navigator.locks.query();
      cb(new Set(held.flatMap((l) => (l.name?.startsWith(prefix) ? [l.name.slice(prefix.length)] : []))));
    };
    const timer = setInterval(look, 500);
    return () => {
      clearInterval(timer);
      closed = true;
      leave();
    };
  },
};

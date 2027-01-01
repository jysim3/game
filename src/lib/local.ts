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
  presence: (_code, _id, back) => {
    back();
    return () => {};
  },
};

import { getAnalytics } from "firebase/analytics";
import { initializeApp } from "firebase/app";
import {
  get,
  getDatabase,
  limitToLast,
  onDisconnect,
  onValue,
  push,
  orderByChild,
  query,
  ref,
  remove,
  runTransaction,
  set,
} from "firebase/database";
import type { Store } from "./store";
import type { Table } from "./logic";

const app = initializeApp({
  apiKey: "AIzaSyDxOgOeHFVzZAFt6USqyiZOsjwdWVDSxI4",
  authDomain: "jysim3-1.firebaseapp.com",
  projectId: "jysim3-1",
  storageBucket: "jysim3-1.firebasestorage.app",
  messagingSenderId: "364146645897",
  appId: "1:364146645897:web:a5348ebbb6a2dafb08df58",
  measurementId: "G-NGZG40LQ7Q",
  databaseURL: "https://jysim3-1-default-rtdb.asia-southeast1.firebasedatabase.app/",
});
if (window.location.hostname === "jysim3.com") getAnalytics(app);
const db = getDatabase(app);

let skew = 0;
onValue(ref(db, ".info/serverTimeOffset"), (s) => void (skew = s.val() ?? 0));

export const firebaseStore: Store = {
  now: () => Date.now() + skew,
  watch: (code, cb) => onValue(ref(db, `room/${code}`), (s) => cb(s.val() as Table | null)),
  change: async (code, fn) => {
    // The first try may run on an empty cache: returning null makes the server send the real value.
    await runTransaction(ref(db, `room/${code}`), (v: Table | null) => fn(v) ?? null);
  },
  list: async () => {
    const s = await get(query(ref(db, "room"), orderByChild("lastUpdated"), limitToLast(30)));
    return (s.val() ?? {}) as Record<string, Table>;
  },
  // Kept beside the table, not in it: a dropping connection cancels transactions on any
  // path it writes to. One entry per open page, so closing one of two tabs is not leaving.
  presence: (code, id, cb) => {
    const here = ref(db, `room/${code}-here`);
    let page: ReturnType<typeof push> | undefined;
    const stopConnection = onValue(ref(db, ".info/connected"), (s) => {
      if (!s.val()) return;
      if (page) void remove(page);
      const mine = (page = push(ref(db, `room/${code}-here/${id}`)));
      void onDisconnect(mine)
        .remove()
        .then(() => (page === mine ? set(mine, true) : undefined));
    });
    const stopHere = onValue(here, (s) => cb(new Set(Object.keys(s.val() ?? {}))));
    return () => {
      stopConnection();
      stopHere();
      if (!page) return;
      const mine = page;
      page = undefined;
      // Disarm only once the entry is really gone, or a drop in between would leave it behind.
      void remove(mine).then(() => onDisconnect(mine).cancel());
    };
  },
};

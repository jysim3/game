import { useEffect, useState } from "react";
import { seated, type Table } from "../lib/logic";
import { openTable, store } from "../lib/store";
import { Avatar, Die, GAMES, Tile } from "./pieces";
import { Wheel } from "./Wheel";

const RECENT_MS = 1000 * 60 * 60 * 6;

export function Lobby() {
  const [tables, setTables] = useState<[string, Table][]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const load = () =>
      store.list().then(
        (all) =>
          setTables(
            Object.entries(all)
              .filter(([, t]) => t.gameId === "table" && store.now() - t.lastUpdated < RECENT_MS && seated(t).some((s) => !s.away))
              .sort(([, a], [, b]) => b.lastUpdated - a.lastUpdated),
          ),
        () => {},
      );
    void load();
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, []);

  const go = (c: string) => void (window.location.hash = c);
  const open = () => {
    setBusy(true);
    setFailed(false);
    openTable().then(go, () => {
      setBusy(false);
      setFailed(true);
    });
  };

  return (
    <main className="lobby">
      <a className="home" href="/" aria-label="Home">←</a>
      <div className="lobby-felt" aria-hidden="true">
        <Die n={5} size={62} />
        <Wheel size={118} n={32} />
        <Tile card="K" w={54} />
      </div>
      <h1>Game Rooms</h1>
      <button className="btn big" onClick={open} disabled={busy}>
        {busy ? "Opening…" : "Open a table"}
      </button>
      {failed && <p role="alert">No connection. Try again.</p>}
      <form
        className="join"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 4) go(code);
        }}
      >
        <input
          aria-label="Table code"
          placeholder="CODE"
          value={code}
          maxLength={4}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
        />
        <button className="btn quiet" disabled={code.length !== 4}>Join</button>
      </form>
      {tables.length > 0 && (
        <ul className="tables" aria-label="Open tables">
          {tables.map(([id, t]) => (
            <li key={id}>
              <a href={`#${id}`}>
                {GAMES.find((g) => g.id === t.game)?.icon}
                <b>{id}</b>
                <span className="faces" aria-label={seated(t).map((s) => s.name).join(", ")}>
                  {seated(t).map((s) => <Avatar key={s.id} name={s.name} color={s.color} size={28} />)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

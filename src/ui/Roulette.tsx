import { useEffect } from "react";
import { MAX_ROULETTE_BET, SPIN_MS, betPays, betWins, colorOf, pickNumber, seated, type Bet } from "../lib/logic";
import { me, store } from "../lib/store";
import { Chips } from "./pieces";
import type { GameProps } from "./Room";
import { Wheel } from "./Wheel";

// eslint-disable-next-line react-refresh/only-export-components
export const BETS: { on: Bet; label: string; han?: string; short: string; tone: string }[] = [
  { on: "red", label: "Red", han: "红", short: "红", tone: "t-red" },
  { on: "black", label: "Black", han: "黑", short: "黑", tone: "t-black" },
  { on: "odd", label: "Odd", han: "单", short: "单", tone: "t-green" },
  { on: "even", label: "Even", han: "双", short: "双", tone: "t-green" },
  { on: "low", label: "1–18", short: "1–18", tone: "t-green" },
  { on: "high", label: "19–36", short: "19–36", tone: "t-green" },
  { on: "d1", label: "1–12", short: "1–12", tone: "t-gold" },
  { on: "d2", label: "13–24", short: "13–24", tone: "t-gold" },
  { on: "d3", label: "25–36", short: "25–36", tone: "t-gold" },
];

export function RouletteCenter({ t, send }: GameProps) {
  const r = t.roulette;
  // Every phone watches the clock, so the result never waits for the one that pressed Spin.
  useEffect(() => {
    if (r.phase !== "spin") return;
    const timer = setTimeout(() => send({ t: "roulette.settle" }), Math.max(0, r.at! + SPIN_MS - store.now()) + 150);
    return () => clearTimeout(timer);
  }, [r.phase, r.at, send]);
  return (
    <>
      <Wheel size="min(100%, 36dvh)" n={r.n ?? 0} startedAt={r.phase === "spin" ? r.at : undefined} />
      {r.phase === "done" && <span className={`result t-${colorOf(r.n!)}`}>{r.n}</span>}
    </>
  );
}

export function RouletteTray({ t, send }: GameProps) {
  const r = t.roulette;
  const mine = r.bets?.[me];
  const chips = t.seats?.[me]?.chips ?? 0;
  if (r.phase === "done")
    return (
      <>
        <ul className="wins">
          {seated(t).filter((s) => r.bets?.[s.id]).map((s) => {
            const b = r.bets![s.id];
            return <li key={s.id}><b>{s.name}</b><Chips plus n={betWins(b.on, r.n!) ? b.chips * betPays(b.on) : -b.chips} /></li>;
          })}
        </ul>
        <button className="btn" onClick={() => send({ t: "roulette.next" })}>Next spin</button>
      </>
    );
  const betting = r.phase === "bet";
  return (
    <>
      <div className="bets" role="group" aria-label="Bets">
        {BETS.map((b) => {
          const on = mine?.on === b.on;
          return (
            <button key={b.on} className={`${b.tone}${on ? " on" : ""}${b.on.startsWith("d") ? " third" : ""}`} aria-pressed={on} disabled={!betting || chips < 1 || (on && mine.chips >= Math.min(MAX_ROULETTE_BET, chips))} onClick={() => send({ t: "roulette.bet", on: b.on })}>
              {b.label}{b.han && <span lang="zh"> {b.han}</span>}
              {on && <Chips n={mine.chips} />}
            </button>
          );
        })}
      </div>
      {betting && (
        <div className="row">
          <button className="btn" disabled={!Object.keys(r.bets ?? {}).length} onClick={() => send({ t: "roulette.spin", n: pickNumber(Math.random()) })}>Spin</button>
          {mine && <button className="btn quiet" onClick={() => send({ t: "roulette.clear" })}>Clear</button>}
        </div>
      )}
    </>
  );
}

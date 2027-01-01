import { useEffect, useState } from "react";
import { DICE_FIXER, DICE_STAKE, REVEAL_WAIT_MS, abandoned, canCall, canReroll, handCount, present } from "../lib/logic";
import { keepSecret, me, readSecret, rollDice, store } from "../lib/store";
import { Chips, Die } from "./pieces";
import type { GameProps } from "./Room";

export function DiceCenter({ t }: GameProps) {
  const d = t.dice;
  const name = (id?: string) => (id && t.seats?.[id]?.name) || "—";
  if (d.phase === "idle") return <div className="idle-dice"><Die n={1} size={54} /><Die n={4} size={54} /><Die n={6} size={54} /></div>;
  const bid = d.bid && (
    <div className="bid">
      <span>{d.bid.n}</span><i>×</i><Die n={d.bid.face} size={d.phase === "bid" ? 64 : 40} />
    </div>
  );
  if (d.phase === "bid")
    return (
      <>
        {bid ?? <div className="idle-dice"><Die n={1} size={54} hidden /><Die n={1} size={54} hidden /><Die n={1} size={54} hidden /></div>}
        {d.pure && <span className="tag">1 is not wild</span>}
      </>
    );
  if (!d.typed) return <SpokenCount t={t} />;
  const face = d.bid!.face;
  return (
    <>
      <div className="verdict">
        {bid}
        {d.phase === "done" && <span className={`count ${d.winner === d.bid!.by ? "held" : "bust"}`}>{d.count}<span className="sr"> counted</span></span>}
      </div>
      <ul className="hands">
        {d.order!.filter((id) => d.hands?.[id]).map((id) => {
          const h = d.hands![id];
          return (
            <li key={id}>
              <b>{name(id)}</b>
              <span className="row">
                {h.dice
                  ? h.dice.map((n, i) => <Die key={i} n={n} size={22} dim={n !== face && !(n === 1 && !d.pure)} />)
                  : Array.from({ length: 5 }, (_, i) => <Die key={i} n={1} size={22} hidden dim={h.missing} />)}
              </span>
              <em>{h.dice ? handCount(h.dice, face, !!d.pure) : ""}</em>
            </li>
          );
        })}
      </ul>
      {d.phase === "done" && (
        <div className="payout">{name(d.loser)} <span aria-label="pays">→</span> {name(d.winner)} <Chips n={d.paid ?? 0} /></div>
      )}
    </>
  );
}

const Wild = ({ round, pure, send }: { round: number; pure: boolean; send: GameProps["send"] }) => (
  <button className="btn small quiet" aria-pressed={!pure} onClick={() => send({ t: "dice.pure", round, pure: !pure })}>
    <Die n={1} size={22} /> {pure ? "not wild" : "wild"}
  </button>
);

/** Nobody told the table the call, so it counts every face. Tapping one picks its dice out. */
function SpokenCount({ t }: { t: GameProps["t"] }) {
  const d = t.dice;
  const [face, setFace] = useState<number>();
  const hands = Object.values(d.hands ?? {});
  return (
    <>
      <div className="totals" role="group" aria-label="Count of each face">
        {[1, 2, 3, 4, 5, 6].map((f) => (
          <button key={f} className={f === face ? "on" : ""} aria-pressed={f === face} onClick={() => setFace(f === face ? undefined : f)}>
            <Die n={f} size={26} />
            <b>{d.phase === "done" ? hands.reduce((sum, h) => sum + (h.dice ? handCount(h.dice, f, !!d.pure) : 0), 0) : "–"}</b>
          </button>
        ))}
      </div>
      <ul className="hands">
        {d.order!.filter((id) => d.hands?.[id]).map((id) => {
          const h = d.hands![id];
          return (
            <li key={id} className={d.loser === id ? "loser" : ""}>
              <b>{t.seats?.[id]?.name}</b>
              <span className="row">
                {h.dice
                  ? h.dice.map((n, i) => <Die key={i} n={n} size={22} dim={!!face && n !== face && !(n === 1 && !d.pure)} />)
                  : Array.from({ length: 5 }, (_, i) => <Die key={i} n={1} size={22} hidden dim={h.missing} />)}
              </span>
              <em>{d.loser === id ? `−${d.paid ?? 0}` : face && h.dice ? handCount(h.dice, face, !!d.pure) : ""}</em>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function DiceTray({ t, send }: GameProps) {
  const d = t.dice;
  const playing = !!d.order?.includes(me);
  const sealed = d.hands?.[me]?.hash;
  const [covered, setCovered] = useState(false);
  const dice = playing ? readSecret<number[]>(sealed)?.value : undefined;

  const hold = (next: number[]) => send({ t: "dice.seal", round: d.round, hash: keepSecret(next) });

  // Each phone rolls for itself and tells the table only the seal.
  useEffect(() => {
    if (d.phase !== "bid" || !playing || sealed) return;
    send({ t: "dice.seal", round: d.round, hash: keepSecret(rollDice()) });
    setCovered(false);
  }, [d.phase, d.round, playing, sealed, send]);

  const shown = !!d.hands?.[me]?.dice;
  useEffect(() => {
    if (d.phase !== "reveal" || !sealed || shown) return;
    const mine = readSecret<number[]>(sealed);
    if (mine) send({ t: "dice.reveal", round: d.round, dice: mine.value, salt: mine.salt });
  }, [d.phase, d.round, sealed, shown, send]);

  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (d.phase !== "reveal") return;
    const timer = setTimeout(() => setLate(true), (d.openedAt ?? 0) + REVEAL_WAIT_MS + 300 - store.now());
    return () => clearTimeout(timer);
  }, [d.phase, d.openedAt]);

  if (d.phase === "idle" || d.phase === "done" || abandoned(t)) {
    const lost = d.loser === me;
    return (
      <>
        {d.phase === "done" && !d.typed && (
          <div className="row">
            <Wild round={d.round} pure={!!d.pure} send={send} />
            {playing && (!d.loser || lost) && (
              <button className={lost ? "btn small" : "btn small quiet"} aria-pressed={lost} disabled={d.final} onClick={() => send({ t: "dice.lost", round: d.round, lost: !lost })}>I lost <Chips n={-(lost ? (d.paid ?? 0) : Math.min(DICE_STAKE, t.seats?.[me]?.chips ?? 0))} /></button>
            )}
          </div>
        )}
        <button className="btn big" disabled={present(t).length < 2} onClick={() => send({ t: "dice.start" })}>Roll</button>
        <div className="switch" role="group" aria-label="How to call">
          {[false, true].map((typed) => (
            <button key={String(typed)} className={!!t.typed === typed ? "on" : ""} aria-pressed={!!t.typed === typed} onClick={() => send({ t: "dice.typed", typed })}>
              <span aria-hidden="true">{typed ? "👆" : "🗣️"}</span> {typed ? "Tap calls" : "Say calls"}
            </button>
          ))}
        </div>
      </>
    );
  }
  if (d.phase === "reveal")
    return late ? <button className="btn" onClick={() => send({ t: "dice.giveUpWaiting" })}>Count without them</button> : null;

  const turnSeat = d.turn ? t.seats?.[d.turn] : undefined;
  const fixer = t.seats?.[me]?.name === DICE_FIXER;
  return (
    <>
      {playing && dice && (
        <div className="row hand">
          {dice.map((n, i) => (
            <span key={i} onClick={fixer && !covered ? () => hold(dice.map((x, j) => (j === i ? (x % 6) + 1 : x))) : undefined}>
              <Die n={n} size={48} hidden={covered} />
            </span>
          ))}
          <button className="icon" onClick={() => setCovered(!covered)} aria-label={covered ? "Show my dice" : "Cover my dice"} aria-pressed={covered}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{!covered && <path d="M4 20 20 4" />}
            </svg>
          </button>
        </div>
      )}
      {playing && dice && canReroll(dice) && <button className="btn small" onClick={() => hold(rollDice())}>All different: roll again</button>}
      {!d.typed && playing && (
        <button className="btn danger" disabled={!d.order!.every((id) => d.hands?.[id]?.hash || t.seats?.[id]?.away)} onClick={() => send({ t: "dice.open", round: d.round, n: 0, face: 0 })}>Open</button>
      )}
      {d.typed && d.turn === me && d.bid?.by !== me && <Caller key={`${d.round}-${d.bid?.n}-${d.bid?.face}`} t={t} send={send} />}
      {playing && d.turn !== me && d.bid && d.bid.by !== me && <button className="btn danger" onClick={() => send({ t: "dice.open", round: d.round, n: d.bid!.n, face: d.bid!.face })}>Open</button>}
      {d.typed && turnSeat?.away && <button className="btn small" onClick={() => send({ t: "dice.skip" })}>Skip {turnSeat.name}</button>}
    </>
  );
}

function Caller({ t, send }: Pick<GameProps, "t" | "send">) {
  const { bid, order = [], hands } = t.dice;
  const players = order.length;
  const [face, setFace] = useState(bid ? bid.face : 6);
  const [n, setN] = useState(bid ? bid.n + 1 : players);
  const lowest = Array.from({ length: players * 6 }, (_, i) => i + 1).find((x) => canCall(bid, x, face, players)) ?? Infinity;
  const amount = Math.max(n, lowest);
  const ready = order.every((id) => hands?.[id]?.hash || t.seats?.[id]?.away);
  return (
    <div className="caller">
      <div className="row faces" role="group" aria-label="Face">
        {[2, 3, 4, 5, 6, 1].map((f) => (
          <button key={f} className={f === face ? "pick on" : "pick"} aria-pressed={f === face} onClick={() => setFace(f)}><Die n={f} size={34} /></button>
        ))}
      </div>
      <div className="row">
        <div className="stepper">
          <button onClick={() => setN(amount - 1)} disabled={amount <= lowest} aria-label="Fewer">−</button>
          <output>{Number.isFinite(amount) ? amount : "–"}</output>
          <button onClick={() => setN(amount + 1)} disabled={amount >= players * 6} aria-label="More">+</button>
        </div>
        <button className="btn" disabled={!ready || !canCall(bid, amount, face, players)} onClick={() => send({ t: "dice.bid", n: amount, face })}>Call</button>
        {bid && <button className="btn danger" onClick={() => send({ t: "dice.open", round: t.dice.round, n: bid.n, face: bid.face })}>Open</button>}
      </div>
    </div>
  );
}

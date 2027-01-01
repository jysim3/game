import { useEffect, useState } from "react";
import { JOKER_STAKE, KING_STAKE, REVEAL_WAIT_MS, betsOpen, holds, kingHand, type KCard, type Role } from "../lib/logic";
import { keepSecret, me, readSecret } from "../lib/store";
import { Chips, Tile } from "./pieces";
import type { GameProps } from "./Room";

const ROLES: Role[] = ["king", "joker"];
const CARD: Record<Role, KCard> = { king: "K", joker: "J" };

export function KingCenter({ t }: GameProps) {
  const k = t.king;
  const last = k.past?.[k.past.length - 1];
  const ended = k.phase === "done";
  const earlier = ended ? k.past?.slice(0, -1) : k.past;
  return (
    <div className="duel">
      {ROLES.map((role, i) => {
        const id = k[role];
        const sealed = id ? k.sealed?.[id] : undefined;
        const running = k.phase === "play" || k.phase === "show";
        return (
          <div key={role} className={`side${ended ? (k.won === role ? " won" : " lost") : ""}`}>
            <b>{(id && t.seats?.[id]?.name) || "?"}</b>
            {ended ? (
              <span className="flip"><Tile card={last![i] as KCard} w={74} /></span>
            ) : running ? (
              sealed ? <Tile w={74} /> : <span className="slot" role="img" aria-label="choosing" />
            ) : (
              <span className={id ? "" : "ghost"}><Tile card={CARD[role]} w={74} /></span>
            )}
            <span className="row past">{earlier?.map((p, j) => <Tile key={j} card={p[i] as KCard} w={20} />)}</span>
            {ended && k.won === role && <Chips plus n={k.paid ?? 0} />}
          </div>
        );
      })}
    </div>
  );
}

export function KingTray({ t, send }: GameProps) {
  const k = t.king;
  const role = ROLES.find((r) => k[r] === me);
  const [picked, setPicked] = useState<number>();
  const sealed = k.sealed?.[me];
  const shown = !!k.shown?.[me];
  useEffect(() => setPicked(undefined), [k.round, k.turn]);
  useEffect(() => {
    if (k.phase !== "show" || !role || shown) return;
    const mine = readSecret<KCard>(sealed);
    if (mine) send({ t: "king.show", round: k.round, turn: k.turn!, card: mine.value, salt: mine.salt });
  }, [k.phase, k.round, k.turn, role, shown, sealed, send]);

  // A tile that will not turn over (a closed tab, a cleared browser) must not hold the table.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    setStuck(false);
    if (k.phase !== "show") return;
    const timer = setTimeout(() => setStuck(true), REVEAL_WAIT_MS);
    return () => clearTimeout(timer);
  }, [k.phase, k.round, k.turn]);

  const idle = k.phase === "idle" || k.phase === "done";
  const gone = !idle && (ROLES.some((r) => !holds(t, r)) || (stuck && !!role));
  const callOff = gone && <button className="btn small quiet" onClick={() => send({ t: "king.callOff" })}>Call off the duel</button>;

  if (role && !idle) {
    const hand = kingHand(k, role);
    const chosen = sealed ? readSecret<KCard>(sealed)?.value : undefined;
    const up = chosen ? hand.indexOf(chosen) : picked;
    return (
      <>
        <div className="row hand tiles">
          {hand.map((c, i) => (
            <button key={i} className={up === i ? "lift" : ""} aria-pressed={up === i} disabled={!!sealed} onClick={() => setPicked(i)}><Tile card={c} w={54} /></button>
          ))}
        </div>
        {!sealed && (
          <button
            className="btn"
            disabled={picked === undefined || !hand[picked]}
            onClick={() => send({ t: "king.seal", round: k.round, turn: k.turn!, hash: keepSecret(hand[picked!]) })}
          >
            Play tile
          </button>
        )}
        {callOff}
      </>
    );
  }

  const open = ROLES.filter((r) => !holds(t, r));
  return (
    <>
      {idle && open.length > 0 && (
        <div className="row choices">
          {open.map((r) => (
            <button key={r} className="choice" onClick={() => send({ t: "king.take", role: r })}>
              <Tile card={CARD[r]} w={34} /><span>{r === "king" ? "Be King" : "Be Joker"}</span>
            </button>
          ))}
        </div>
      )}
      {idle && role && (
        <div className="row">
          {!open.length && <button className="btn" onClick={() => send({ t: "king.start" })}>{k.phase === "done" ? "Swap and replay" : "Deal"}</button>}
          <button className="btn quiet" onClick={() => send({ t: "king.stand" })}>Step out</button>
        </div>
      )}
      {!role && betsOpen(k) && (
        <div className="row choices" role="group" aria-label="Bet on the duel">
          {ROLES.map((r) => {
            const risk = r === "king" ? KING_STAKE : JOKER_STAKE;
            const win = r === "king" ? JOKER_STAKE : KING_STAKE;
            return (
              <button key={r} className={k.bets?.[me] === r ? "choice on" : "choice"} aria-pressed={k.bets?.[me] === r} disabled={(t.seats?.[me]?.chips ?? 0) < risk} onClick={() => send({ t: "king.bet", on: r })}>
                <Tile card={CARD[r]} w={34} />
                <span>Bet <Chips n={risk} /><br />Win <Chips n={win} /></span>
              </button>
            );
          })}
        </div>
      )}
      {callOff}
    </>
  );
}

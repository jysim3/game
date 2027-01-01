import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SPIN_MS, betsOpen, midRound, present, resting, roundKey, seated, type GameId, type Table } from "../lib/logic";
import { me, savedName, saveName, store, useTable, type Send } from "../lib/store";
import { DiceCenter, DiceTray } from "./Dice";
import { KingCenter, KingTray } from "./King";
import { Avatar, Chips, Die, GAMES } from "./pieces";
import { BETS, RouletteCenter, RouletteTray } from "./Roulette";

export type GameProps = { t: Table; send: Send; code: string };

export function Room({ code }: { code: string }) {
  const { table: t, send, failed } = useTable(code);
  const [name, setName] = useState(savedName);
  const [sheet, setSheet] = useState(false);
  const [ending, setEnding] = useState<{ game: GameId; round: string }>();
  const mySeat = t?.seats?.[me]?.left ? undefined : t?.seats?.[me];
  const sitting = !!mySeat;
  const loaded = !!t;

  // A name we already know sits straight down, unless every seat is taken.
  const tried = useRef(false);
  useEffect(() => {
    if (!loaded || tried.current) return;
    tried.current = true;
    if (savedName()) send({ t: "sit", name: savedName() });
  }, [loaded, send]);

  // Every phone watches the clock, so a spin never waits for the one that pressed Spin.
  const spinAt = t?.game === "roulette" && t.roulette.phase === "spin" ? t.roulette.at : undefined;
  useEffect(() => {
    if (spinAt === undefined || !sitting) return;
    const timer = setTimeout(() => send({ t: "roulette.settle" }), Math.max(0, spinAt + SPIN_MS - store.now()) + 150);
    return () => clearTimeout(timer);
  }, [spinAt, sitting, send]);

  if (t === undefined) return <main className="blank" aria-busy="true" aria-label="Loading the table" />;
  if (t === null)
    return (
      <main className="blank">
        <h1>No table {code}</h1>
        <a className="btn" href="#">Back to the lobby</a>
      </main>
    );

  const everyone = seated(t);
  const mine = everyone.findIndex((s) => s.id === me);
  // Everybody sees themselves at the bottom, with the others in turn order from the left.
  const others = mine < 0 ? everyone : [...everyone.slice(mine + 1), ...everyone.slice(0, mine)];
  const alone = present(t).length < 2 && resting(t);
  const pick = (game: GameId) => {
    if (game === t.game) return;
    if (midRound(t)) setEnding({ game, round: roundKey(t) });
    else send({ t: "switch", game });
  };
  const props = { t, send, code };
  const Center = { dice: DiceCenter, king: KingCenter, roulette: RouletteCenter }[t.game];
  const Tray = { dice: DiceTray, king: KingTray, roulette: RouletteTray }[t.game];

  return (
    <main className={`room game-${t.game}`}>
      <header className="bar">
        <nav aria-label="Game">
          {GAMES.map((g) => (
            <button key={g.id} className={g.id === t.game ? "tab on" : "tab"} aria-label={g.name} aria-pressed={g.id === t.game} disabled={!sitting} onClick={() => pick(g.id)}>
              {g.icon}
              <span>{g.name}</span>
            </button>
          ))}
        </nav>
        <button className="code" onClick={() => setSheet(true)} aria-label={`Table ${code}, invite or leave`}>{code}</button>
      </header>

      <section className="felt">
        {others.map((s, i) => {
          const k = others.length;
          const deg = k === 1 ? 270 : k === 2 ? 215 + i * 110 : 180 + (i * 180) / (k - 1);
          const a = (deg * Math.PI) / 180;
          const turn = t.game === "dice" && t.dice.phase === "bid" && t.dice.turn === s.id;
          return (
            <div
              key={s.id}
              className={`seat${turn ? " turn" : ""}${s.away ? " away" : ""}`}
              style={{ left: `${50 + 43 * Math.cos(a)}%`, top: `${48 + 42 * Math.sin(a)}%` }}
            >
              <span className="face">
                <Avatar name={s.name} color={s.color} />
                <SeatMark t={t} id={s.id} />
              </span>
              <b>{s.name}</b>
              <Chips n={s.chips} />
              {turn && <span className="sr">, their turn</span>}
              {s.away && <span className="sr">, away</span>}
            </div>
          );
        })}
        <div className="center" aria-live="polite">
          {alone ? <Invite code={code} /> : <Center {...props} />}
        </div>
      </section>

      <section className="tray">
        {!mySeat ? (
          <form
            className="sit"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              saveName(name.trim());
              send({ t: "sit", name });
            }}
          >
            <input aria-label="Your name" placeholder="Your name" value={name} maxLength={14} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
            <button className="btn" disabled={!name.trim()}>Sit down</button>
          </form>
        ) : (
          <>
            <div className="mine">
              <span className="face">
                <Avatar name={mySeat.name} color={mySeat.color} size={34} />
                <SeatMark t={t} id={me} />
              </span>
              <b>{mySeat.name}</b>
              <Chips n={mySeat.chips} />
              {mySeat.chips === 0 && <button className="btn small" onClick={() => send({ t: "topUp" })}>Get 10 more</button>}
            </div>
            {!alone && <Tray {...props} />}
          </>
        )}
      </section>

      {failed && <p className="toast" role="alert">That did not go through. Try again.</p>}
      {sheet && (
        <Sheet onClose={() => setSheet(false)} label={`Table ${code}`}>
          <Invite code={code} />
          <a className="btn quiet" href="#" onClick={() => send({ t: "leave" })}>Leave the table</a>
        </Sheet>
      )}
      {ending && (
        <Sheet onClose={() => setEnding(undefined)} label="End this round?">
          <h2>End this round?</h2>
          <button
            className="btn"
            onClick={() => {
              send({ t: "switch", game: ending.game, ending: ending.round });
              setEnding(undefined);
            }}
          >
            Play {GAMES.find((g) => g.id === ending.game)!.name}
          </button>
          <button className="btn quiet" onClick={() => setEnding(undefined)}>Keep playing</button>
        </Sheet>
      )}
    </main>
  );
}

/** What this player is doing right now, shown on their seat. */
function SeatMark({ t, id }: { t: Table; id: string }) {
  if (t.game === "dice") {
    const { bid, phase, order } = t.dice;
    if (phase === "bid" && bid?.by === id) return <span className="mark">{bid.n}×<Die n={bid.face} size={16} /></span>;
    if (phase === "bid" && !order?.includes(id)) return <span className="mark" role="img" aria-label="next round">⏳</span>;
    return null;
  }
  if (t.game === "king") {
    const k = t.king;
    const side = k.king === id ? "king" : k.joker === id ? "joker" : k.bets?.[id];
    if (!side) return null;
    const bet = k.king !== id && k.joker !== id;
    return (
      <span className={`mark ${bet ? "bet" : ""}`} aria-label={`${bet ? "bets on" : "is"} the ${side}`} role="img">
        <span className={`mini ${side === "king" ? "red" : "green"}`}>{side === "king" ? "王" : "鬼"}</span>
        {k.phase === "play" && k.sealed?.[id] ? "✓" : ""}
        {bet && betsOpen(k) ? "?" : ""}
      </span>
    );
  }
  const bet = t.roulette.bets?.[id];
  if (!bet) return null;
  const b = BETS.find((x) => x.on === bet.on)!;
  return <span className={`mark ${b.tone}`}><Chips n={bet.chips} /> {b.short}</span>;
}

function Invite({ code }: { code: string }) {
  const url = window.location.href;
  const [copied, setCopied] = useState(false);
  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: `Table ${code}`, url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Closing the share sheet is not an error.
    }
  };
  return (
    <div className="invite">
      <span className="qr"><QRCodeSVG value={url} size={148} bgColor="#fbf8ee" fgColor="#17302a" title={`Join table ${code}`} /></span>
      <strong>{code}</strong>
      <button className="btn small" onClick={share}>{copied ? "Copied" : "Share link"}</button>
    </div>
  );
}

function Sheet({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} aria-label={label} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet">{children}</div>
    </dialog>
  );
}

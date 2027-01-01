import type { CSSProperties, ReactNode } from "react";
import type { GameId, KCard } from "../lib/logic";

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

export const Die = ({ n, size = 48, dim, hidden }: { n: number; size?: number; dim?: boolean; hidden?: boolean }) => (
  <svg
    className={dim ? "die dim" : "die"}
    width={size}
    height={size}
    viewBox="0 0 100 100"
    role="img"
    aria-label={hidden ? "covered die" : `die showing ${n}`}
  >
    <rect x="2" y="2" width="96" height="96" rx="20" fill={hidden ? "#2d9a6b" : "#fbf8ee"} stroke={hidden ? "#237a55" : "#d9d2bd"} strokeWidth="3" />
    {!hidden &&
      PIPS[n].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={n === 1 ? 15 : 9.5} fill={n === 1 || n === 4 ? "#c8323a" : "#234f9a"} />
      ))}
  </svg>
);

const FACE: Record<KCard, [string, string, string]> = {
  K: ["王", "red", "King"],
  J: ["鬼", "green", "Joker"],
  N: ["民", "blue", "Commoner"],
};
export const Tile = ({ card, w = 60 }: { card?: KCard; w?: number }) => (
  <span
    className={`tile ${card ? FACE[card][1] : "back"}`}
    style={{ "--w": `${w}px` } as CSSProperties}
    role="img"
    aria-label={card ? FACE[card][2] : "face-down tile"}
  >
    {card && FACE[card][0]}
  </span>
);

export const Chips = ({ n, plus }: { n: number; plus?: boolean }) => (
  <span className="chips">
    <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill="#f3c65b" />
      <circle cx="10" cy="10" r="7" fill="none" stroke="#8a5a00" strokeWidth="2.4" strokeDasharray="3.2 2.3" />
    </svg>
    {plus && n > 0 ? "+" : ""}
    {n}
    <span className="sr"> chips</span>
  </span>
);

export const COLORS = ["#f3c65b", "#f08a8a", "#8cc4f5", "#a5dd9b", "#d3a8f0", "#f5b27a", "#86dcd3", "#f2a3cf"];
export const Avatar = ({ name, color, size = 44 }: { name: string; color: number; size?: number }) => (
  <span className="avatar" style={{ background: COLORS[color], width: size, height: size, fontSize: size * 0.44 }} aria-hidden="true">
    {[...name][0]?.toUpperCase()}
  </span>
);

export const GAMES: { id: GameId; name: string; icon: ReactNode }[] = [
  { id: "dice", name: "Liar's Dice", icon: <Die n={5} size={24} /> },
  { id: "king", name: "King Joker", icon: <span className="mini red">王</span> },
  {
    id: "roulette",
    name: "Roulette",
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#6b4127" />
        <circle cx="12" cy="12" r="7" fill="none" stroke="#c8323a" strokeWidth="5" />
        <circle cx="12" cy="12" r="7" fill="none" stroke="#1b222b" strokeWidth="5" strokeDasharray="3.67" />
        <circle cx="12" cy="12" r="2.4" fill="#f3c65b" />
      </svg>
    ),
  },
];

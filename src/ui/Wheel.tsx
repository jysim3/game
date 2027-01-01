import { useEffect, useRef } from "react";
import { SPIN_MS, WHEEL, colorOf } from "../lib/logic";
import { store } from "../lib/store";

const STEP = 360 / WHEEL.length;
const FILL = { red: "#c8323a", black: "#1b222b", green: "#1d7a51" };
const at = (deg: number, r: number) =>
  `${(200 + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)} ${(200 - r * Math.cos((deg * Math.PI) / 180)).toFixed(1)}`;

/** `n` is the number under the pointer; with `startedAt` the wheel is still spinning towards it. */
export function Wheel({ size, n = 0, startedAt }: { size: number | string; n?: number; startedAt?: number }) {
  const ref = useRef<SVGGElement>(null);
  const rest = -STEP * WHEEL.indexOf(n);

  useEffect(() => {
    if (startedAt === undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const spin = ref.current!.animate(
      [{ transform: "rotate(0deg)" }, { transform: `rotate(${360 * 12 + rest}deg)` }],
      { duration: SPIN_MS, easing: "cubic-bezier(0.07, 0.92, 0.04, 1)", fill: "forwards" },
    );
    // Somebody who joins halfway sees the same wheel as everybody else.
    spin.currentTime = Math.max(0, store.now() - startedAt);
    return () => spin.cancel();
  }, [startedAt, rest]);

  const hide = startedAt !== undefined;
  return (
    <svg className="wheel" style={{ width: size }} viewBox="0 0 400 400" role="img" aria-label={hide ? "Roulette wheel, spinning" : `Roulette wheel on ${n}`}>
      <circle cx="200" cy="200" r="198" fill="#6b4127" />
      <g ref={ref} style={{ transform: `rotate(${hide ? 0 : rest}deg)`, transformOrigin: "200px 200px" }}>
        {WHEEL.map((num, i) => (
          <g key={num}>
            <path
              d={`M200 200L${at(STEP * (i - 0.5), 184)}A184 184 0 0 1 ${at(STEP * (i + 0.5), 184)}Z`}
              fill={FILL[colorOf(num)]}
              stroke="#e8d9a8"
            />
            <text x="200" y="42" transform={`rotate(${STEP * i} 200 200)`} textAnchor="middle" fontSize="17" fill="#fff">{num}</text>
          </g>
        ))}
        <circle cx="200" cy="200" r="118" fill="#8a5734" />
        <path d="M200 110V290M110 200H290" stroke="#6b4127" strokeWidth="10" />
      </g>
      <circle cx="200" cy="200" r="30" fill="#e8c45c" />
      <path d="M186 0H214L200 20Z" fill="#fff" stroke="#1b222b" strokeWidth="3" />
    </svg>
  );
}

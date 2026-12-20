"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/toast";
import { finishRainAction, rainStateAction, rainTapAction } from "@/app/actions/games";
import { newIdempotencyKey } from "@/lib/client/use-action";
import type { RainPublicState } from "@/server/games";

const STARS = Array.from({ length: 40 }, (_, i) => ({ x: (i * 37) % 100, y: (i * 53) % 78, s: i % 3 === 0 ? 2 : 1 }));
// Consecutive drops alternate between two lanes that never overlap.
const LANES = [4, 52];

/**
 * Word Rain. The browser only animates: drops are placed using the server's
 * clock (offset measured on every response), and every tap is judged on the
 * server against answer keys the browser never receives.
 */
export function RainGame({ initial }: { initial: RainPublicState }) {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [bursts, setBursts] = useState<Record<string, number>>({});
  const [pops, setPops] = useState<{ id: string; text: string }[]>([]);
  const [shake, setShake] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  // Server clock minus this device's clock, re-measured on every response.
  const [offset, setOffset] = useState(() => initial.serverNow - Date.now());
  const sentAt = useRef(0);
  const live = useRef<HTMLParagraphElement>(null);
  const announced = useRef(new Set<string>());
  const sessionId = initial.sessionId;

  const apply = useCallback((s: RainPublicState) => {
    const rtt = sentAt.current ? Date.now() - sentAt.current : 0;
    setOffset(s.serverNow + rtt / 2 - Date.now());
    setState(s);
  }, []);

  const refresh = useCallback(async () => {
    sentAt.current = Date.now();
    const r = await rainStateAction({ sessionId }).catch(() => null);
    if (r?.ok) apply(r.data);
  }, [sessionId, apply]);

  // Animation clock.
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      setNow(Date.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const serverNow = now + offset;
  const pendingDrops = state.drops.filter((d) => d.state === "pending");

  // Ask the server when a drop should have landed, when a wave is done, and every few seconds.
  useEffect(() => {
    if (state.status !== "playing") return;
    const landings = pendingDrops.map((d) => d.spawnAt + d.fallMs + 700 - (Date.now() + offset));
    const waveDone = pendingDrops.length === 0;
    const wait = waveDone ? 500 : Math.max(150, Math.min(4000, ...landings));
    const id = setTimeout(() => void refresh(), wait);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reschedule only when the game state changes
  }, [state, refresh]);

  // Game over: record it and show the results.
  useEffect(() => {
    if (state.status !== "over" || finishing) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-way transition when the server says the game is over
    setFinishing(true);
    const t = setTimeout(async () => {
      const r = await finishRainAction({ sessionId }).catch(() => null);
      if (r && !r.ok) toast(r.error, "danger");
      router.replace(`/games/${sessionId}/result`);
    }, 1400);
    return () => clearTimeout(t);
  }, [state.status, finishing, sessionId, router, toast]);

  // Announce new drops for screen readers.
  useEffect(() => {
    for (const d of state.drops) {
      if (d.state === "pending" && serverNow >= d.spawnAt && !announced.current.has(d.id)) {
        announced.current.add(d.id);
        if (live.current) live.current.textContent = `New meaning: ${d.definition}`;
      }
    }
  }, [state.drops, serverNow]);

  const tap = useCallback(
    async (buttonId: string) => {
      if (state.status !== "playing" || pending || serverNow < state.lockedUntil) return;
      setPending(buttonId);
      sentAt.current = Date.now();
      const r = await rainTapAction({ sessionId, buttonId, tapId: newIdempotencyKey() }).catch(() => null);
      setPending(null);
      if (!r || !r.ok) {
        toast(r && !r.ok ? r.error : "Couldn't send your tap. Check your connection.", "danger");
        return;
      }
      apply(r.data.state);
      if (r.data.outcome === "hit" && r.data.dropId) {
        const id = r.data.dropId;
        setBursts((b) => ({ ...b, [id]: Date.now() }));
        setPops((p) => [...p.slice(-3), { id: `${id}-${Date.now()}`, text: `+${r.data.points}` }]);
        if (live.current) live.current.textContent = `Hit! Plus ${r.data.points}.`;
      } else if (r.data.outcome === "wrong") {
        setShake(buttonId);
        setTimeout(() => setShake(null), 400);
        if (live.current) live.current.textContent = "Not that one. Combo lost.";
      }
    },
    [state.status, state.lockedUntil, pending, serverNow, sessionId, apply, toast],
  );

  const visible = useMemo(
    () =>
      state.drops
        .map((d, i) => ({ d, i, p: (serverNow - d.spawnAt) / d.fallMs }))
        .filter(({ d, p }) => p >= 0 && (d.state === "pending" ? p < 1.02 : bursts[d.id] && now - bursts[d.id] < 400)),
    [state.drops, serverNow, now, bursts],
  );

  const firstSpawn = state.drops.length ? Math.min(...state.drops.map((d) => d.spawnAt)) : 0;
  const banner = state.status === "playing" && serverNow < firstSpawn;
  const locked = serverNow < state.lockedUntil;
  const floorPct = Math.round((state.floor / state.floorMax) * 100);
  const cracks = state.floorMax - state.floor;

  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="relative overflow-hidden rounded-[2.2rem] border-[10px] border-[#151515] bg-gradient-to-b from-[#121845] to-[#2b2f66] shadow-card">
        {STARS.map((s, i) => (
          <span key={i} className="absolute rounded-full bg-white/70" style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s }} aria-hidden="true" />
        ))}
        <div className="relative z-10 flex items-center justify-between gap-2 p-3 text-sm font-bold text-white">
          <span className="rounded-full bg-white/10 px-3 py-1.5">🌧️ Wave {state.wave}</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5" role="img" aria-label={`Floor at ${floorPct} percent`}>🧱 Floor {floorPct}%</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5" role="img" aria-label={`Score ${state.score}`}>⭐ {state.score}</span>
        </div>

        <div className="relative h-[22rem]" role="group" aria-label="Falling meanings">
          {visible.map(({ d, i, p }) => (
            <div
              key={d.id}
              className={clsx(
                "absolute w-[44%] rounded-2xl bg-gradient-to-b from-white to-[#e8ecff] px-3 py-2 text-[13px] font-semibold leading-snug text-[#141a3a] shadow-[0_0_18px_rgb(160_180_255/0.35)]",
                d.state === "hit" && "vq-burst",
              )}
              style={{ left: `${LANES[i % LANES.length]}%`, top: `calc(${Math.min(1, p) * 100}% - ${Math.min(1, p) * 4.5}rem)` }}
            >
              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-sm" aria-hidden="true">💧</span>
              {d.definition}
            </div>
          ))}
          {pops.map((p) => (
            <span key={p.id} className="vq-pop absolute right-4 bottom-4 text-xl font-extrabold text-[#fcd34d]" aria-hidden="true">
              {p.text}
            </span>
          ))}
          {banner ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
              <p className="text-4xl font-extrabold">Wave {state.wave}</p>
              <p className="mt-1 text-sm text-white/80">of {state.wavesTotal} · drops fall faster each wave</p>
            </div>
          ) : null}
          {state.status === "over" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 text-white">
              <p className="text-3xl font-extrabold">{state.result === "survived" ? "You survived! 🎉" : "The floor broke! 💥"}</p>
              <p className="mt-1 text-sm">Score {state.score}</p>
            </div>
          ) : null}
          {state.multiplier > 1 && state.status === "playing" ? (
            <span className="absolute top-2 right-3 rounded-full bg-[#fcd34d] px-2.5 py-1 text-xs font-extrabold text-[#3b2a00]">x{state.multiplier} combo</span>
          ) : null}
        </div>

        <div className="relative h-6 bg-[repeating-linear-gradient(90deg,#6b4f3a_0,#6b4f3a_46px,#5a4130_46px,#5a4130_48px)]" aria-hidden="true">
          {Array.from({ length: cracks }, (_, i) => (
            <span key={i} className="absolute top-0 text-base" style={{ left: `${20 + i * 28}%` }}>
              ⚡
            </span>
          ))}
        </div>

        <div className="relative z-10 grid grid-cols-2 gap-2.5 bg-[#161a3d] p-3" role="group" aria-label="Words">
          {state.buttons.map((b) => (
            <button
              key={b.id}
              type="button"
              disabled={state.status !== "playing" || locked || banner}
              onClick={() => void tap(b.id)}
              className={clsx(
                "min-h-14 rounded-2xl bg-[#2d3170] px-2 text-base font-bold text-white transition-colors hover:bg-[#3a3f8a] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93b4ff]",
                pending === b.id && "ring-2 ring-[#fcd34d]",
                shake === b.id && "vq-shake bg-[#7f1d1d]",
              )}
            >
              {b.text}
            </button>
          ))}
        </div>
        {locked ? <p className="absolute right-0 bottom-1 left-0 z-20 text-center text-[11px] font-semibold text-[#fca5a5]">Wrong word – combo lost</p> : null}
      </div>
      <p ref={live} className="sr-only" aria-live="polite" />
      <div className="mt-3 flex items-center justify-between text-sm text-muted">
        <span>
          Hits {state.hits} · Misses {state.misses} of {state.floorMax}
        </span>
        <Button variant="ghost" size="sm" disabled={finishing} onClick={() => void finishRainAction({ sessionId }).then(() => router.replace(`/games/${sessionId}/result`))}>
          Stop
        </Button>
      </div>
    </div>
  );
}

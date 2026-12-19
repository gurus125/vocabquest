"use client";

import type { PublicQuestion } from "@/lib/practice/session-types";
import type { SubmittedAnswer } from "@/lib/practice/types";

/**
 * Offline review (section 11): a pack of review questions is cached in
 * localStorage; answers given offline go to an outbox and are synced to
 * /api/sync, where the server re-grades them (no speed bonus).
 */
const PACK_KEY = "vq-offline-pack-v1";
const OUTBOX_KEY = "vq-outbox-v1";

export interface OfflinePack {
  sessionId: string;
  createdAt: string;
  questions: PublicQuestion[];
  /** Question ids answered on this device (kept after they sync). */
  answered?: string[];
}

export interface OutboxItem {
  sessionId: string;
  questionId: string;
  answer: SubmittedAnswer | null;
  idempotencyKey: string;
  clientResponseMs: number;
  savedAt: string;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function getPack(): OfflinePack | null {
  return read<OfflinePack | null>(PACK_KEY, null);
}
export function savePack(pack: OfflinePack) {
  localStorage.setItem(PACK_KEY, JSON.stringify(pack));
}
export function clearPack() {
  localStorage.removeItem(PACK_KEY);
}

export function getOutbox(): OutboxItem[] {
  return read<OutboxItem[]>(OUTBOX_KEY, []);
}
/** Fired on window whenever the outbox changes (any tab component can listen). */
export const OUTBOX_EVENT = "vq-outbox-changed";
function changed() {
  window.dispatchEvent(new Event(OUTBOX_EVENT));
}

export function addToOutbox(item: OutboxItem) {
  const items = getOutbox().filter((i) => i.questionId !== item.questionId);
  items.push(item);
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  changed();
}

type FlushResult = { synced: number; remaining: number; sessionsCompleted: string[] };
let inflight: Promise<FlushResult> | null = null;

/**
 * Send queued answers; keeps anything the server did not acknowledge.
 * Concurrent callers share one request and get the same result.
 */
export function flushOutbox(): Promise<FlushResult> {
  if (!inflight) inflight = doFlush().finally(() => (inflight = null));
  return inflight;
}

async function doFlush(): Promise<FlushResult> {
  const items = getOutbox();
  if (items.length === 0 || !navigator.onLine) return { synced: 0, remaining: items.length, sessionsCompleted: [] };
  try {
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: items.slice(0, 100) }),
    });
    if (!res.ok) return { synced: 0, remaining: items.length, sessionsCompleted: [] };
    const body = (await res.json()) as { acknowledged: string[]; sessionsCompleted: string[] };
    const ack = new Set(body.acknowledged);
    const remaining = getOutbox().filter((i) => !ack.has(i.idempotencyKey));
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(remaining));
    changed();
    return { synced: ack.size, remaining: remaining.length, sessionsCompleted: body.sessionsCompleted };
  } catch {
    return { synced: 0, remaining: items.length, sessionsCompleted: [] };
  }
}

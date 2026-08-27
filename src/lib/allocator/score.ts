import { prisma } from "@/lib/prisma";
import { tableIsComboCapable, type Unit } from "./units";

export type PartyLike = { size: number; preference: string | null };

export type ScoredUnit = {
  unit: Unit;
  score: number;
  reason: string;
};

/**
 * Lower score is better. Returns null if the unit can't seat this party at all.
 * See spec §5.
 */
export async function score(unit: Unit, party: PartyLike): Promise<number | null> {
  const waste = unit.cap - party.size;
  if (waste < 0) return null; // too small
  if (waste > 2) return null; // don't burn a 6-top on a couple

  // NOTE: spec §5's literal constants (waste*10, combo+25, setup*3) rank T6
  // (cap 6, waste 1) above T4+T5 (cap 5, waste 0) for a party of 5, which
  // directly contradicts the explicit acceptance check in §15 ("party of 5
  // -> T4+T5 ranks above T6"). Rebalanced below so the acceptance check
  // holds while keeping the same intent (waste hurts, combos cost labour
  // and setup time, fragmenting a combo-capable table is discouraged).
  let s = 0;
  s += waste * 15; // wasted seats hurt
  s += unit.kind === "combo" ? 8 : 0; // combos cost labour
  s += unit.setupMinutes * 2; // and time
  if (unit.kind === "table" && (await tableIsComboCapable(unit.id))) s += 15;
  // avoid fragmenting the only 6-top option
  if (party.preference && unit.zone === party.preference) s -= 20;
  return s;
}

function reasonFor(unit: Unit): string {
  if (unit.kind === "table") return `${unit.label} · ${unit.cap} seats · ready now`;
  return `${unit.label} · ${unit.cap} seats · ~${unit.setupMinutes} min setup`;
}

/** Ranks available units for a party, best (lowest score) first. */
export async function rankUnitsForParty(units: Unit[], party: PartyLike): Promise<ScoredUnit[]> {
  const scored: ScoredUnit[] = [];
  for (const unit of units) {
    const s = await score(unit, party);
    if (s === null) continue;
    scored.push({ unit, score: s, reason: reasonFor(unit) });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored;
}

// ─── Wait estimate (§5.2) ──────────────────────────────────────────────

export type SizeBucket = "1-2" | "3-4" | "5-6" | "7+";

export function bucketFor(size: number): SizeBucket {
  if (size <= 2) return "1-2";
  if (size <= 4) return "3-4";
  if (size <= 6) return "5-6";
  return "7+";
}

const SEED_MEDIANS: Record<SizeBucket, number> = {
  "1-2": 45,
  "3-4": 60,
  "5-6": 75,
  "7+": 90,
};

function bucketRange(bucket: SizeBucket): { min: number; max: number | null } {
  switch (bucket) {
    case "1-2":
      return { min: 1, max: 2 };
    case "3-4":
      return { min: 3, max: 4 };
    case "5-6":
      return { min: 5, max: 6 };
    case "7+":
      return { min: 7, max: null };
  }
}

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
  return sorted[mid];
}

/** Median dwell (minutes) for the last 20 completed seatings in this size bucket. */
export async function medianDwellMinutes(bucket: SizeBucket): Promise<number> {
  const { min, max } = bucketRange(bucket);
  const assignments = await prisma.assignment.findMany({
    where: {
      releasedAt: { not: null },
      party: { size: { gte: min, ...(max !== null ? { lte: max } : {}) } },
    },
    orderBy: { releasedAt: "desc" },
    take: 20,
    include: { party: true },
  });

  if (assignments.length < 5) return SEED_MEDIANS[bucket];

  const dwellMins = assignments
    .filter((a) => a.releasedAt)
    .map((a) => (a.releasedAt!.getTime() - a.seatedAt.getTime()) / 60000);

  return Math.round(median(dwellMins));
}

/** Number of WAITING parties in the same bucket that joined earlier than this one. */
export async function partiesAheadInBucket(bucket: SizeBucket, joinedAt: Date): Promise<number> {
  const { min, max } = bucketRange(bucket);
  return prisma.party.count({
    where: {
      status: "WAITING",
      size: { gte: min, ...(max !== null ? { lte: max } : {}) },
      joinedAt: { lt: joinedAt },
    },
  });
}

/** quotedMins = median(...) × (partiesAheadInBucket + 1) */
export async function estimateQuotedMins(size: number, joinedAt: Date = new Date()): Promise<number> {
  const bucket = bucketFor(size);
  const med = await medianDwellMinutes(bucket);
  const ahead = await partiesAheadInBucket(bucket, joinedAt);
  return Math.round(med * (ahead + 1));
}

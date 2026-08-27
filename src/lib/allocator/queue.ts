import { prisma } from "@/lib/prisma";
import { bucketFor, type SizeBucket } from "./score";
import type { Party } from "@/generated/prisma";

export type QueuedParty = Party & {
  waitedMins: number;
  starved: boolean;
  bucket: SizeBucket;
};

const BUCKET_ORDER: SizeBucket[] = ["1-2", "3-4", "5-6", "7+"];

function enrich(parties: Party[]): QueuedParty[] {
  const now = Date.now();
  return parties.map((p) => {
    const waitedMins = (now - p.joinedAt.getTime()) / 60000;
    const starved = waitedMins > 1.5 * p.quotedMins;
    return { ...p, waitedMins: Math.round(waitedMins), starved, bucket: bucketFor(p.size) };
  });
}

/**
 * Orders the waiting list per §5.1:
 *  - Bucket by size (1-2, 3-4, 5-6, 7+), FIFO by joinedAt within a bucket.
 *  - Any party waiting > 1.5x its quoted minutes is pinned to the top of the
 *    whole list (flagged amber) regardless of bucket.
 *
 * NOTIFIED parties are intentionally excluded here — they're no longer
 * competing for a table (one is already held for them), so bucket/fairness
 * ranking doesn't apply. Use getNotifiedParties() for that list.
 */
export async function getOrderedWaitlist(): Promise<QueuedParty[]> {
  const parties = await prisma.party.findMany({
    where: { status: "WAITING" },
    orderBy: { joinedAt: "asc" },
  });

  const enriched = enrich(parties);

  const starvedFirst = enriched
    .filter((p) => p.starved)
    .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());

  const rest = enriched.filter((p) => !p.starved);
  const byBucket = new Map<SizeBucket, QueuedParty[]>();
  for (const bucket of BUCKET_ORDER) byBucket.set(bucket, []);
  for (const p of rest) byBucket.get(p.bucket)!.push(p);
  for (const bucket of BUCKET_ORDER) {
    byBucket.get(bucket)!.sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
  }

  // Interleave buckets round-robin so one bucket doesn't hog the visual order;
  // simplest defensible interpretation of "bucket by size" while keeping the
  // whole list a single ranked queue for the manager panel.
  const bucketed: QueuedParty[] = [];
  let remaining = true;
  const cursors: Record<SizeBucket, number> = { "1-2": 0, "3-4": 0, "5-6": 0, "7+": 0 };
  while (remaining) {
    remaining = false;
    for (const bucket of BUCKET_ORDER) {
      const list = byBucket.get(bucket)!;
      const i = cursors[bucket];
      if (i < list.length) {
        bucketed.push(list[i]);
        cursors[bucket] = i + 1;
        remaining = true;
      }
    }
  }

  return [...starvedFirst, ...bucketed];
}

/**
 * NOTIFIED parties, oldest-notified first — the ones with a table currently
 * HELD for them and a 7-minute grace timer running (§12).
 */
export async function getNotifiedParties(): Promise<QueuedParty[]> {
  const parties = await prisma.party.findMany({
    where: { status: "NOTIFIED" },
    orderBy: { notifiedAt: "asc" },
  });
  return enrich(parties);
}

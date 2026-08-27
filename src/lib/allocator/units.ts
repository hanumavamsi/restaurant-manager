import { prisma } from "@/lib/prisma";
import { getActiveLayoutId } from "@/lib/layout";

export type Unit =
  | { kind: "table"; id: string; label: string; cap: number; setupMinutes: 0; zone: string }
  | { kind: "combo"; id: string; label: string; cap: number; setupMinutes: number; zone: string };

/**
 * Everything downstream (allocator, waitlist, floor view) works with units,
 * never raw tables. A unit is either a single FREE table, or an active combo
 * whose every member table is FREE — scoped to the active layout, since
 * that's the only floor plan actually in play.
 */
export async function getAvailableUnits(): Promise<Unit[]> {
  const layoutId = await getActiveLayoutId();
  const [freeTables, combos] = await Promise.all([
    prisma.table.findMany({ where: { status: "FREE", layoutId } }),
    prisma.combo.findMany({
      where: { layoutId },
      include: { members: { include: { table: true } }, assignments: { where: { releasedAt: null } } },
    }),
  ]);

  const tableUnits: Unit[] = freeTables.map((t) => ({
    kind: "table",
    id: t.id,
    label: t.code,
    cap: t.maxCap,
    setupMinutes: 0,
    zone: t.zone,
  }));

  // A combo unit is offerable when either:
  //  - it's not yet active and every member table is FREE (activating it is implicit on seat), or
  //  - it's already active (members LOCKED) but has no open assignment (nobody seated on it yet).
  const comboUnits: Unit[] = combos
    .filter((c) => {
      if (c.assignments.length > 0) return false; // already seated
      if (c.isActive) return true;
      return c.members.every((m) => m.table.status === "FREE");
    })
    .map((c) => ({
      kind: "combo",
      id: c.id,
      label: c.name,
      cap: c.effectiveCap,
      setupMinutes: c.setupMinutes,
      zone: c.members[0]?.table.zone ?? "Main",
    }));

  return [...tableUnits, ...comboUnits];
}

/** True if this table is a member of any combo (used to penalize fragmenting it). */
export async function tableIsComboCapable(tableId: string): Promise<boolean> {
  const count = await prisma.comboMember.count({ where: { tableId } });
  return count > 0;
}

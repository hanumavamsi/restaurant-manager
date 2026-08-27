import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { zodErrorMessage } from "@/lib/validation";

// GET /api/layouts — list all saved layouts (name, active flag, table count).
export async function GET() {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const layouts = await prisma.layout.findMany({
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { tables: true } } },
  });
  return NextResponse.json({ layouts });
}

const createLayoutSchema = z.object({
  name: z.string().trim().min(1).max(60),
  gridSize: z.number().int().min(10).max(100).optional(),
  // Duplicate an existing layout's tables/combos into the new one instead of
  // starting blank — the common case, since a restaurant's second layout is
  // usually a variant of the first ("Weekend Patio Open"), not a redraw.
  duplicateFromLayoutId: z.string().optional(),
});

// POST /api/layouts — create a new saved layout, blank or duplicated.
export async function POST(req: Request) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const body = await req.json().catch(() => null);
  const parsed = createLayoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodErrorMessage(parsed.error), details: parsed.error.flatten() }, { status: 400 });
  }
  const { name, gridSize, duplicateFromLayoutId } = parsed.data;

  const layout = await prisma.$transaction(async (tx) => {
    const created = await tx.layout.create({
      data: { name, gridSize: gridSize ?? 20, isActive: false },
    });

    if (duplicateFromLayoutId) {
      const source = await tx.table.findMany({ where: { layoutId: duplicateFromLayoutId } });
      const sourceCombos = await tx.combo.findMany({
        where: { layoutId: duplicateFromLayoutId },
        include: { members: true },
      });

      const oldToNewTableId = new Map<string, string>();
      for (const t of source) {
        const copy = await tx.table.create({
          data: {
            layoutId: created.id,
            code: t.code,
            minCap: t.minCap,
            maxCap: t.maxCap,
            zone: t.zone,
            movable: t.movable,
            x: t.x,
            y: t.y,
            width: t.width,
            height: t.height,
            rotation: t.rotation,
            shape: t.shape,
            // Geometry/config only — a fresh layout starts with every table
            // FREE, not whatever OCCUPIED/HELD state the source happened to
            // be in at duplication time.
          },
        });
        oldToNewTableId.set(t.id, copy.id);
      }

      for (const c of sourceCombos) {
        await tx.combo.create({
          data: {
            layoutId: created.id,
            name: c.name,
            effectiveCap: c.effectiveCap,
            setupMinutes: c.setupMinutes,
            members: {
              create: c.members.map((m) => ({ tableId: oldToNewTableId.get(m.tableId)! })),
            },
          },
        });
      }
    }

    return created;
  });

  return NextResponse.json(layout, { status: 201 });
}

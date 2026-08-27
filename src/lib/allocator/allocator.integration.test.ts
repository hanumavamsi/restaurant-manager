// Integration tests against a real (temporary) SQLite DB — the allocator's
// scoring interacts with Prisma mid-calculation (tableIsComboCapable), so a
// unit test with mocks would just re-assert the mock. This exercises the
// exact scenarios from spec §15 "Acceptance checks" that motivated the
// rebalanced constants in score.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const TEST_DB = path.resolve(__dirname, "../../../prisma/test.db");

process.env.DATABASE_URL = `file:${TEST_DB}`;

beforeAll(() => {
  if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  execSync("npx prisma db push --skip-generate", {
    cwd: path.resolve(__dirname, "../../.."),
    env: { ...process.env, DATABASE_URL: `file:${TEST_DB}` },
    stdio: "pipe",
  });
});

// Imported after DATABASE_URL is set so Prisma picks up the test DB.
const { prisma } = await import("@/lib/prisma");

afterAll(async () => {
  await prisma.$disconnect();
  // Windows keeps a lock on the sqlite file briefly after disconnect;
  // ignore cleanup failures rather than fail the suite over a temp file.
  try {
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  } catch {
    // best-effort cleanup
  }
});

const { getAvailableUnits } = await import("./units");
const { rankUnitsForParty } = await import("./score");

async function seedFloor() {
  const layout = await prisma.layout.create({ data: { name: "Test Layout", isActive: true } });
  const layoutId = layout.id;

  const t4 = await prisma.table.create({ data: { layoutId, code: "T4", maxCap: 4, x: 0, y: 0, movable: true } });
  const t5 = await prisma.table.create({ data: { layoutId, code: "T5", maxCap: 2, x: 100, y: 0, movable: true } });
  const t6 = await prisma.table.create({ data: { layoutId, code: "T6", maxCap: 6, x: 200, y: 0, movable: false } });
  const t1 = await prisma.table.create({ data: { layoutId, code: "T1", maxCap: 2, x: 300, y: 0, movable: true } });
  const b1 = await prisma.table.create({ data: { layoutId, code: "B1", maxCap: 4, x: 400, y: 0, movable: false } });

  await prisma.combo.create({
    data: {
      layoutId,
      name: "T4 + T5",
      effectiveCap: 5,
      setupMinutes: 3,
      members: { create: [{ tableId: t4.id }, { tableId: t5.id }] },
    },
  });

  return { layout, t1, t4, t5, t6, b1 };
}

describe("allocator ranking (spec §15 acceptance checks)", () => {
  beforeEach(async () => {
    await prisma.assignment.deleteMany();
    await prisma.comboMember.deleteMany();
    await prisma.combo.deleteMany();
    await prisma.table.deleteMany();
    await prisma.layout.deleteMany();
  });

  it("ranks T4+T5 (cap 5) above T6 (cap 6) for a party of 5", async () => {
    await seedFloor();
    const units = await getAvailableUnits();
    const ranked = await rankUnitsForParty(units, { size: 5, preference: null });

    const combo = ranked.find((r) => r.unit.label === "T4 + T5");
    const t6 = ranked.find((r) => r.unit.label === "T6");
    expect(combo).toBeDefined();
    expect(t6).toBeDefined();
    expect(combo!.score).toBeLessThan(t6!.score);
  });

  it("ranks a 2-top above any 4-top for a party of 2", async () => {
    await seedFloor();
    const units = await getAvailableUnits();
    const ranked = await rankUnitsForParty(units, { size: 2, preference: null });

    const twoTop = ranked.find((r) => r.unit.cap === 2 && r.unit.kind === "table");
    const fourTop = ranked.find((r) => r.unit.cap === 4);
    expect(twoTop).toBeDefined();
    expect(fourTop).toBeDefined();
    expect(twoTop!.score).toBeLessThan(fourTop!.score);
  });

  it("excludes LOCKED combo members from single-table suggestions", async () => {
    const { t4 } = await seedFloor();
    await prisma.table.update({ where: { id: t4.id }, data: { status: "LOCKED" } });

    const units = await getAvailableUnits();
    expect(units.find((u) => u.kind === "table" && u.label === "T4")).toBeUndefined();
  });
});

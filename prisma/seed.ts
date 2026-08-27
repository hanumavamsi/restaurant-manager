import { PrismaClient } from "../src/generated/prisma/index.js";

const prisma = new PrismaClient();

const tables = [
  { code: "T1", maxCap: 2, x: 60, y: 60, rotation: 0, movable: true, zone: "Main" },
  { code: "T2", maxCap: 2, x: 60, y: 200, rotation: 0, movable: true, zone: "Main" },
  { code: "T3", maxCap: 4, x: 240, y: 60, rotation: 0, movable: true, zone: "Main" },
  { code: "T4", maxCap: 4, x: 240, y: 220, rotation: 0, movable: true, zone: "Main" },
  { code: "T5", maxCap: 2, x: 400, y: 220, rotation: 0, movable: true, zone: "Main" },
  { code: "T6", maxCap: 6, x: 560, y: 60, rotation: 30, movable: false, zone: "Main" },
  { code: "B1", maxCap: 4, x: 560, y: 260, rotation: 90, movable: false, zone: "Main", shape: "round" },
  { code: "P1", maxCap: 4, x: 820, y: 80, rotation: 45, movable: true, zone: "Patio" },
  { code: "P2", maxCap: 2, x: 820, y: 260, rotation: 45, movable: true, zone: "Patio" },
];

const combos = [
  { name: "T4 + T5", effectiveCap: 5, setupMinutes: 3, members: ["T4", "T5"] },
  { name: "T3 + T4", effectiveCap: 8, setupMinutes: 5, members: ["T3", "T4"] },
  { name: "P1 + P2", effectiveCap: 6, setupMinutes: 4, members: ["P1", "P2"] },
];

async function main() {
  console.log("Clearing existing data...");
  await prisma.notification.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.comboMember.deleteMany();
  await prisma.combo.deleteMany();
  await prisma.party.deleteMany();
  await prisma.table.deleteMany();
  await prisma.layout.deleteMany();

  console.log("Seeding layout...");
  const layout = await prisma.layout.create({
    data: { name: "Main Floor", isActive: true, gridSize: 20 },
  });

  console.log("Seeding tables...");
  const codeToId = new Map<string, string>();
  for (const t of tables) {
    const created = await prisma.table.create({
      data: {
        layoutId: layout.id,
        code: t.code,
        maxCap: t.maxCap,
        x: t.x,
        y: t.y,
        rotation: t.rotation,
        movable: t.movable,
        zone: t.zone,
        shape: t.shape ?? "rect",
      },
    });
    codeToId.set(t.code, created.id);
  }

  console.log("Seeding combos...");
  for (const c of combos) {
    await prisma.combo.create({
      data: {
        layoutId: layout.id,
        name: c.name,
        effectiveCap: c.effectiveCap,
        setupMinutes: c.setupMinutes,
        members: {
          create: c.members.map((code) => ({ tableId: codeToId.get(code)! })),
        },
      },
    });
  }

  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

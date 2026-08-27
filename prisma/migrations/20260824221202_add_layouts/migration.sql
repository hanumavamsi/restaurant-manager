-- Adds Layout as the saved-floor-plan concept. Existing Table/Combo rows
-- get backfilled onto one default "Main Floor" layout, marked active, so
-- the running app keeps working against the same data after this migration.

-- CreateTable
CREATE TABLE "Layout" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "gridSize" INTEGER NOT NULL DEFAULT 20,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- Seed one default layout and mark it active so existing tables/combos have
-- somewhere to attach and the app has an active layout immediately.
INSERT INTO "Layout" ("id", "name", "isActive", "gridSize", "createdAt", "updatedAt")
VALUES ('default-layout-000000000001', 'Main Floor', true, 20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Combo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "layoutId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "effectiveCap" INTEGER NOT NULL,
    "setupMinutes" INTEGER NOT NULL DEFAULT 4,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "Combo_layoutId_fkey" FOREIGN KEY ("layoutId") REFERENCES "Layout" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Combo" ("id", "layoutId", "name", "effectiveCap", "setupMinutes", "isActive")
SELECT "id", 'default-layout-000000000001', "name", "effectiveCap", "setupMinutes", "isActive" FROM "Combo";
DROP TABLE "Combo";
ALTER TABLE "new_Combo" RENAME TO "Combo";
CREATE INDEX "Combo_layoutId_idx" ON "Combo"("layoutId");

CREATE TABLE "new_Table" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "layoutId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "minCap" INTEGER NOT NULL DEFAULT 1,
    "maxCap" INTEGER NOT NULL,
    "zone" TEXT NOT NULL DEFAULT 'Main',
    "movable" BOOLEAN NOT NULL DEFAULT false,
    "x" REAL NOT NULL,
    "y" REAL NOT NULL,
    "width" REAL NOT NULL DEFAULT 90,
    "height" REAL NOT NULL DEFAULT 90,
    "rotation" INTEGER NOT NULL DEFAULT 0,
    "shape" TEXT NOT NULL DEFAULT 'rect',
    "status" TEXT NOT NULL DEFAULT 'FREE',
    CONSTRAINT "Table_layoutId_fkey" FOREIGN KEY ("layoutId") REFERENCES "Layout" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Table" ("id", "layoutId", "code", "minCap", "maxCap", "zone", "movable", "x", "y", "width", "height", "rotation", "shape", "status")
SELECT "id", 'default-layout-000000000001', "code", "minCap", "maxCap", "zone", "movable", "x", "y", "width", "height", "rotation", "shape", "status" FROM "Table";
DROP TABLE "Table";
ALTER TABLE "new_Table" RENAME TO "Table";
CREATE INDEX "Table_status_idx" ON "Table"("status");
CREATE INDEX "Table_layoutId_idx" ON "Table"("layoutId");
CREATE UNIQUE INDEX "Table_layoutId_code_key" ON "Table"("layoutId", "code");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Layout_isActive_idx" ON "Layout"("isActive");

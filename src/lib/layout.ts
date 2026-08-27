import { prisma } from "@/lib/prisma";

/**
 * Returns the currently active Layout, creating a default empty one if none
 * exists yet (fresh install with no seed run). Every table/combo read+write
 * for the live floor scopes to this layout's id.
 */
export async function getActiveLayout() {
  const active = await prisma.layout.findFirst({ where: { isActive: true } });
  if (active) return active;

  // No active layout — either a brand new DB or someone deactivated all of
  // them by mistake. Recover by activating the most recently created one,
  // or creating a fresh empty layout if there are none at all.
  const any = await prisma.layout.findFirst({ orderBy: { createdAt: "desc" } });
  if (any) {
    return prisma.layout.update({ where: { id: any.id }, data: { isActive: true } });
  }
  return prisma.layout.create({ data: { name: "Main Floor", isActive: true } });
}

export async function getActiveLayoutId(): Promise<string> {
  const layout = await getActiveLayout();
  return layout.id;
}

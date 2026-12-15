import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeTacticalCatalog, validateTacticalCatalog } from "./catalog";
import {
  TACTICAL_ARENA_CATALOG_SETTING_KEY,
  type TacticalArenaCatalog,
} from "./types";

export interface TacticalCatalogDb {
  setting: {
    findUnique(args: { where: { key: string } }): Promise<{ key: string; value: unknown } | null>;
    upsert(args: {
      where: { key: string };
      update: { value: Prisma.InputJsonValue };
      create: { key: string; value: Prisma.InputJsonValue };
    }): Promise<{ key: string; value: unknown }>;
  };
}

export async function getTacticalCatalog(
  db: TacticalCatalogDb = prisma
): Promise<TacticalArenaCatalog> {
  const row = await db.setting.findUnique({
    where: { key: TACTICAL_ARENA_CATALOG_SETTING_KEY },
  });
  return normalizeTacticalCatalog(row?.value);
}

export async function saveTacticalCatalog(
  rawPayload: unknown,
  db: TacticalCatalogDb = prisma
): Promise<
  | { ok: true; catalog: TacticalArenaCatalog }
  | { ok: false; status: 400; errors: string[] }
> {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return {
      ok: false,
      status: 400,
      errors: ["Ugyldig format på katalogdata."],
    };
  }

  const candidate = normalizeTacticalCatalog(rawPayload);
  const validation = validateTacticalCatalog(candidate);
  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      errors: validation.errors,
    };
  }

  const existingRow = await db.setting.findUnique({
    where: { key: TACTICAL_ARENA_CATALOG_SETTING_KEY },
  });
  const existingCatalog = normalizeTacticalCatalog(existingRow?.value);

  const nextCatalog: TacticalArenaCatalog = {
    ...candidate,
    version: Math.max(existingCatalog.version, candidate.version) + 1,
  };

  await db.setting.upsert({
    where: { key: TACTICAL_ARENA_CATALOG_SETTING_KEY },
    update: { value: nextCatalog as unknown as Prisma.InputJsonValue },
    create: {
      key: TACTICAL_ARENA_CATALOG_SETTING_KEY,
      value: nextCatalog as unknown as Prisma.InputJsonValue,
    },
  });

  return {
    ok: true,
    catalog: nextCatalog,
  };
}

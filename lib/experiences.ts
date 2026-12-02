import { slugify } from "@/lib/utils";

type ExperienceLike = {
  id?: string | null;
  name?: string | null;
  type?: string | null;
  familyFriendly?: boolean | null;
  filterCategories?: string[] | null;
  experienceType?: {
    slug?: string | null;
    name?: string | null;
  } | null;
};

/**
 * Returns true if the experience is the internal Vipps Checkout test item
 * that must never be exposed in public catalogs, sitemaps, or JSON-LD.
 */
export function isVippsTestExperience(exp: ExperienceLike | null | undefined): boolean {
  if (!exp) return false;
  const id = (exp.id || "").toLowerCase();
  const type = (exp.type || "").toLowerCase();
  const name = (exp.name || "").toLowerCase();
  const typeSlug = (exp.experienceType?.slug || "").toLowerCase();
  const typeName = (exp.experienceType?.name || "").toLowerCase();

  return (
    id === "test-vipps-game" ||
    type.includes("vipps-test") ||
    type.includes("vipps test") ||
    name.includes("vipps test") ||
    name.includes("vipps-test") ||
    typeSlug.includes("vipps-test") ||
    typeName.includes("vipps-test") ||
    typeName.includes("vipps test")
  );
}

/**
 * Returns true if a URL route segment targets the internal Vipps test item.
 */
export function isVippsTestSlug(slug?: string | null): boolean {
  if (!slug) return false;
  const normalized = slug.toLowerCase();
  return (
    normalized.includes("vipps-test") ||
    normalized.includes("vipps test") ||
    normalized === "test-vipps-game"
  );
}

/**
 * Maps a NO or EN category slug to the canonical primary filter key.
 */
export function resolvePrimaryFilterFromSlug(typeSlug?: string | null): string {
  if (!typeSlug) return "Alle";
  const normalized = typeSlug.toLowerCase();
  if (
    normalized === "familie" ||
    normalized === "family" ||
    normalized === "familiepakke" ||
    normalized === "archer"
  ) {
    return "Familie";
  }
  if (
    normalized === "action-strategi" ||
    normalized === "action-strategy" ||
    normalized === "action" ||
    normalized === "rask-action" ||
    normalized === "fast-action" ||
    normalized === "mixed-reality" ||
    normalized === "zombie"
  ) {
    return "Action Strategi";
  }
  if (normalized === "escape-room" || normalized === "escape-rooms") {
    return "Escape Room";
  }
  return "Alle";
}

/**
 * Shared predicate used by both server JSON-LD ItemList and client ExperiencesView
 * so structured data always matches the visible list of experiences.
 */
export function matchesPrimaryFilter(exp: ExperienceLike, filter: string): boolean {
  if (filter === "Alle") return true;
  if (Array.isArray(exp.filterCategories) && exp.filterCategories.length > 0) {
    return exp.filterCategories.includes(filter);
  }
  const typeSlug = exp.experienceType?.slug || slugify(exp.type || "");
  if (filter === "Familie") return typeSlug === "familie" || Boolean(exp.familyFriendly);
  if (filter === "Action Strategi" || filter === "Action" || filter === "Rask Action") {
    return typeSlug === "action-strategi" || typeSlug === "action" || typeSlug === "rask-action";
  }
  if (filter === "Escape Room") {
    return typeSlug === "escape-room" || typeSlug.includes("escape");
  }
  return true;
}

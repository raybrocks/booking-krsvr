import { MetadataRoute } from 'next';
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/utils";
import { isVippsTestExperience } from "@/lib/experiences";

export const revalidate = 3600;
export const dynamic = "force-dynamic";

const STATIC_LAST_MODIFIED = new Date("2026-12-13T00:00:00Z");

function toEnglishTypeSlug(slug: string): string {
  if (slug === "familie" || slug === "familiepakke" || slug === "family") return "family";
  if (slug === "action-strategi" || slug === "action-strategy") return "action-strategy";
  return slug;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = "https://www.krsvr.no";
  
  // Static routes (Norwegian, English, German, Dutch)
  const routes: MetadataRoute.Sitemap = [
    '',
    '/vr-opplevelser',
    '/vr-opplevelser/familie',
    '/arrangementer',
    '/arrangementer/vr-bursdag',
    '/arrangementer/vr-utdrikningslag',
    '/arrangementer/vr-teambuilding',
    '/arrangementer/vr-on-site',
    '/priser',
    '/gavekort',
    '/faq',
    '/kontakt',
    '/booking',
    '/turnering',
    '/nyttars-lounge',
    '/personvern',
    '/vilkar',
    // English static routes
    '/en',
    '/en/experiences',
    '/en/experiences/family',
    '/en/events',
    '/en/prices',
    '/en/faq',
    '/en/contact',
    '/en/booking',
    '/en/privacy',
    '/en/terms',
    // German & Dutch tourist landing pages
    '/de',
    '/nl',
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: STATIC_LAST_MODIFIED,
    changeFrequency: 'weekly',
    priority: route === '' || route === '/en' || route === '/de' || route === '/nl' ? 1 : 0.8,
  }));

  // Dynamic experiences
  let experiencesUrls: MetadataRoute.Sitemap = [];
  try {
    let experiences = await prisma.experience.findMany({
      where: { isActive: true },
      include: { experienceType: true }
    });
    
    // Filter out vipps-test from sitemap
    experiences = experiences.filter((e) => !isVippsTestExperience(e));
    
    // Add types (categories)
    // Create a map of slug -> typeName to avoid duplicates and handle both new and legacy types
    const typeMap = new Map<string, Date>();
    experiences.forEach(e => {
      const typeStr = e.type || "";
      const typeSlug = e.experienceType?.slug || slugify(typeStr);
      if (typeSlug) {
        const expUpdated = e.updatedAt || STATIC_LAST_MODIFIED;
        const existing = typeMap.get(typeSlug);
        if (!existing || expUpdated > existing) {
          typeMap.set(typeSlug, expUpdated);
        }
      }
    });

    const typeUrls: MetadataRoute.Sitemap = Array.from(typeMap.entries()).flatMap(([typeSlug, lastMod]) => {
      const enTypeSlug = toEnglishTypeSlug(typeSlug);
      return [
        {
          url: `${baseUrl}/vr-opplevelser/${typeSlug}`,
          lastModified: lastMod,
          changeFrequency: 'weekly' as const,
          priority: 0.7,
        },
        {
          url: `${baseUrl}/en/experiences/${enTypeSlug}`,
          lastModified: lastMod,
          changeFrequency: 'weekly' as const,
          priority: 0.7,
        },
      ];
    });

    const detailUrls: MetadataRoute.Sitemap = experiences.flatMap(exp => {
      const typeSlug = exp.experienceType?.slug || slugify(exp.type || "");
      const enTypeSlug = toEnglishTypeSlug(typeSlug);
      const expSlug = slugify(exp.name || "");
      const lastMod = exp.updatedAt || STATIC_LAST_MODIFIED;
      return [
        {
          url: `${baseUrl}/vr-opplevelser/${typeSlug}/${expSlug}`,
          lastModified: lastMod,
          changeFrequency: 'monthly' as const,
          priority: 0.6,
        },
        {
          url: `${baseUrl}/en/experiences/${enTypeSlug}/${expSlug}`,
          lastModified: lastMod,
          changeFrequency: 'monthly' as const,
          priority: 0.6,
        },
      ];
    });
    
    experiencesUrls = [...typeUrls, ...detailUrls];
  } catch (error) {
    console.error("Error fetching experiences for sitemap:", error);
  }

  // Published open tournaments
  let tournamentUrls: MetadataRoute.Sitemap = [];
  try {
    const publishedTournaments = await prisma.tournament.findMany({
      where: { status: { in: ['open', 'closed'] } },
      select: { slug: true, updatedAt: true },
    });

    tournamentUrls = publishedTournaments.map((t) => ({
      url: `${baseUrl}/turnering/${t.slug}`,
      lastModified: t.updatedAt || STATIC_LAST_MODIFIED,
      changeFrequency: 'daily' as const,
      priority: 0.7,
    }));
  } catch (error) {
    console.error("Error fetching tournaments for sitemap:", error);
  }

  // Deduplicate by URL (keeping the first entry with higher priority)
  const uniqueMap = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const item of [...routes, ...experiencesUrls, ...tournamentUrls]) {
    if (!uniqueMap.has(item.url)) {
      uniqueMap.set(item.url, item);
    }
  }

  return Array.from(uniqueMap.values());
}
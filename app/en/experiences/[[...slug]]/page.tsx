import React from "react";
import { ExperiencesView } from "@/components/ExperiencesView";
import { ArrangementFaq } from "@/components/ArrangementFaq";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/utils";
import { getLanguageInfo } from "@/lib/languages";
import { localizeExperience } from "@/lib/i18n";
import {
  isVippsTestExperience,
  isVippsTestSlug,
  matchesPrimaryFilter,
  resolvePrimaryFilterFromSlug,
} from "@/lib/experiences";

export const dynamic = "force-dynamic";

function normalizeTypeSlug(slug: string | undefined | null): string | null {
  if (!slug) return null;
  if (slug === "family" || slug === "familie" || slug === "familiepakke") return "familie";
  if (slug === "action-strategy" || slug === "action-strategi") return "action-strategi";
  return slug;
}

function toEnglishTypeSlug(slug: string | undefined | null): string | null {
  if (!slug) return null;
  if (slug === "family" || slug === "familie" || slug === "familiepakke") return "family";
  if (slug === "action-strategy" || slug === "action-strategi") return "action-strategy";
  return slug;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
  const resolvedParams = await params;
  const initialTypeSlug = resolvedParams.slug?.[0];
  const initialExpSlug = resolvedParams.slug?.[1];

  let title = "VR Experiences & Escape Rooms in Kristiansand";
  let description =
    "Explore wireless free-roam VR Escape Rooms, Action Strategy (Tactical Arena), Zombie Shooter, and Family Packages at KRS VR Arena in Kristiansand, Southern Norway.";

  // Virtual filter alias: /en/experiences/family (without experience slug) activates the Family filter
  if ((initialTypeSlug === "family" || initialTypeSlug === "familie") && !initialExpSlug) {
    const familyUrl = "https://www.krsvr.no/en/experiences/family";
    const familyImg = "https://www.krsvr.no/images/vr-familiepakke-8-12-aar.jpg";
    return {
      title: "Family-Friendly VR Experiences in Kristiansand",
      description:
        "Discover family-friendly wireless VR packages for children (ages 8–12) and youth (12+) at KRS VR Arena in Kristiansand. Safe indoor family activity just 5 minutes from the ferry port.",
      alternates: {
        canonical: familyUrl,
        languages: {
          "nb-NO": "https://www.krsvr.no/vr-opplevelser/familie",
          en: familyUrl,
          "x-default": familyUrl,
        },
      },
      openGraph: {
        title: "Family-Friendly VR Experiences in Kristiansand | KRS VR Arena",
        description:
          "Discover family-friendly wireless VR packages for children (ages 8–12) and youth (12+) at KRS VR Arena in Kristiansand.",
        url: familyUrl,
        locale: "en_US",
        type: "website",
        images: [
          {
            url: familyImg,
            width: 1200,
            height: 675,
            alt: "Family-friendly VR experiences at KRS VR Arena in Kristiansand",
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: "Family-Friendly VR Experiences in Kristiansand | KRS VR Arena",
        description:
          "Discover family-friendly wireless VR packages for children (ages 8–12) and youth (12+) at KRS VR Arena in Kristiansand.",
        images: [familyImg],
      },
    };
  }

  if (isVippsTestSlug(initialTypeSlug) || isVippsTestSlug(initialExpSlug)) {
    return {
      title: "Page Not Found",
      description: "",
      robots: { index: false, follow: false },
    };
  }

  let ogImage: { url: string; width?: number; height?: number; alt?: string } = {
    url: "https://www.krsvr.no/images/vr-teambuilding-firmaevent-kristiansand.jpg",
    width: 1600,
    height: 1200,
    alt: "KRS VR Arena Kristiansand",
  };
  const dbTypeSlug = normalizeTypeSlug(initialTypeSlug);

  if (initialTypeSlug) {
    try {
      const allExps = await prisma.experience.findMany({
        where: { isActive: true },
        include: { experienceType: true },
      });
      const exps = allExps.filter((e) => !isVippsTestExperience(e));

      if (initialExpSlug) {
        const matchedRaw = exps.find((e) => {
          const tSlug = e.experienceType?.slug || slugify(e.type || "");
          const typeMatches = tSlug === dbTypeSlug || tSlug === initialTypeSlug;
          const expMatches =
            slugify(e.name || "") === initialExpSlug ||
            (e.nameEn && slugify(e.nameEn) === initialExpSlug);
          return typeMatches && expMatches;
        });

        if (!matchedRaw) {
          return {
            title: "Page Not Found",
            robots: { index: false, follow: false },
          };
        }

        const matchedExp = localizeExperience(matchedRaw, "en");
        if (matchedExp.name === "Tactical Arena") {
          title = "Tactical Arena – Mixed Reality & Action Strategy in Kristiansand";
        } else {
          title = `${matchedExp.name} | VR Experience in Kristiansand`;
        }
        description = matchedExp.shortDescription
          ? `${matchedExp.shortDescription} Play ${matchedExp.name} at KRS VR Arena in Kristiansand.`
          : description;

        const expImage =
          (Array.isArray(matchedRaw.images) && matchedRaw.images.length > 0
            ? matchedRaw.images[0]
            : null) || matchedRaw.picture;
        if (expImage) {
          ogImage = {
            url: expImage,
            width: 1200,
            height: 630,
            alt: `${matchedExp.name} at KRS VR Arena in Kristiansand`,
          };
        }
      } else {
        const matchedType = exps.find(
          (e) =>
            (e.experienceType?.slug || slugify(e.type || "")) === dbTypeSlug ||
            (e.experienceType?.slug || slugify(e.type || "")) === initialTypeSlug
        );
        if (!matchedType) {
          return {
            title: "Page Not Found",
            robots: { index: false, follow: false },
          };
        }
        const typeName = matchedType.type || "VR Experiences";
        if (typeName.toLowerCase().includes("action")) {
          title = "Action & Strategy VR Games in Kristiansand";
          description =
            "Experience wireless free-roam VR shooters and tactical strategy games at KRS VR Arena in Kristiansand. Great for groups of friends, bachelor parties, and corporate team building.";
        } else if (typeName.toLowerCase().includes("escape")) {
          title = "VR Escape Rooms in Kristiansand";
          description =
            "Solve immersive puzzles together inside large virtual worlds. Explore our wireless VR Escape Rooms in Kristiansand for 2–10 players.";
        } else {
          title = `${typeName} in Kristiansand`;
        }

        const firstExpOfType = exps.find(
          (e) =>
            ((e.experienceType?.slug || slugify(e.type || "")) === dbTypeSlug ||
              (e.experienceType?.slug || slugify(e.type || "")) === initialTypeSlug) &&
            (e.picture || (Array.isArray(e.images) && e.images.length > 0))
        );
        const typeImage = firstExpOfType?.images?.[0] || firstExpOfType?.picture;
        if (typeImage) {
          ogImage = {
            url: typeImage,
            width: 1200,
            height: 630,
            alt: `${typeName} at KRS VR Arena in Kristiansand`,
          };
        }
      }
    } catch (error) {
      console.error("Error fetching English metadata:", error);
    }
  }

  const enTypeSlug = toEnglishTypeSlug(initialTypeSlug);
  const pageUrl = `https://www.krsvr.no/en/experiences${enTypeSlug ? `/${enTypeSlug}` : ""}${initialExpSlug ? `/${initialExpSlug}` : ""}`;
  const noUrl = `https://www.krsvr.no/vr-opplevelser${dbTypeSlug ? `/${dbTypeSlug}` : ""}${initialExpSlug ? `/${initialExpSlug}` : ""}`;

  return {
    title,
    description,
    alternates: {
      canonical: pageUrl,
      languages: {
        "nb-NO": noUrl,
        en: pageUrl,
        "x-default": pageUrl,
      },
    },
    openGraph: {
      title,
      description,
      url: pageUrl,
      locale: "en_US",
      type: "website",
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage.url],
    },
  };
}

export default async function EnglishExperiencesPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const resolvedParams = await params;
  const initialTypeSlug = resolvedParams.slug?.[0] || null;
  const initialExpSlug = resolvedParams.slug?.[1] || null;
  const dbTypeSlug = normalizeTypeSlug(initialTypeSlug);

  if (isVippsTestSlug(initialTypeSlug) || isVippsTestSlug(initialExpSlug)) {
    notFound();
  }

  let experiences: any[] = [];
  try {
    const rawExperiences = await prisma.experience.findMany({
      where: { isActive: true },
      include: { experienceType: true },
    });
    experiences = rawExperiences
      .filter((e) => !isVippsTestExperience(e))
      .sort((a, b) => {
        const orderA = typeof a.order === "number" ? a.order : 999;
        const orderB = typeof b.order === "number" ? b.order : 999;
        return orderA - orderB;
      });
  } catch (error) {
    console.error("Error fetching experiences for English page:", error);
  }

  let matchedRaw: any = null;
  if (initialTypeSlug && initialExpSlug) {
    matchedRaw = experiences.find((e) => {
      const tSlug = e.experienceType?.slug || slugify(e.type || "");
      const typeMatches = tSlug === dbTypeSlug || tSlug === initialTypeSlug;
      const expMatches =
        slugify(e.name || "") === initialExpSlug ||
        (e.nameEn && slugify(e.nameEn) === initialExpSlug);
      return typeMatches && expMatches;
    });
    if (!matchedRaw) {
      notFound();
    }
  } else if (
    initialTypeSlug &&
    initialTypeSlug !== "family" &&
    initialTypeSlug !== "familie"
  ) {
    const matchedType = experiences.some((e) => {
      const tSlug = e.experienceType?.slug || slugify(e.type || "");
      return tSlug === dbTypeSlug || tSlug === initialTypeSlug;
    });
    if (!matchedType) {
      notFound();
    }
  }

  const providerInfo = {
    "@type": "EntertainmentBusiness",
    name: "KRS VR Arena",
    telephone: "+4740828302",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Industrigata 12",
      postalCode: "4632",
      addressLocality: "Kristiansand",
      addressCountry: "NO",
    },
    hasMap: "https://maps.app.goo.gl/JdnDJvuqd3rX9cDb8",
    sameAs: [
      "https://no.worldofescapes.com/companies/krs-vr-arena",
      "https://www.wheretoescape.com/en-gb/escape-rooms-by-krs-vr-arena",
      "https://eventguiden.no/kristiansand/aktiviteter/krs-vr-arena/"
    ],
  };

  const WORLD_OF_ESCAPES_QUESTS: Record<string, string> = {
    "prison-break": "https://no.worldofescapes.com/kristiansand/quests/krs-vr-arena-prison-break",
    "mask-of-the-pharaoh": "https://no.worldofescapes.com/kristiansand/quests/krs-vr-arena-mask-of-the-pharaoh",
    "abyss-vault": "https://no.worldofescapes.com/kristiansand/quests/krs-vr-arena-abyss-vault",
    "parvous-box": "https://no.worldofescapes.com/kristiansand/quests/krs-vr-arena-parvous-box",
  };

  const primaryFilter = !matchedRaw ? resolvePrimaryFilterFromSlug(initialTypeSlug) : null;
  const escapeRoomFaqs =
    !matchedRaw && primaryFilter === "Escape Room"
      ? [
          {
            question: "How does a VR Escape Room compare to a traditional Escape Room in Kristiansand?",
            answer:
              "VR Escape Rooms feature the same cooperative puzzle-solving, clues, and 60-minute time pressure as traditional escape rooms, while letting you walk freely without cables inside our 143 sqm arena at Lund with an English-speaking gamemaster.",
          },
          {
            question: "How many players can join an Escape Room at the same time?",
            answer:
              "Each VR Escape Room fits 2–6 players per team. Up to 10 players can be active simultaneously in the arena across two rooms, and larger groups of 10–64 participants play in a rolling tournament format with lounge access.",
          },
          {
            question: "What are the age limits, and do players get motion sickness?",
            answer:
              "Mask of the Pharaoh is great for families and children from age 8 (with adults), while Prison Break, Abyss Vault, and Parvous Box suit teens and adults. Walking physically in 1:1 scale without cables significantly reduces the risk of motion sickness.",
          },
          {
            question: "How much does a VR Escape Room cost in Kristiansand?",
            answer:
              "Private groups (2–10 players) pay 375–460 NOK incl. VAT per person depending on group size for a 90-minute visit including briefing, gamemaster, group photo, and 30 minutes in the lounge. You can reserve with 0 NOK upfront at /en/booking.",
          },
        ]
      : null;

  const enTypeSlugForBc = toEnglishTypeSlug(initialTypeSlug);
  const breadcrumbItems: Array<{ "@type": string; position: number; name: string; item: string }> = [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://www.krsvr.no/en" },
    { "@type": "ListItem", position: 2, name: "Experiences", item: "https://www.krsvr.no/en/experiences" },
  ];
  if (enTypeSlugForBc) {
    const typeLabel = matchedRaw ? localizeExperience(matchedRaw, "en").type || enTypeSlugForBc : primaryFilter || enTypeSlugForBc;
    breadcrumbItems.push({
      "@type": "ListItem",
      position: 3,
      name: typeLabel,
      item: `https://www.krsvr.no/en/experiences/${enTypeSlugForBc}`,
    });
  }
  if (matchedRaw && enTypeSlugForBc && initialExpSlug) {
    const locMatched = localizeExperience(matchedRaw, "en");
    breadcrumbItems.push({
      "@type": "ListItem",
      position: 4,
      name: locMatched.name,
      item: `https://www.krsvr.no/en/experiences/${enTypeSlugForBc}/${initialExpSlug}`,
    });
  }
  const breadcrumbJsonLd = {
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems,
  };

  let mainJsonLd: any = null;

  if (matchedRaw) {
    const matchedExp = localizeExperience(matchedRaw, "en");
    const matchedExpSlug = slugify(matchedRaw.name || "");
    const woeQuestUrl = WORLD_OF_ESCAPES_QUESTS[matchedExpSlug];
    const allLangs: string[] = Array.isArray(matchedExp.languages) ? matchedExp.languages : [];
    const isoLangs = allLangs.map((l: string) => getLanguageInfo(l).iso).filter((iso: string) => iso && iso !== "und");
    const langSummary = allLangs.length > 0 ? ` Available languages: ${allLangs.join(", ")}.` : "";
    const suitableList: string[] = Array.isArray(matchedExp.suitableFor) ? matchedExp.suitableFor : [];
    const suitableSummary = suitableList.length > 0 ? ` Suitable for: ${suitableList.join(", ")}.` : "";

    mainJsonLd = {
      "@type": "Product",
      name: `${matchedExp.name} - VR Experience in Kristiansand`,
      description: `${matchedExp.shortDescription || ""} Played at KRS VR Arena in Kristiansand, Norway.${suitableSummary}${langSummary}`,
      brand: providerInfo,
      category: matchedExp.type,
      ...(woeQuestUrl && {
        sameAs: woeQuestUrl,
        subjectOf: [
          {
            "@type": "WebPage",
            name: `${matchedExp.name} at KRS VR Arena on World of Escapes`,
            url: woeQuestUrl,
            publisher: {
              "@type": "Organization",
              name: "World of Escapes",
              url: "https://no.worldofescapes.com",
            },
          },
          {
            "@type": "WebPage",
            name: `${matchedExp.name} at KRS VR Arena on WhereToEscape`,
            url: "https://www.wheretoescape.com/en-gb/escape-rooms-by-krs-vr-arena",
            publisher: {
              "@type": "Organization",
              name: "WhereToEscape",
              url: "https://www.wheretoescape.com",
            },
          },
        ],
      }),
      ...(isoLangs.length > 0 && { inLanguage: isoLangs, availableLanguage: allLangs }),
      ...(suitableList.length > 0 && {
        audience: {
          "@type": "PeopleAudience",
          audienceType: suitableList.join(", "),
        },
      }),
      offers: {
        "@type": "AggregateOffer",
        availability: "https://schema.org/InStock",
        priceCurrency: "NOK",
        lowPrice: 375,
        highPrice: 460,
        offerCount: 1,
      },
    };
  } else if (experiences.length > 0) {
    const listExperiences = experiences.filter((e) => matchesPrimaryFilter(e, primaryFilter ?? "Alle"));
    const listName =
      primaryFilter === "Escape Room"
        ? "VR Escape Rooms at KRS VR Arena Kristiansand"
        : primaryFilter === "Action Strategi"
        ? "Action & Strategy VR Games at KRS VR Arena Kristiansand"
        : primaryFilter === "Familie"
        ? "Family-Friendly VR Experiences at KRS VR Arena Kristiansand"
        : "VR Experiences at KRS VR Arena Kristiansand";
    const listDescription =
      primaryFilter === "Escape Room"
        ? "Cooperative wireless free-roam VR Escape Rooms in Kristiansand, Norway for 2–6 players."
        : primaryFilter === "Action Strategi"
        ? "Wireless free-roam VR shooters, hunting simulator, and tactical team battles in Kristiansand, Norway."
        : primaryFilter === "Familie"
        ? "Safe and engaging wireless VR packages for families with kids (ages 8–12) and youth (12+) in Kristiansand."
        : "Wireless free-roam VR Escape Rooms, Action Strategy (Tactical Arena), Zombie Shooter, and Family VR Packages in Kristiansand, Norway.";

    mainJsonLd = {
      "@type": "ItemList",
      name: listName,
      description: listDescription,
      itemListElement: listExperiences.map((rawExp, index) => {
        const expSlug = slugify(rawExp.name || "");
        const woeQuestUrl = WORLD_OF_ESCAPES_QUESTS[expSlug];
        const exp = localizeExperience(rawExp, "en");
        const allLangs: string[] = Array.isArray(exp.languages) ? exp.languages : [];
        const isoLangs = allLangs.map((l: string) => getLanguageInfo(l).iso).filter((iso: string) => iso && iso !== "und");
        const suitableList: string[] = Array.isArray(exp.suitableFor) ? exp.suitableFor : [];
        const rawTypeSlug = rawExp.experienceType?.slug || slugify(rawExp.type || "");
        const enTypeSlug = toEnglishTypeSlug(rawTypeSlug) || rawTypeSlug;

        return {
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Product",
            name: exp.name,
            description: exp.shortDescription || "",
            url: `https://www.krsvr.no/en/experiences/${enTypeSlug}/${slugify(rawExp.name || "")}`,
            brand: providerInfo,
            ...(woeQuestUrl && { sameAs: woeQuestUrl }),
            ...(isoLangs.length > 0 && { inLanguage: isoLangs, availableLanguage: allLangs }),
            ...(suitableList.length > 0 && {
              audience: {
                "@type": "PeopleAudience",
                audienceType: suitableList.join(", "),
              },
            }),
            offers: {
              "@type": "AggregateOffer",
              availability: "https://schema.org/InStock",
              priceCurrency: "NOK",
              lowPrice: 375,
              highPrice: 460,
              offerCount: 1,
            },
          },
        };
      }),
    };
  }

  const escapeFaqJsonLd = escapeRoomFaqs
    ? {
        "@type": "FAQPage",
        mainEntity: escapeRoomFaqs.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      }
    : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd,
      ...(mainJsonLd ? [mainJsonLd] : []),
      ...(escapeFaqJsonLd ? [escapeFaqJsonLd] : []),
    ],
  };

  return (
    <main className="min-h-screen bg-black pt-16 pb-20 relative overflow-visible">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="absolute top-0 w-full h-[600px] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#9C39FF]/10 via-black to-black -z-10" />

      <div className="container mx-auto px-4 max-w-6xl relative z-10">
        <ExperiencesView
          initialExperiences={experiences}
          initialTypeSlug={
            initialTypeSlug === "family" || initialTypeSlug === "familie"
              ? "family"
              : dbTypeSlug
          }
          initialExpSlug={
            matchedRaw ? slugify(matchedRaw.name || "") : initialExpSlug
          }
          locale="en"
        />
        {escapeRoomFaqs && (
          <ArrangementFaq
            badge="FAQ"
            title="VR Escape Room Questions & Answers"
            subtitle="Quick facts about wireless VR Escape Rooms, group sizes, age limits, and pricing in Kristiansand."
            faqs={escapeRoomFaqs}
            contactHref="/en/contact"
            contactLabel="Send us a message"
            footerHintText="Have special requests or questions not answered here?"
          />
        )}
      </div>
    </main>
  );
}

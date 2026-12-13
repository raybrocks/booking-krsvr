import React from "react";
import { ExperiencesView } from "@/components/ExperiencesView";
import { ArrangementFaq } from "@/components/ArrangementFaq";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/utils";
import { getLanguageInfo } from "@/lib/languages";
import {
  isVippsTestExperience,
  isVippsTestSlug,
  matchesPrimaryFilter,
  resolvePrimaryFilterFromSlug,
} from "@/lib/experiences";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
  const resolvedParams = await params;
  const initialTypeSlug = resolvedParams.slug?.[0];
  const initialExpSlug = resolvedParams.slug?.[1];

  let title = "VR Opplevelser i Kristiansand";
  let description = "Utforsk VR Escape Rooms, Action Strategi og sosiale opplevelser hos KRS VR Arena i Kristiansand. Opplevelser tilrettelagt for vennegjenger, studenter, teambuilding og familie.";

  // Virtual filter alias: /vr-opplevelser/familie (uten underslug) aktiverer Familie-filteret
  if (initialTypeSlug === "familie" && !initialExpSlug) {
    const familieUrl = "https://www.krsvr.no/vr-opplevelser/familie";
    const enFamilyUrl = "https://www.krsvr.no/en/experiences/family";
    const familieImg = "https://www.krsvr.no/images/vr-familiepakke-8-12-aar.jpg";
    return {
      title: "Familievennlige VR-opplevelser i Kristiansand",
      description: "Se familievennlige VR-opplevelser hos KRS VR Arena i Kristiansand. Tilpasset for familier med barn og ungdom, bursdag og sosiale aktiviteter.",
      alternates: {
        canonical: familieUrl,
        languages: {
          "nb-NO": familieUrl,
          en: enFamilyUrl,
          "x-default": enFamilyUrl,
        },
      },
      openGraph: {
        title: "Familievennlige VR-opplevelser i Kristiansand | KRS VR Arena",
        description: "Se familievennlige VR-opplevelser hos KRS VR Arena i Kristiansand. Tilpasset for familier med barn og ungdom, bursdag og sosiale aktiviteter.",
        url: familieUrl,
        type: "website",
        images: [
          {
            url: familieImg,
            width: 1200,
            height: 675,
            alt: "Familievennlige VR-opplevelser hos KRS VR Arena i Kristiansand",
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: "Familievennlige VR-opplevelser i Kristiansand | KRS VR Arena",
        description: "Se familievennlige VR-opplevelser hos KRS VR Arena i Kristiansand. Tilpasset for familier med barn og ungdom, bursdag og sosiale aktiviteter.",
        images: [familieImg],
      },
    };
  }

  // Virtual filter alias: /vr-opplevelser/escape-room (uten underslug) aktiverer Escape Room-filteret
  if ((initialTypeSlug === "escape-room" || initialTypeSlug === "escape-rooms") && !initialExpSlug) {
    const escapeUrl = "https://www.krsvr.no/vr-opplevelser/escape-room";
    const enEscapeUrl = "https://www.krsvr.no/en/experiences/escape-room";
    const escapeImg = "https://sfncdchlxjgbdgojtemd.supabase.co/storage/v1/object/public/krsvr-images/experiences/1792090692105_abyss-vault.jpg";
    return {
      title: "Escape Room i Kristiansand – Trådløs Gåteløsing & Samarbeid",
      description: "Leter du etter et Escape Room i Kristiansand? Hos KRS VR Arena på Lund løser dere koder, mysterier og gåter i trådløse, storslåtte virtuelle rom. Samarbeid for 2–6 spillere per rom.",
      alternates: {
        canonical: escapeUrl,
        languages: {
          "nb-NO": escapeUrl,
          en: enEscapeUrl,
          "x-default": enEscapeUrl,
        },
      },
      openGraph: {
        title: "Escape Room i Kristiansand | KRS VR Arena",
        description: "Leter du etter et Escape Room i Kristiansand? Løs koder, mysterier og gåter sammen i trådløse virtuelle rom på Lund. 90 min totalopplevelse for 2–6 spillere.",
        url: escapeUrl,
        type: "website",
        images: [
          {
            url: escapeImg,
            width: 1200,
            height: 630,
            alt: "VR Escape Room hos KRS VR Arena i Kristiansand",
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: "Escape Room i Kristiansand | KRS VR Arena",
        description: "Leter du etter et Escape Room i Kristiansand? Løs koder, mysterier og gåter sammen i trådløse virtuelle rom på Lund.",
        images: [escapeImg],
      },
    };
  }

  // Virtual filter alias: /vr-opplevelser/action-strategi (uten underslug)
  if ((initialTypeSlug === "action-strategi" || initialTypeSlug === "action") && !initialExpSlug) {
    const actionUrl = "https://www.krsvr.no/vr-opplevelser/action-strategi";
    const enActionUrl = "https://www.krsvr.no/en/experiences/action-strategy";
    const actionImg = "https://www.krsvr.no/images/vr-vennegjeng.jpg";
    return {
      title: "Action & Strategi i VR i Kristiansand – Tactical Arena",
      description: "Opplev trådløse skytespill og taktisk lagspill i VR og Mixed Reality hos KRS VR Arena i Kristiansand. Taktisk lagkonkurranse og action for vennegjenger, utdrikningslag og teambuilding.",
      alternates: {
        canonical: actionUrl,
        languages: {
          "nb-NO": actionUrl,
          en: enActionUrl,
          "x-default": enActionUrl,
        },
      },
      openGraph: {
        title: "Action & Strategi i VR i Kristiansand | Tactical Arena",
        description: "Opplev trådløse skytespill og taktisk lagspill i VR og Mixed Reality hos KRS VR Arena i Kristiansand.",
        url: actionUrl,
        type: "website",
        images: [
          {
            url: actionImg,
            width: 1200,
            height: 630,
            alt: "Tactical Arena og Action Strategi hos KRS VR Arena",
          },
        ],
      },
    };
  }

  // Immediately block SEO for vipps-test regardless of DB content
  if (isVippsTestSlug(initialTypeSlug) || isVippsTestSlug(initialExpSlug)) {
    return {
      title: "Siden ble ikke funnet",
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

  if (initialTypeSlug) {
    try {
      const allExps = await prisma.experience.findMany({
        where: { isActive: true },
        include: { experienceType: true }
      });
      const exps = allExps.filter((e) => !isVippsTestExperience(e));

      if (initialExpSlug) {
        const matchedExp = exps.find(e => (e.experienceType?.slug || slugify(e.type || "")) === initialTypeSlug && slugify(e.name || "") === initialExpSlug);
        if (!matchedExp) {
          return {
            title: "Siden ble ikke funnet",
            robots: { index: false, follow: false },
          };
        }
        if (matchedExp.name === "Tactical Arena") {
          title = "Tactical Arena – Mixed Reality & Action Strategi i Kristiansand";
        } else {
          title = `${matchedExp.name} | ${matchedExp.type} i Kristiansand`;
        }
        description = matchedExp.shortDescription ? `${matchedExp.shortDescription} Opplev ${matchedExp.name} hos KRS VR Arena i Kristiansand.` : description;

        const expImage =
          (Array.isArray(matchedExp.images) && matchedExp.images.length > 0
            ? matchedExp.images[0]
            : null) || matchedExp.picture;
        if (expImage) {
          ogImage = {
            url: expImage,
            width: 1200,
            height: 630,
            alt: `${matchedExp.name} hos KRS VR Arena i Kristiansand`,
          };
        }
      } else {
        const matchedType = exps.find(e => (e.experienceType?.slug || slugify(e.type || "")) === initialTypeSlug);
        if (!matchedType) {
          return {
            title: "Siden ble ikke funnet",
            robots: { index: false, follow: false },
          };
        }
        const typeName = matchedType.type || "VR Opplevelser";
        if (matchedType.type?.toLowerCase().includes("action")) {
          title = "Action & Strategi i VR i Kristiansand";
          description = "Opplev actionfylte skytespill og taktiske strategispill i VR og Mixed Reality hos KRS VR Arena i Kristiansand. Taktisk lagspill og høy puls for vennegjenger, bursdag og teambuilding.";
        } else {
          title = `${typeName} i Kristiansand`;
          description = `Opplev ${typeName.toLowerCase()} hos KRS VR Arena i Kristiansand. Populært for vennegjenger, teambuilding, studenter og grupper.`;
        }

        const firstExpOfType = exps.find(
          e => (e.experienceType?.slug || slugify(e.type || "")) === initialTypeSlug && (e.picture || (Array.isArray(e.images) && e.images.length > 0))
        );
        const typeImage = firstExpOfType?.images?.[0] || firstExpOfType?.picture;
        if (typeImage) {
          ogImage = {
            url: typeImage,
            width: 1200,
            height: 630,
            alt: `${typeName} hos KRS VR Arena i Kristiansand`,
          };
        }
      }
    } catch (error) {
      console.error("Error fetching metadata:", error);
    }
  }

  const pageUrl = `https://www.krsvr.no/vr-opplevelser${initialTypeSlug ? `/${initialTypeSlug}` : ''}${initialExpSlug ? `/${initialExpSlug}` : ''}`;
  const enTypeSlug =
    initialTypeSlug === "familiepakke" || initialTypeSlug === "familie"
      ? "family"
      : initialTypeSlug === "action-strategi"
      ? "action-strategy"
      : initialTypeSlug;
  const enUrl = `https://www.krsvr.no/en/experiences${enTypeSlug ? `/${enTypeSlug}` : ''}${initialExpSlug ? `/${initialExpSlug}` : ''}`;

  return {
    title,
    description,
    alternates: {
      canonical: pageUrl,
      languages: {
        "nb-NO": pageUrl,
        en: enUrl,
        "x-default": enUrl,
      },
    },
    openGraph: {
      title,
      description,
      url: pageUrl,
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

export default async function ExperiencesPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const resolvedParams = await params;
  const initialTypeSlug = resolvedParams.slug?.[0] || null;
  const initialExpSlug = resolvedParams.slug?.[1] || null;

  if (isVippsTestSlug(initialTypeSlug) || isVippsTestSlug(initialExpSlug)) {
    notFound();
  }

  let experiences: any[] = [];
  try {
    const rawExperiences = await prisma.experience.findMany({
      where: { isActive: true },
      include: { experienceType: true }
    });
    experiences = rawExperiences
      .filter((e) => !isVippsTestExperience(e))
      .sort((a, b) => {
        const orderA = typeof a.order === 'number' ? a.order : 999;
        const orderB = typeof b.order === 'number' ? b.order : 999;
        return orderA - orderB;
      });
  } catch (error) {
    console.error("Error fetching experiences for JSON-LD:", error);
  }

  // Determine if it's a specific experience or a list
  let matchedExp = null;
  if (initialTypeSlug && initialExpSlug) {
    matchedExp = experiences.find(e => (e.experienceType?.slug || slugify(e.type || "")) === initialTypeSlug && slugify(e.name || "") === initialExpSlug);
    if (!matchedExp) {
      notFound();
    }
  } else if (initialTypeSlug && initialTypeSlug !== "familie") {
    const matchedType = experiences.some(e => (e.experienceType?.slug || slugify(e.type || "")) === initialTypeSlug);
    if (!matchedType) {
      notFound();
    }
  }

  const primaryFilter = !matchedExp ? resolvePrimaryFilterFromSlug(initialTypeSlug) : null;
  const escapeRoomFaqs =
    !matchedExp && primaryFilter === "Escape Room"
      ? [
          {
            question: "Hvordan fungerer VR Escape Room sammenlignet med vanlig Escape Room i Kristiansand?",
            answer:
              "VR Escape Room har samme samarbeidsbaserte gåteløsing, koder, ledetråder og 60 minutters tidspress som et tradisjonelt Escape Room, men dere beveger dere fritt og trådløst i en 143 kvm arena på Lund uten kabler – midt inne i storslåtte virtuelle verdener med dedikert spillvert.",
          },
          {
            question: "Hvor mange kan spille Escape Room samtidig hos KRS VR Arena?",
            answer:
              "Hvert VR Escape Room er laget for 2–6 spillere per lag. Totalt kan opptil 10 spillere være aktive samtidig i arenaen fordelt på to lag/rom, og for bedrifter eller større grupper (10–64 personer) kjører vi turneringsformat med lounge og storskjerm.",
          },
          {
            question: "Hvilke aldersgrenser gjelder, og blir man uvel i VR?",
            answer:
              "Mask of the Pharaoh passer for familier og barn fra 8 år (i følge med voksne), mens Prison Break, Abyss Vault og Parvous Box passer godt for ungdom og voksne. Fordi dere går fysisk rundt i 1:1-skala uten kabler, reduseres risikoen for bevegelsessyke betydelig.",
          },
          {
            question: "Hva koster VR Escape Room i Kristiansand?",
            answer:
              "For privatgrupper (2–10 spillere) er prisen 375–460 kr inkl. mva per person avhengig av gruppestørrelse, for en 90 minutters totalopplevelse med briefing, spillvert, gruppebilde og 30 minutter i partyloungen. For teambuilding og bedrift er prisen 375 kr + mva per person.",
          },
        ]
      : null;

  const breadcrumbItems: Array<{ "@type": string; position: number; name: string; item: string }> = [
    { "@type": "ListItem", position: 1, name: "Hjem", item: "https://www.krsvr.no" },
    { "@type": "ListItem", position: 2, name: "VR-opplevelser", item: "https://www.krsvr.no/vr-opplevelser" },
  ];
  if (initialTypeSlug) {
    const typeLabel = matchedExp?.type || primaryFilter || initialTypeSlug;
    breadcrumbItems.push({
      "@type": "ListItem",
      position: 3,
      name: typeLabel,
      item: `https://www.krsvr.no/vr-opplevelser/${initialTypeSlug}`,
    });
  }
  if (matchedExp && initialTypeSlug && initialExpSlug) {
    breadcrumbItems.push({
      "@type": "ListItem",
      position: 4,
      name: matchedExp.name,
      item: `https://www.krsvr.no/vr-opplevelser/${initialTypeSlug}/${initialExpSlug}`,
    });
  }
  const breadcrumbJsonLd = {
    "@type": "BreadcrumbList",
    "itemListElement": breadcrumbItems,
  };

  let mainJsonLd: any = null;

  const providerInfo = {
    "@type": "EntertainmentBusiness",
    "name": "KRS VR Arena",
    "telephone": "+4740828302",
    "address": {
      "@type": "PostalAddress",
      "streetAddress": "Industrigata 12",
      "postalCode": "4632",
      "addressLocality": "Kristiansand",
      "addressCountry": "NO"
    },
    "hasMap": "https://maps.app.goo.gl/JdnDJvuqd3rX9cDb8",
    "sameAs": [
      "https://no.worldofescapes.com/companies/krs-vr-arena",
      "https://www.wheretoescape.com/en-gb/escape-rooms-by-krs-vr-arena",
      "https://eventguiden.no/kristiansand/aktiviteter/krs-vr-arena/"
    ]
  };

  const WORLD_OF_ESCAPES_QUESTS: Record<string, string> = {
    "prison-break": "https://no.worldofescapes.com/kristiansand/quests/krs-vr-arena-prison-break",
    "mask-of-the-pharaoh": "https://no.worldofescapes.com/kristiansand/quests/krs-vr-arena-mask-of-the-pharaoh",
    "abyss-vault": "https://no.worldofescapes.com/kristiansand/quests/krs-vr-arena-abyss-vault",
    "parvous-box": "https://no.worldofescapes.com/kristiansand/quests/krs-vr-arena-parvous-box"
  };

  if (matchedExp) {
    const matchedExpSlug = slugify(matchedExp.name || "");
    const woeQuestUrl = WORLD_OF_ESCAPES_QUESTS[matchedExpSlug];
    const allLangs: string[] = Array.isArray(matchedExp.languages) ? matchedExp.languages : [];
    const isoLangs = allLangs.map((l: string) => getLanguageInfo(l).iso).filter((iso: string) => iso && iso !== 'und');
    const langSummary = allLangs.length > 0 ? ` Available languages: ${allLangs.join(", ")}.` : "";
    const suitableList: string[] = Array.isArray(matchedExp.suitableFor) ? matchedExp.suitableFor : [];
    const suitableSummary = suitableList.length > 0 ? ` Passer for: ${suitableList.join(", ")}.` : "";

    mainJsonLd = {
      "@type": "Product",
      "name": `${matchedExp.name} - ${matchedExp.type} i Kristiansand`,
      "description": `${matchedExp.shortDescription || ""} Spilles hos KRS VR Arena i Kristiansand.${suitableSummary}${langSummary}`,
      "brand": providerInfo,
      "category": matchedExp.type,
      ...(woeQuestUrl && {
        "sameAs": woeQuestUrl,
        "subjectOf": [
          {
            "@type": "WebPage",
            "name": `${matchedExp.name} hos KRS VR Arena på World of Escapes`,
            "url": woeQuestUrl,
            "publisher": {
              "@type": "Organization",
              "name": "World of Escapes",
              "url": "https://no.worldofescapes.com"
            }
          },
          {
            "@type": "WebPage",
            "name": `${matchedExp.name} hos KRS VR Arena på WhereToEscape`,
            "url": "https://www.wheretoescape.com/en-gb/escape-rooms-by-krs-vr-arena",
            "publisher": {
              "@type": "Organization",
              "name": "WhereToEscape",
              "url": "https://www.wheretoescape.com"
            }
          }
        ]
      }),
      ...(isoLangs.length > 0 && { inLanguage: isoLangs, availableLanguage: allLangs }),
      ...(suitableList.length > 0 && {
        audience: {
          "@type": "PeopleAudience",
          "audienceType": suitableList.join(", ")
        }
      }),
      "offers": {
        "@type": "AggregateOffer",
        "availability": "https://schema.org/InStock",
        "priceCurrency": "NOK",
        "lowPrice": 375,
        "highPrice": 460,
        "offerCount": 1
      }
    };
  } else if (experiences.length > 0) {
    const listExperiences = experiences.filter((e) => matchesPrimaryFilter(e, primaryFilter ?? "Alle"));
    const listName =
      primaryFilter === "Escape Room"
        ? "VR Escape Rooms hos KRS VR Arena"
        : primaryFilter === "Action Strategi"
        ? "Action & Strategi i VR hos KRS VR Arena"
        : primaryFilter === "Familie"
        ? "Familievennlige VR-opplevelser hos KRS VR Arena"
        : "VR Opplevelser hos KRS VR Arena";
    const listDescription =
      primaryFilter === "Escape Room"
        ? "Samarbeidsbaserte og trådløse VR Escape Rooms i Kristiansand for 2–6 spillere."
        : primaryFilter === "Action Strategi"
        ? "Trådløse skytespill, jakt og taktiske lagspill i VR og Mixed Reality i Kristiansand."
        : primaryFilter === "Familie"
        ? "Trygge og engasjerende VR-opplevelser for familier med barn og ungdom i Kristiansand."
        : "Se vårt store utvalg av VR-opplevelser, inkludert Escape Rooms, skytespill og eventyr i Kristiansand.";

    mainJsonLd = {
      "@type": "ItemList",
      "name": listName,
      "description": listDescription,
      "itemListElement": listExperiences.map((exp, index) => {
        const expSlug = slugify(exp.name || "");
        const woeQuestUrl = WORLD_OF_ESCAPES_QUESTS[expSlug];
        const allLangs: string[] = Array.isArray(exp.languages) ? exp.languages : [];
        const isoLangs = allLangs.map((l: string) => getLanguageInfo(l).iso).filter((iso: string) => iso && iso !== 'und');
        const langSummary = allLangs.length > 0 ? ` Available languages: ${allLangs.join(", ")}.` : "";
        const suitableList: string[] = Array.isArray(exp.suitableFor) ? exp.suitableFor : [];
        const suitableSummary = suitableList.length > 0 ? ` Passer for: ${suitableList.join(", ")}.` : "";

        return {
          "@type": "ListItem",
          "position": index + 1,
          "item": {
            "@type": "Product",
            "name": exp.name,
            "description": `${exp.shortDescription || ""}${suitableSummary}${langSummary}`,
            "url": `https://www.krsvr.no/vr-opplevelser/${exp.experienceType?.slug || slugify(exp.type || "")}/${slugify(exp.name || "")}`,
            "brand": providerInfo,
            ...(woeQuestUrl && { "sameAs": woeQuestUrl }),
            ...(isoLangs.length > 0 && { inLanguage: isoLangs, availableLanguage: allLangs }),
            ...(suitableList.length > 0 && {
              audience: {
                "@type": "PeopleAudience",
                "audienceType": suitableList.join(", ")
              }
            }),
            "offers": {
              "@type": "AggregateOffer",
              "availability": "https://schema.org/InStock",
              "priceCurrency": "NOK",
              "lowPrice": 375,
              "highPrice": 460,
              "offerCount": 1
            }
          }
        };
    })
  };
  }

  const escapeFaqJsonLd = escapeRoomFaqs
    ? {
        "@type": "FAQPage",
        "mainEntity": escapeRoomFaqs.map((faq) => ({
          "@type": "Question",
          "name": faq.question,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": faq.answer,
          },
        })),
      }
    : null;

  const jsonLdGraph = [
    breadcrumbJsonLd,
    ...(mainJsonLd ? [mainJsonLd] : []),
    ...(escapeFaqJsonLd ? [escapeFaqJsonLd] : []),
  ];
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": jsonLdGraph,
  };

  return (
    <main className="min-h-screen bg-black pt-16 pb-20 relative overflow-visible">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* Background flourishes */}
      <div className="absolute top-0 w-full h-[600px] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#9C39FF]/10 via-black to-black -z-10" />
      
      <div className="container mx-auto px-4 max-w-6xl relative z-10">
        <ExperiencesView initialExperiences={experiences} initialTypeSlug={initialTypeSlug} initialExpSlug={initialExpSlug} />
        {escapeRoomFaqs && (
          <ArrangementFaq
            title="Spørsmål og svar om VR Escape Room i Kristiansand"
            subtitle="Kort oppsummert om hvordan VR Escape Room fungerer, kapasitet, aldersgrenser og priser."
            faqs={escapeRoomFaqs}
          />
        )}
      </div>
    </main>
  );
}
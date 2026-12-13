import React from 'react';
import type { Metadata } from 'next';
import GiftCardPurchaseView from '@/components/GiftCardPurchaseView';
import { ArrangementFaq } from '@/components/ArrangementFaq';

export const metadata: Metadata = {
  title: 'Kjøp Gavekort på VR-opplevelser i Kristiansand',
  description:
    'Den beste gaven man kan gi er opplevelser sammen. Kjøp digitalt gavekort på VR hos KRS VR Arena med direkte eller planlagt e-postutsendelse, eller last ned høyoppløselig fotokort (10 × 15 cm PNG).',
  alternates: {
    canonical: 'https://www.krsvr.no/gavekort',
  },
  openGraph: {
    title: 'Gavekort på VR-opplevelser i Kristiansand | KRS VR Arena',
    description:
      'Den beste gaven man kan gi er opplevelser sammen. Velg antall spillere og send direkte på e-post eller last ned som fotokort.',
    url: 'https://www.krsvr.no/gavekort',
    siteName: 'KRS VR Arena',
    locale: 'nb_NO',
    type: 'website',
  },
};

export default function GiftCardPage() {
  const faqs = [
    {
      question: 'Hvordan fungerer digitale gavekort hos KRS VR Arena?',
      answer: 'Du velger antall personer (2–10 spillere etter våre vanlige trappetrinnpriser, eller 1 person som delbetaling), skriver en personlig hilsen og mottar gavekortet med unik kode på e-post. Gavekortet kan også lastes ned som høyoppløselig fotokort (10 × 15 cm PNG, 300 DPI) for utskrift.',
    },
    {
      question: 'Hvor lenge er gavekortet gyldig?',
      answer: 'Gavekortet er gyldig i 12 måneder fra valgt utsendelsesdato (eller kjøpsdato ved umiddelbar levering).',
    },
    {
      question: 'Kan gavekortet sendes direkte til mottakeren på en valgt dato?',
      answer: 'Ja. Du kan velge «Jeg gir den selv» for umiddelbar sending til din egen e-post, eller «Send på e-post til mottaker» nå eller på valgt dato og klokkeslett inntil 30 dager frem i tid. Du får alltid umiddelbar kvittering og kopi.',
    },
    {
      question: 'Hva skjer hvis gruppen blir større eller mindre enn gavekortet dekker?',
      answer: 'Gavekortet løses inn på krsvr.no/booking eller i arenaen. Blir dere flere spillere betales kun differansen ved bestilling eller oppmøte. Blir dere færre forblir restsaldoen på koden frem til utløpsdato, og koden kan også kombineres med rabattkoder.',
    },
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Hjem', item: 'https://www.krsvr.no' },
          { '@type': 'ListItem', position: 2, name: 'Gavekort', item: 'https://www.krsvr.no/gavekort' },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <GiftCardPurchaseView />
      <section className="bg-[#08080A] pb-28 lg:pb-20">
        <div className="container mx-auto px-4 max-w-4xl">
          <ArrangementFaq
            title="Spørsmål og svar om gavekort"
            subtitle="Alt du trenger å vite om gyldighet, e-postlevering, fotokort og innløsning."
            faqs={faqs}
          />
        </div>
      </section>
    </>
  );
}

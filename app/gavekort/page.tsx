import React from 'react';
import type { Metadata } from 'next';
import GiftCardPurchaseView from '@/components/GiftCardPurchaseView';

export const metadata: Metadata = {
  title: 'Kjøp Gavekort på VR-opplevelser | KRS VR Arena Kristiansand',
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
  return <GiftCardPurchaseView />;
}

import { Metadata } from 'next';
import LandingPage from '@/components/LandingPage';

export const metadata: Metadata = {
  title: { absolute: 'KRS VR Arena | Kristiansands mest sosiale VR-opplevelser' },
  description: 'Latter, kommunikasjon og samarbeid som begeistrer på tvers av alder og teknisk erfaring. VR Escape Rooms og fysisk Action Strategi i vår 300 kvm arkade på Lund i Kristiansand.',
  alternates: {
    canonical: 'https://www.krsvr.no',
    languages: {
      'nb-NO': 'https://www.krsvr.no',
      'en': 'https://www.krsvr.no/en',
      'de': 'https://www.krsvr.no/de',
      'nl': 'https://www.krsvr.no/nl',
      'x-default': 'https://www.krsvr.no/en',
    },
  },
  openGraph: {
    title: 'KRS VR Arena | Kristiansands mest sosiale VR-opplevelser',
    description: 'Opplev latter, samarbeid og felles opplevelser i vår 300 kvm arkade på Lund i Kristiansand. Perfekt for teambuilding, utdrikningslag, bursdag, venner og familie.',
    url: 'https://www.krsvr.no',
    siteName: 'KRS VR Arena',
    locale: 'nb_NO',
    type: 'website',
  }
};

export default function Page() {
  return <LandingPage />;
}

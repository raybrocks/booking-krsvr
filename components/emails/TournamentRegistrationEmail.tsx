import * as React from 'react';
import { Heading, Text, Section, Link, Button } from '@react-email/components';
import { formatBookingTimeRange } from '@/lib/booking-duration';
import { EmailLayout } from './EmailLayout';

export interface TournamentRegistrationEmailProps {
  captainName: string;
  tournamentTitle: string;
  date: string;
  time: string;
  duration: number;
  teamName: string;
  players: number;
  playerNames: string[];
  status: 'confirmed' | 'waitlist';
  paymentType: string;
  totalPrice: number;
  amountPaid: number;
  isPaid: boolean;
  manageUrl: string;
  adminEmail?: string;
}

export const TournamentRegistrationEmail: React.FC<TournamentRegistrationEmailProps> = ({
  captainName,
  tournamentTitle,
  date,
  time,
  duration,
  teamName,
  players,
  playerNames,
  status,
  paymentType,
  totalPrice,
  amountPaid,
  isPaid,
  manageUrl,
  adminEmail = 'post@krsvr.no',
}) => {
  const isWaitlist = status === 'waitlist';
  const filledNames = (playerNames || []).map((n) => (n || '').trim()).filter(Boolean);
  const settledAmount = isPaid ? Math.max(amountPaid || 0, totalPrice) : 0;
  const remainingAmount = Math.max(0, totalPrice - settledAmount);

  return (
    <EmailLayout
      previewText={
        isWaitlist
          ? `Ventelistebekreftelse for ${teamName} – ${tournamentTitle}`
          : `Påmeldingsbekreftelse for ${teamName} – ${tournamentTitle}`
      }
      adminEmail={adminEmail}
      locale="no"
    >
      <Heading style={headingStyle}>
        {isWaitlist
          ? 'Bekreftelse på venteliste'
          : 'Påmeldingsbekreftelse til turnering'}
      </Heading>

      <Text style={paragraphStyle}>Hei {captainName},</Text>

      <Text style={paragraphStyle}>
        {isWaitlist
          ? `Turneringen «${tournamentTitle}» er foreløpig full, og laget ditt (${teamName}) står nå på venteliste. Vi kontakter deg så snart det eventuelt blir ledig plass.`
          : `Takk for påmeldingen til «${tournamentTitle}». Laget ditt (${teamName}) er nå bekreftet. Vi gleder oss til å ta imot dere hos KRS VR Arena.`}
      </Text>

      <Section style={calloutBoxStyle}>
        <Text style={calloutTitleStyle}>Lag og spillernavn</Text>
        <Text style={calloutTextStyle}>
          Via lenken nedenfor kan du når som helst oppdatere lagnavn, legge inn eller endre navn på spillerne, og se detaljer frem til turneringsstart.
        </Text>
        {!isWaitlist && !isPaid && paymentType !== 'vipps' && (
          <Text style={calloutSubTextStyle}>
            Hvis dere ikke har forhåndsbetalt med Vipps, kan du også justere antall spillere innenfor laggrensen eller melde av laget senest 48 timer før start.
          </Text>
        )}
        <Button href={manageUrl} style={primaryButtonStyle}>
          Administrer lag og spillernavn →
        </Button>
      </Section>

      <Text style={subheadingStyle}>Turnering og lag</Text>
      <Section style={detailsTableStyle}>
        <Text style={detailRowStyle}>
          <strong>Turnering:</strong> {tournamentTitle}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Dato:</strong> {date}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Tidspunkt:</strong> kl. {formatBookingTimeRange(time, duration)}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Lagnavn:</strong> {teamName}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Antall spillere:</strong> {players} personer
        </Text>
        <Text style={detailRowStyle}>
          <strong>Spillernavn:</strong>{' '}
          {filledNames.length > 0 ? filledNames.join(', ') : 'Fylles ut via lenken over'}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Status:</strong>{' '}
          {isWaitlist ? 'På venteliste' : 'Bekreftet plass'}
        </Text>
      </Section>

      <Text style={subheadingStyle}>Betalingsinformasjon</Text>
      <Section style={detailsTableStyle}>
        <Text style={detailRowStyle}>
          <strong>Betalingsmåte:</strong>{' '}
          {isWaitlist
            ? 'Ingen betaling før plass bekreftes'
            : paymentType === 'vipps'
              ? 'Vipps'
              : 'Betales i arenaen (kortterminal)'}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Totalpris for laget:</strong> NOK {totalPrice}
        </Text>
        {!isWaitlist && (
          <>
            <Text style={detailRowStyle}>
              <strong>Betalt på nett:</strong> NOK {settledAmount}
            </Text>
            <Text style={detailRowStyle}>
              <strong>Gjenstående beløp:</strong> NOK {remainingAmount}{' '}
              {remainingAmount > 0 ? '(betales i kortterminal ved oppmøte)' : ''}
            </Text>
          </>
        )}
      </Section>

      <Section style={infoBoxStyle}>
        <Text style={infoBoxTitleStyle}>Praktisk informasjon</Text>
        <Text style={infoBoxTextStyle}>
          <strong>Adresse:</strong> Industrigata 12, Lund, 4632 Kristiansand (
          <Link href="https://maps.app.goo.gl/JdnDJvuqd3rX9cDb8" style={{ color: '#7c3aed' }}>
            Google Maps
          </Link>
          )
        </Text>
        <Text style={infoBoxTextStyle}>
          <strong>Oppmøte:</strong> Møt presist for å ikke miste spilletid.
        </Text>
        <Text style={infoBoxTextStyle}>
          <strong>Avmelding:</strong> Må skje senest 48 timer før turneringsstart. Ved Vipps-betaling ber vi dere kontakte oss på{' '}
          <Link href={`mailto:${adminEmail}`} style={{ color: '#7c3aed' }}>
            {adminEmail}
          </Link>{' '}
          eller +47 40 82 83 02 for refusjon.
        </Text>
      </Section>
    </EmailLayout>
  );
};

const headingStyle: React.CSSProperties = {
  fontSize: '20px',
  fontWeight: '700',
  color: '#111827',
  margin: '0 0 16px 0',
};

const subheadingStyle: React.CSSProperties = {
  fontSize: '15px',
  fontWeight: '600',
  color: '#111827',
  margin: '24px 0 8px 0',
  borderBottom: '1px solid #e5e7eb',
  paddingBottom: '6px',
};

const paragraphStyle: React.CSSProperties = {
  fontSize: '14px',
  lineHeight: '1.6',
  color: '#374151',
  margin: '0 0 12px 0',
};

const calloutBoxStyle: React.CSSProperties = {
  backgroundColor: '#fbfbfe',
  border: '1px solid #e0e7ff',
  borderRadius: '10px',
  padding: '20px',
  margin: '24px 0',
};

const calloutTitleStyle: React.CSSProperties = {
  color: '#4338ca',
  fontSize: '15px',
  fontWeight: '600',
  margin: '0 0 6px 0',
};

const calloutTextStyle: React.CSSProperties = {
  color: '#374151',
  fontSize: '13.5px',
  lineHeight: '1.5',
  margin: '0 0 8px 0',
};

const calloutSubTextStyle: React.CSSProperties = {
  color: '#6b7280',
  fontSize: '12.5px',
  lineHeight: '1.5',
  margin: '0 0 16px 0',
};

const primaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#7c3aed',
  color: '#ffffff',
  borderRadius: '8px',
  padding: '11px 20px',
  fontSize: '13px',
  fontWeight: '600',
  textDecoration: 'none',
  textAlign: 'center',
  display: 'inline-block',
};

const detailsTableStyle: React.CSSProperties = {
  backgroundColor: '#f9fafb',
  border: '1px solid #f3f4f6',
  borderRadius: '8px',
  padding: '12px 16px',
  margin: '8px 0 16px 0',
};

const detailRowStyle: React.CSSProperties = {
  fontSize: '13.5px',
  color: '#4b5563',
  margin: '4px 0',
  lineHeight: '1.5',
};

const infoBoxStyle: React.CSSProperties = {
  backgroundColor: '#f9fafb',
  border: '1px solid #f3f4f6',
  borderRadius: '8px',
  padding: '16px',
  margin: '24px 0 16px 0',
};

const infoBoxTitleStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: '600',
  color: '#1f2937',
  margin: '0 0 8px 0',
};

const infoBoxTextStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#4b5563',
  margin: '5px 0',
  lineHeight: '1.5',
};

import * as React from 'react';
import { Heading, Text, Section, Link } from '@react-email/components';
import { EmailLayout } from './EmailLayout';

export interface TournamentCancellationEmailProps {
  captainName: string;
  tournamentTitle: string;
  teamName: string;
  date: string;
  time: string;
  amountRefunded?: number;
  adminEmail?: string;
}

export const TournamentCancellationEmail: React.FC<TournamentCancellationEmailProps> = ({
  captainName,
  tournamentTitle,
  teamName,
  date,
  time,
  amountRefunded,
  adminEmail = 'post@krsvr.no',
}) => {
  return (
    <EmailLayout
      previewText={`Bekreftelse på avmelding av ${teamName} – ${tournamentTitle}`}
      adminEmail={adminEmail}
      locale="no"
    >
      <Heading style={headingStyle}>Avmelding fra turnering</Heading>

      <Text style={paragraphStyle}>Hei {captainName},</Text>

      <Text style={paragraphStyle}>
        Dette er en bekreftelse på at påmeldingen for laget <strong>{teamName}</strong> til «{tournamentTitle}» nå er avmeldt.
      </Text>

      <Section style={detailsTableStyle}>
        <Text style={detailRowStyle}>
          <strong>Turnering:</strong> {tournamentTitle}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Lagnavn:</strong> {teamName}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Dato:</strong> {date}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Tidspunkt:</strong> kl. {time}
        </Text>
        {amountRefunded !== undefined && amountRefunded > 0 && (
          <Text style={detailRowStyle}>
            <strong>Refundert beløp:</strong> NOK {amountRefunded}
          </Text>
        )}
      </Section>

      <Text style={paragraphStyle}>
        Hvis dere ønsker å melde på et nytt lag eller booke en vanlig økt senere, finner dere ledige tider på{' '}
        <Link href="https://krsvr.no/booking" style={{ color: '#7c3aed' }}>
          krsvr.no/booking
        </Link>
        , eller dere kan kontakte oss på{' '}
        <Link href={`mailto:${adminEmail}`} style={{ color: '#7c3aed' }}>
          {adminEmail}
        </Link>
        .
      </Text>
    </EmailLayout>
  );
};

const headingStyle: React.CSSProperties = {
  fontSize: '20px',
  fontWeight: '700',
  color: '#111827',
  margin: '0 0 16px 0',
};

const paragraphStyle: React.CSSProperties = {
  fontSize: '14px',
  lineHeight: '1.6',
  color: '#374151',
  margin: '0 0 12px 0',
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

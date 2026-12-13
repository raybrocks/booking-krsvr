import * as React from 'react';
import { Heading, Text, Section, Link, Button } from '@react-email/components';
import { EmailLayout } from './EmailLayout';

export interface RosterReadyEmailProps {
  firstName: string;
  lastName: string;
  experienceTitle: string;
  date: string;
  time: string;
  players: number;
  squadCount: number;
  manageUrl: string;
  adminEmail?: string;
  locale?: 'no' | 'en';
}

export const RosterReadyEmail: React.FC<RosterReadyEmailProps> = ({
  firstName,
  lastName,
  experienceTitle,
  date,
  time,
  players,
  squadCount,
  manageUrl,
  adminEmail = 'post@krsvr.no',
  locale = 'no',
}) => {
  const isEn = locale === 'en';
  const safeSquads = Math.max(2, Number(squadCount) || 2);

  return (
    <EmailLayout
      previewText={
        isEn
          ? `Team setup ready (${safeSquads} teams) for ${experienceTitle} on ${date}`
          : `Laginndeling klar (${safeSquads} lag) til ${experienceTitle} den ${date}`
      }
      adminEmail={adminEmail}
      locale={locale}
    >
      <Heading style={headingStyle}>
        {isEn
          ? 'Player List & Team Setup Ready'
          : 'Navneliste og laginndeling er klar'}
      </Heading>

      <Text style={paragraphStyle}>
        {isEn ? `Hello ${firstName} ${lastName},` : `Hei ${firstName} ${lastName},`}
      </Text>

      <Text style={paragraphStyle}>
        {isEn ? (
          <>
            We look forward to welcoming you to KRS VR Arena on{' '}
            <strong>
              {date} at {time}
            </strong>{' '}
            ({players} participants / {experienceTitle}).
          </>
        ) : (
          <>
            Vi gleder oss til å ta imot dere hos KRS VR Arena{' '}
            <strong>
              {date} kl. {time}
            </strong>{' '}
            ({players} deltakere / {experienceTitle}).
          </>
        )}
      </Text>

      <Section style={calloutBoxStyle}>
        <Text style={calloutTitleStyle}>
          {isEn
            ? `Your group is set up with ${safeSquads} teams`
            : `Opplegget er satt opp med ${safeSquads} lag`}
        </Text>
        <Text style={calloutTextStyle}>
          {isEn
            ? `Our gamemaster has configured ${safeSquads} teams tailored to your group size and duration. You can now fill in first names or nicknames, customize team names, and assign players to teams — or let the system distribute players evenly at random.`
            : `Spillverten har nå klargjort lagoppsettet med ${safeSquads} lag tilpasset gruppestørrelsen og varigheten deres. Dere kan nå legge inn fornavn eller kallenavn, gi lagene egne navn og fordele deltakerne på lag — eller bruke knappen for å trekke tilfeldige lag.`}
        </Text>
        <Text style={calloutSubTextStyle}>
          {isEn
            ? 'You can adjust the number of participants and update the player list right up until arrival. Please note that late changes upon arrival may cause delays and result in reduced game time.'
            : 'Dere kan justere antall deltakere og navnelisten helt frem til ankomst. Vær oppmerksom på at sene endringer ved oppmøte kan skape forsinkelser i klargjøringen og medføre redusert spilletid.'}
        </Text>
        <Button href={manageUrl} style={primaryButtonStyle}>
          {isEn ? 'Fill in names & teams →' : 'Fyll ut navn og lag →'}
        </Button>
      </Section>

      <Section style={infoBoxStyle}>
        <Text style={infoBoxTitleStyle}>
          {isEn ? 'Practical Information' : 'Praktisk informasjon'}
        </Text>
        <Text style={infoBoxTextStyle}>
          <strong>{isEn ? 'Address:' : 'Adresse:'}</strong> Industrigata 12, 4632 Kristiansand (
          <Link href="https://maps.app.goo.gl/JdnDJvuqd3rX9cDb8" style={{ color: '#7c3aed' }}>
            Google Maps
          </Link>
          )
        </Text>
        <Text style={infoBoxTextStyle}>
          <strong>{isEn ? 'Arrival:' : 'Oppmøte:'}</strong>{' '}
          {isEn
            ? 'Please arrive on time so you do not lose any game time.'
            : 'Møt presist for å ikke miste spilletid.'}
        </Text>
      </Section>

      <Text style={footnoteStyle}>
        {isEn ? (
          <>
            If you need to change the time, program, or anything else about the arrangement, please reply to this email or contact us at{' '}
            <Link href={`mailto:${adminEmail}`} style={{ color: '#7c3aed' }}>
              {adminEmail}
            </Link>
            .
          </>
        ) : (
          <>
            Har dere spørsmål eller ønsker endringer i tidspunkt eller opplegg, kan du svare direkte på denne e-posten eller kontakte oss på{' '}
            <Link href={`mailto:${adminEmail}`} style={{ color: '#7c3aed' }}>
              {adminEmail}
            </Link>
            .
          </>
        )}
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
  margin: '4px 0',
  lineHeight: '1.5',
};

const footnoteStyle: React.CSSProperties = {
  fontSize: '12.5px',
  color: '#6b7280',
  marginTop: '24px',
  lineHeight: '1.5',
};

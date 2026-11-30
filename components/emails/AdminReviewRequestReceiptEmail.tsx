import * as React from 'react';
import { Heading, Text, Section, Button, Hr } from '@react-email/components';
import { EmailLayout } from './EmailLayout';
import { ReviewRequestBodyContent } from './ReviewRequestEmail';

export interface AdminReviewRequestReceiptEmailProps {
  recipientName: string;
  recipientEmail: string;
  date?: string;
  platform: 'tripadvisor' | 'google' | 'both';
  language?: 'no' | 'en';
  personalNote?: string;
  sentAt?: string;
  adminEmail?: string;
}

export const AdminReviewRequestReceiptEmail: React.FC<AdminReviewRequestReceiptEmailProps> = ({
  recipientName,
  recipientEmail,
  date,
  platform = 'both',
  language = 'no',
  personalNote,
  sentAt,
  adminEmail = 'post@krsvr.no',
}) => {
  const isEn = language === 'en';
  const platformLabel =
    platform === 'both'
      ? 'Tripadvisor & Google'
      : platform === 'tripadvisor'
      ? 'Tripadvisor'
      : 'Google';

  return (
    <EmailLayout
      previewText={`Kvittering: Omtaleforespørsel sendt til ${recipientName}`}
      adminEmail={adminEmail}
    >
      <Heading style={headingStyle}>Kvittering på utsendt omtaleforespørsel</Heading>

      <Text style={paragraphStyle}>
        Forespørsel om omtale har blitt sendt til <strong>{recipientName}</strong> (<span style={{ color: '#4b5563' }}>{recipientEmail}</span>) fra admin-panelet.
      </Text>

      {/* Oppsummeringstabell */}
      <Section style={detailsTableStyle}>
        <Text style={detailRowStyle}>
          <strong>Mottaker:</strong> {recipientName} &lt;{recipientEmail}&gt;
        </Text>
        {date && (
          <Text style={detailRowStyle}>
            <strong>Dato for booking:</strong> {date}
          </Text>
        )}
        <Text style={detailRowStyle}>
          <strong>Plattform(er):</strong> {platformLabel}
        </Text>
        <Text style={detailRowStyle}>
          <strong>Språk:</strong> {isEn ? 'Engelsk (English)' : 'Norsk'}
        </Text>
        {sentAt && (
          <Text style={detailRowStyle}>
            <strong>Sendt:</strong> {sentAt}
          </Text>
        )}
      </Section>

      <Hr style={dividerStyle} />

      {/* Kopi av utsendt e-post */}
      <Text style={copyLabelStyle}>Kopi av e-posten kunden mottok:</Text>

      <Section style={previewBoxStyle}>
        <ReviewRequestBodyContent
          firstName={recipientName.split(' ')[0] || ''}
          platform={platform}
          language={language}
          personalNote={personalNote}
          variant="receipt"
        />
      </Section>

      <Section style={{ textAlign: 'center', marginTop: '24px' }}>
        <Button href="https://krsvr.no/admin" style={adminLinkButtonStyle}>
          Åpne Admin-panel &rarr;
        </Button>
      </Section>
    </EmailLayout>
  );
};

const headingStyle: React.CSSProperties = {
  fontSize: '20px',
  fontWeight: '700',
  color: '#111827',
  margin: '0 0 14px 0',
};

const paragraphStyle: React.CSSProperties = {
  fontSize: '14px',
  lineHeight: '1.5',
  color: '#374151',
  margin: '0 0 16px 0',
};

const detailsTableStyle: React.CSSProperties = {
  backgroundColor: '#f9fafb',
  border: '1px solid #e5e7eb',
  borderRadius: '8px',
  padding: '16px',
  margin: '0 0 16px 0',
};

const detailRowStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#1f2937',
  margin: '0 0 6px 0',
  lineHeight: '1.4',
};

const copyLabelStyle: React.CSSProperties = {
  fontSize: '11px',
  fontWeight: '700',
  letterSpacing: '0.05em',
  textTransform: 'uppercase',
  color: '#6b7280',
  margin: '0 0 8px 0',
};

const previewBoxStyle: React.CSSProperties = {
  backgroundColor: '#ffffff',
  border: '1px solid #e5e7eb',
  borderRadius: '8px',
  padding: '20px',
  margin: '0 0 16px 0',
};

const dividerStyle: React.CSSProperties = {
  borderColor: '#e5e7eb',
  margin: '20px 0',
};

const adminLinkButtonStyle: React.CSSProperties = {
  backgroundColor: '#111827',
  color: '#ffffff',
  fontSize: '13px',
  fontWeight: '600',
  textDecoration: 'none',
  padding: '10px 20px',
  borderRadius: '6px',
  display: 'inline-block',
};

export default AdminReviewRequestReceiptEmail;

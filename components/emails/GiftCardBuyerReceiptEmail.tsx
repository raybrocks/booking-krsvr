import * as React from 'react';
import { Heading, Text, Section, Link, Button, Hr } from '@react-email/components';
import { EmailLayout } from './EmailLayout';

export interface GiftCardBuyerReceiptEmailProps {
  buyerName: string;
  code: string;
  initialAmount: number;
  targetPersons: number;
  expiresAt: string;
  recipientEmail: string;
  recipientName?: string | null;
  senderName?: string | null;
  greetingMessage?: string | null;
  scheduledSendLabel?: string | null;
  paymentRef?: string | null;
  imageDownloadUrl?: string;
  printUrl?: string;
  locale?: 'no' | 'en';
}

export const GiftCardBuyerReceiptEmail: React.FC<GiftCardBuyerReceiptEmailProps> = ({
  buyerName,
  code,
  initialAmount,
  targetPersons,
  expiresAt,
  recipientEmail,
  recipientName,
  senderName,
  greetingMessage,
  scheduledSendLabel,
  paymentRef,
  imageDownloadUrl = `https://www.krsvr.no/api/gift-cards/image/${code}?download=1`,
  printUrl = `https://www.krsvr.no/gavekort/print/${code}`,
  locale = 'no',
}) => {
  const isEn = locale === 'en';
  const formattedAmount = Math.round(initialAmount).toLocaleString('nb-NO');
  const isScheduled = Boolean(scheduledSendLabel);

  return (
    <EmailLayout
      previewText={
        isEn
          ? `Gift card receipt (${code}) – delivery to ${recipientEmail}`
          : `Kvittering for gavekort (${code}) – utsendelse til ${recipientEmail}`
      }
      locale={locale}
    >
      <Heading style={headingStyle}>
        {isEn ? 'Thank you for your gift card order' : 'Kvittering for kjøp av gavekort'}
      </Heading>

      <Text style={paragraphStyle}>
        {isEn
          ? `Hi ${buyerName}, your payment is confirmed. Below is your purchase receipt and delivery overview. You also have direct links to download or print the gift card as a backup.`
          : `Hei ${buyerName}, betalingen din er bekreftet. Nedenfor finner du kjøpskvittering og leveringsstatus for gaven, samt lenker til nedlasting og utskrift som sikkerhetskopi.`}
      </Text>

      <Section style={summaryBoxStyle}>
        <Text style={summaryTitleStyle}>
          {isEn ? 'DELIVERY STATUS' : 'LEVERINGSSTATUS'}
        </Text>
        <Text style={statusValueStyle}>
          {isScheduled
            ? isEn
              ? `Scheduled for ${recipientEmail} on ${scheduledSendLabel}`
              : `Planlagt sendt til ${recipientEmail} · ${scheduledSendLabel}`
            : isEn
              ? `Sent immediately to ${recipientEmail}`
              : `Sendt umiddelbart til ${recipientEmail}`}
        </Text>

        <Hr style={innerHrStyle} />

        <Text style={detailLineStyle}>
          <strong>{isEn ? 'Gift card:' : 'Gavekort:'}</strong>{' '}
          {targetPersons} {targetPersons === 1 ? (isEn ? 'person' : 'person') : isEn ? 'persons' : 'personer'} ({formattedAmount} kr)
        </Text>
        <Text style={detailLineStyle}>
          <strong>{isEn ? 'Code:' : 'Kode:'}</strong>{' '}
          <span style={codeInlineStyle}>{code}</span>
        </Text>
        <Text style={detailLineStyle}>
          <strong>{isEn ? 'Valid until:' : 'Gyldig til:'}</strong> {expiresAt}
          {isScheduled ? (isEn ? ' (12 months from delivery)' : ' (12 mnd fra utsendelsesdato)') : ''}
        </Text>
        {recipientName && (
          <Text style={detailLineStyle}>
            <strong>{isEn ? 'To:' : 'Til:'}</strong> {recipientName}
          </Text>
        )}
        {senderName && (
          <Text style={detailLineStyle}>
            <strong>{isEn ? 'From:' : 'Fra:'}</strong> {senderName}
          </Text>
        )}
        {greetingMessage && (
          <Text style={quoteLineStyle}>&ldquo;{greetingMessage}&rdquo;</Text>
        )}
        {paymentRef && (
          <Text style={metaLineStyle}>
            {isEn ? 'Order reference:' : 'Ordrereferanse:'} {paymentRef}
          </Text>
        )}
      </Section>

      <Section style={{ textAlign: 'center', margin: '24px 0 14px 0' }}>
        <Button href={imageDownloadUrl} style={primaryButtonStyle}>
          {isEn
            ? 'Download Photo Card Backup (10 × 15 cm PNG)'
            : 'Last ned fotokort som kopi (10 × 15 cm PNG)'}
        </Button>
      </Section>

      <Section style={{ textAlign: 'center', marginBottom: '20px' }}>
        <Link href={printUrl} style={secondaryLinkStyle}>
          {isEn ? 'Open A4 print view' : 'Åpne utskriftsvisning (A4)'}
        </Link>
      </Section>

      <Text style={noteTextStyle}>
        {isEn
          ? 'If you need to adjust anything before delivery, reply to this email or contact post@krsvr.no.'
          : 'Trenger du å endre mottaker eller utsendelsestidspunkt før gaven sendes? Svar på denne e-posten, så hjelper vi deg.'}
      </Text>
    </EmailLayout>
  );
};

const headingStyle: React.CSSProperties = {
  fontSize: '22px',
  fontWeight: 'bold',
  color: '#111827',
  margin: '0 0 14px 0',
  letterSpacing: '-0.3px',
};

const paragraphStyle: React.CSSProperties = {
  fontSize: '14px',
  lineHeight: '22px',
  color: '#374151',
  margin: '0 0 20px 0',
};

const summaryBoxStyle: React.CSSProperties = {
  backgroundColor: '#0A0A0D',
  border: '1px solid #C9A45C',
  borderRadius: '12px',
  padding: '20px 22px',
  margin: '16px 0',
};

const summaryTitleStyle: React.CSSProperties = {
  fontSize: '10px',
  fontWeight: 'bold',
  letterSpacing: '1.8px',
  color: '#D4AF37',
  margin: '0 0 6px 0',
};

const statusValueStyle: React.CSSProperties = {
  fontSize: '15px',
  fontWeight: 'bold',
  color: '#FAF6EE',
  margin: '0 0 12px 0',
};

const innerHrStyle: React.CSSProperties = {
  borderColor: '#3D321B',
  margin: '12px 0 14px 0',
};

const detailLineStyle: React.CSSProperties = {
  fontSize: '13px',
  lineHeight: '20px',
  color: '#E4E4E7',
  margin: '0 0 6px 0',
};

const codeInlineStyle: React.CSSProperties = {
  fontFamily: 'monospace',
  color: '#E5C77B',
  fontWeight: 'bold',
};

const quoteLineStyle: React.CSSProperties = {
  fontFamily: 'Georgia, "Times New Roman", serif',
  fontSize: '13px',
  lineHeight: '20px',
  color: '#EFE6D2',
  fontStyle: 'italic',
  margin: '10px 0 4px 0',
};

const metaLineStyle: React.CSSProperties = {
  fontSize: '11px',
  color: '#9CA3AF',
  margin: '10px 0 0 0',
};

const primaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#111114',
  border: '1px solid #C9A45C',
  color: '#E5C77B',
  fontSize: '14px',
  fontWeight: 'bold',
  padding: '13px 24px',
  borderRadius: '9999px',
  textDecoration: 'none',
  display: 'inline-block',
};

const secondaryLinkStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#8C6D2E',
  textDecoration: 'underline',
  fontWeight: '600',
};

const noteTextStyle: React.CSSProperties = {
  fontSize: '12px',
  lineHeight: '19px',
  color: '#6b7280',
  marginTop: '14px',
};

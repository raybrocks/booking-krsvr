import * as React from 'react';
import { Heading, Text, Section, Link, Button, Hr, Img } from '@react-email/components';
import { EmailLayout } from './EmailLayout';

export interface GiftCardCustomerEmailProps {
  buyerName: string;
  code: string;
  initialAmount: number;
  targetPersons: number;
  expiresAt: string;
  recipientName?: string | null;
  senderName?: string | null;
  greetingMessage?: string | null;
  variant?: 'self' | 'recipient';
  imageDownloadUrl?: string;
  printUrl?: string;
  bookingUrl?: string;
  locale?: 'no' | 'en';
}

export const GiftCardCustomerEmail: React.FC<GiftCardCustomerEmailProps> = ({
  buyerName,
  code,
  initialAmount,
  targetPersons,
  expiresAt,
  recipientName,
  senderName,
  greetingMessage,
  variant = 'self',
  imageDownloadUrl = `https://www.krsvr.no/api/gift-cards/image/${code}?download=1`,
  printUrl = `https://www.krsvr.no/gavekort/print/${code}`,
  bookingUrl = 'https://www.krsvr.no/booking',
  locale = 'no',
}) => {
  const isEn = locale === 'en';
  const isRecipient = variant === 'recipient';
  const formattedAmount = Math.round(initialAmount).toLocaleString('nb-NO');
  const displaySender = (senderName || buyerName || '').trim();
  const displayRecipient = (recipientName || '').trim();

  const previewText = isRecipient
    ? isEn
      ? `You received a gift card for KRS VR Arena (${code})`
      : `${displaySender ? `${displaySender} har sendt deg` : 'Du har fått'} et gavekort på KRS VR Arena`
    : isEn
      ? `Your gift card from KRS VR Arena (${code})`
      : `Ditt gavekort fra KRS VR Arena (${code})`;

  const heading = isRecipient
    ? isEn
      ? 'You have received a gift card'
      : 'Du har fått et gavekort'
    : isEn
      ? 'Thank you for your gift card purchase'
      : 'Ditt gavekort fra KRS VR Arena';

  const introText = isRecipient
    ? isEn
      ? `Hi${displayRecipient ? ` ${displayRecipient}` : ''}, ${displaySender || 'someone'} has sent you a gift card for wireless VR experiences together at KRS VR Arena in Kristiansand.`
      : `Hei${displayRecipient ? ` ${displayRecipient}` : ''}, ${displaySender ? `${displaySender} har` : 'du har fått'} sendt deg et gavekort på opplevelser sammen hos KRS VR Arena i Kristiansand.`
    : isEn
      ? `Hi ${buyerName}, thank you for your order. Your gift card is ready below—forward this email, open the A4 print view, or download the 10 × 15 cm PNG for photo printing.`
      : `Hei ${buyerName}, takk for handelen. Gavekortet er klart nedenfor og kan videresendes på e-post, skrives ut på A4 eller lastes ned som høyoppløselig fotokort (10 × 15 cm PNG).`;

  return (
    <EmailLayout previewText={previewText} locale={locale}>
      <Heading style={headingStyle}>{heading}</Heading>

      <Text style={paragraphStyle}>{introText}</Text>

      {/* Classic Black & Gold Gift Card Box */}
      <Section style={cardOuterFrameStyle}>
        <Section style={cardInnerFrameStyle}>
          <Section style={cardHeaderRowStyle}>
            <Img
              src="https://krsvr.no/krsvrarena_logo_hvit.png"
              alt="KRS VR Arena"
              width="108"
              height="56"
              style={cardLogoStyle}
            />
            <Text style={cardBadgeStyle}>
              {isEn ? 'GIFT CERTIFICATE · TOGETHER' : 'GAVEKORT · OPPLEVELSER SAMMEN'}
            </Text>
          </Section>

          <Hr style={goldRuleStyle} />

          <Section style={cardCenterStyle}>
            <Text style={cardValueLabelStyle}>
              {isEn ? 'GIFT VALUE' : 'GAVEKORTVERDI'}
            </Text>
            <Text style={cardValueStyle}>
              {targetPersons > 0
                ? isEn
                  ? `${targetPersons} ${targetPersons === 1 ? 'person' : 'persons'} · ${formattedAmount} NOK`
                  : `${targetPersons} ${targetPersons === 1 ? 'person' : 'personer'} · ${formattedAmount} kr`
                : `${formattedAmount} kr`}
            </Text>
            <Text style={cardSubTitleStyle}>
              {isEn
                ? 'Valid for any VR experience at KRS VR Arena'
                : 'Gjelder valgfri VR-opplevelse hos KRS VR Arena'}
            </Text>
          </Section>

          {(displayRecipient || displaySender || greetingMessage) && (
            <Section style={greetingBoxStyle}>
              {displayRecipient && (
                <Text style={cardFieldStyle}>
                  <span style={cardFieldLabelStyle}>{isEn ? 'To:' : 'Til:'}</span>{' '}
                  {displayRecipient}
                </Text>
              )}
              {displaySender && (
                <Text style={cardFieldStyle}>
                  <span style={cardFieldLabelStyle}>{isEn ? 'From:' : 'Fra:'}</span>{' '}
                  {displaySender}
                </Text>
              )}
              {greetingMessage && (
                <Text style={greetingTextStyle}>&ldquo;{greetingMessage}&rdquo;</Text>
              )}
            </Section>
          )}

          <Section style={codeBoxStyle}>
            <Text style={codeLabelStyle}>
              {isEn ? 'GIFT CARD CODE' : 'GAVEKORTKODE'}
            </Text>
            <Text style={codeValueStyle}>{code}</Text>
            <Text style={expiryStyle}>
              {isEn ? `Valid until: ${expiresAt}` : `Gyldig til: ${expiresAt}`}
            </Text>
          </Section>
        </Section>
      </Section>

      {/* Primary Actions */}
      <Section style={{ textAlign: 'center', margin: '26px 0 14px 0' }}>
        <Button href={isRecipient ? bookingUrl : imageDownloadUrl} style={primaryButtonStyle}>
          {isRecipient
            ? isEn
              ? 'Book your VR experience'
              : 'Book din opplevelse'
            : isEn
              ? 'Download Photo Card (10 × 15 cm PNG)'
              : 'Last ned fotokort (10 × 15 cm PNG)'}
        </Button>
      </Section>

      <Section style={{ textAlign: 'center', marginBottom: '26px' }}>
        {isRecipient ? (
          <>
            <Link href={imageDownloadUrl} style={secondaryLinkStyle}>
              {isEn ? 'Download Photo Card (PNG)' : 'Last ned fotokort (10 × 15 cm PNG)'}
            </Link>
            <span style={{ color: '#9ca3af', margin: '0 10px' }}>&bull;</span>
            <Link href={printUrl} style={secondaryLinkStyle}>
              {isEn ? 'Open A4 Print View' : 'Åpne A4-utskrift'}
            </Link>
          </>
        ) : (
          <>
            <Link href={printUrl} style={secondaryLinkStyle}>
              {isEn ? 'Open A4 Print View' : 'Åpne utskriftsvisning (A4)'}
            </Link>
            <span style={{ color: '#9ca3af', margin: '0 10px' }}>&bull;</span>
            <Link href={bookingUrl} style={secondaryLinkStyle}>
              {isEn ? 'Go to booking' : 'Gå til booking'}
            </Link>
          </>
        )}
      </Section>

      <Hr style={hrStyle} />

      {/* Instructions */}
      <Heading as="h3" style={subHeadingStyle}>
        {isEn ? 'How to use the gift card:' : 'Slik brukes gavekortet:'}
      </Heading>
      <Text style={listTextStyle}>
        {isEn
          ? '1. Visit www.krsvr.no/en/booking and choose your experience, date, and time.'
          : '1. Gå inn på www.krsvr.no/booking og velg ønsket opplevelse, dato og klokkeslett.'}
      </Text>
      <Text style={listTextStyle}>
        {isEn
          ? `2. Enter the code ${code} in the gift card field during checkout.`
          : `2. Tast inn koden ${code} i gavekortfeltet ved bestilling.`}
      </Text>
      <Text style={listTextStyle}>
        {isEn
          ? '3. If your group is larger than the card covers, you simply pay the difference online or in the arena. If you are fewer, the remaining balance stays on the code until the expiry date.'
          : '3. Blir dere flere enn gavekortet dekker, betaler dere bare differansen ved utsjekk eller ved oppmøte. Blir dere færre, blir restbeløpet stående på koden frem til utløpsdatoen.'}
      </Text>

      <Text style={footerNoteStyle}>
        {isEn
          ? 'We look forward to welcoming you to KRS VR Arena at Lund in Kristiansand.'
          : 'Vi gleder oss til å ta imot dere hos KRS VR Arena på Lund i Kristiansand.'}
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
  margin: '0 0 22px 0',
};

const cardOuterFrameStyle: React.CSSProperties = {
  backgroundColor: '#0A0A0D',
  border: '1px solid #C9A45C',
  borderRadius: '14px',
  padding: '8px',
  margin: '20px 0',
};

const cardInnerFrameStyle: React.CSSProperties = {
  backgroundColor: '#0A0A0D',
  border: '1px solid #6E582B',
  borderRadius: '10px',
  padding: '24px 22px',
};

const cardHeaderRowStyle: React.CSSProperties = {
  textAlign: 'center',
  paddingBottom: '12px',
};

const cardLogoStyle: React.CSSProperties = {
  display: 'inline-block',
  margin: '0 auto 10px auto',
  border: '0',
};

const cardBadgeStyle: React.CSSProperties = {
  fontSize: '10px',
  fontWeight: 'bold',
  letterSpacing: '2.2px',
  color: '#D4AF37',
  margin: '0',
  textTransform: 'uppercase',
};

const goldRuleStyle: React.CSSProperties = {
  borderColor: '#524221',
  margin: '14px 0 18px 0',
};

const cardCenterStyle: React.CSSProperties = {
  textAlign: 'center',
  marginBottom: '16px',
};

const cardValueLabelStyle: React.CSSProperties = {
  fontSize: '10px',
  fontWeight: 'bold',
  letterSpacing: '2px',
  color: '#A18F67',
  margin: '0 0 6px 0',
};

const cardValueStyle: React.CSSProperties = {
  fontFamily: 'Georgia, "Times New Roman", serif',
  fontSize: '26px',
  fontWeight: 'bold',
  color: '#FAF6EE',
  margin: '0 0 6px 0',
};

const cardSubTitleStyle: React.CSSProperties = {
  fontSize: '12px',
  color: '#A1A1AA',
  margin: 0,
};

const greetingBoxStyle: React.CSSProperties = {
  backgroundColor: '#121216',
  border: '1px solid #3D321B',
  borderRadius: '8px',
  padding: '14px 16px',
  margin: '16px 0',
};

const cardFieldStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#F4F4F5',
  margin: '0 0 6px 0',
};

const cardFieldLabelStyle: React.CSSProperties = {
  color: '#C9A45C',
  fontWeight: 'bold',
};

const greetingTextStyle: React.CSSProperties = {
  fontFamily: 'Georgia, "Times New Roman", serif',
  fontSize: '14px',
  lineHeight: '21px',
  color: '#EFE6D2',
  fontStyle: 'italic',
  margin: '8px 0 0 0',
};

const codeBoxStyle: React.CSSProperties = {
  backgroundColor: '#121218',
  border: '1px solid #8C6D2E',
  borderRadius: '10px',
  padding: '16px',
  textAlign: 'center',
  marginTop: '14px',
};

const codeLabelStyle: React.CSSProperties = {
  fontSize: '10px',
  fontWeight: 'bold',
  letterSpacing: '1.8px',
  color: '#A18F67',
  margin: '0 0 6px 0',
};

const codeValueStyle: React.CSSProperties = {
  fontSize: '22px',
  fontWeight: 'bold',
  letterSpacing: '3px',
  color: '#E5C77B',
  fontFamily: 'monospace',
  margin: '0 0 6px 0',
};

const expiryStyle: React.CSSProperties = {
  fontSize: '11px',
  color: '#9CA3AF',
  margin: 0,
};

const primaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#111114',
  border: '1px solid #C9A45C',
  color: '#E5C77B',
  fontSize: '14px',
  fontWeight: 'bold',
  padding: '13px 26px',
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

const hrStyle: React.CSSProperties = {
  borderColor: '#e5e7eb',
  margin: '24px 0',
};

const subHeadingStyle: React.CSSProperties = {
  fontSize: '15px',
  fontWeight: 'bold',
  color: '#111827',
  margin: '0 0 10px 0',
};

const listTextStyle: React.CSSProperties = {
  fontSize: '13px',
  lineHeight: '20px',
  color: '#4b5563',
  margin: '0 0 8px 0',
};

const footerNoteStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#6b7280',
  marginTop: '20px',
  fontStyle: 'italic',
};

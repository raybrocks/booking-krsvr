import * as React from 'react';
import { Heading, Text, Section, Link, Button, Hr } from '@react-email/components';
import { EmailLayout } from './EmailLayout';
import { getReviewRequestCopy } from '@/lib/review-request-copy';

export interface ReviewRequestEmailProps {
  firstName: string;
  date?: string;
  platform: 'tripadvisor' | 'google' | 'both';
  language?: 'no' | 'en';
  personalNote?: string;
  adminEmail?: string;
}

const TRIPADVISOR_URL = 'https://no.tripadvisor.com/UserReviewEdit-g190492-d34257006-Krs_VR_Arena-Kristiansand_Vest_Agder_Southern_Norway.html';
const GOOGLE_REVIEW_URL = 'https://g.page/r/CfC9vWzS0yO-EBM/review';

export interface ReviewRequestBodyContentProps {
  firstName: string;
  platform?: 'tripadvisor' | 'google' | 'both';
  language?: 'no' | 'en';
  personalNote?: string;
  variant?: 'customer' | 'receipt';
}

export const ReviewRequestBodyContent: React.FC<ReviewRequestBodyContentProps> = ({
  firstName,
  platform = 'both',
  language = 'no',
  personalNote,
  variant = 'customer',
}) => {
  const isEn = language === 'en';
  const isReceipt = variant === 'receipt';
  const copy = getReviewRequestCopy(firstName, language);
  const trimmedNote = (personalNote || '').trim();

  const currentHeadingStyle = isReceipt ? receiptHeadingStyle : headingStyle;
  const currentParagraphStyle = isReceipt ? receiptParagraphStyle : paragraphStyle;
  const currentListStyle = isReceipt ? receiptListStyle : listStyle;

  return (
    <>
      <Heading style={currentHeadingStyle}>{copy.heading}</Heading>

      {trimmedNote && (
        <Text style={{ ...currentParagraphStyle, whiteSpace: 'pre-line' }}>
          {trimmedNote}
        </Text>
      )}

      {copy.paragraphs.map((text, index) => (
        <Text key={index} style={currentParagraphStyle}>
          {text}
        </Text>
      ))}

      <Text style={{ ...currentParagraphStyle, marginBottom: '8px' }}>{copy.listIntro}</Text>

      <ul style={currentListStyle}>
        {copy.bullets.map((bullet, index) => (
          <li
            key={index}
            style={
              index === copy.bullets.length - 1
                ? { ...listItemStyle, marginBottom: 0 }
                : listItemStyle
            }
          >
            <strong>{bullet.bold}</strong>
            {bullet.rest}
          </li>
        ))}
      </ul>

      {/* Button Section */}
      <Section style={isReceipt ? receiptButtonContainerStyle : buttonContainerStyle}>
        {(platform === 'tripadvisor' || platform === 'both') && (
          <Section style={isReceipt ? { marginBottom: '10px' } : singleButtonWrapperStyle}>
            <Button
              href={TRIPADVISOR_URL}
              style={isReceipt ? receiptTripadvisorButtonStyle : tripadvisorButtonStyle}
            >
              ★ {copy.tripadvisorButton}
            </Button>
            {!isReceipt && (
              <Text style={microTextStyle}>
                {isEn ? 'Rated on Tripadvisor' : 'Anbefalt på Tripadvisor'}
              </Text>
            )}
          </Section>
        )}

        {(platform === 'google' || platform === 'both') && (
          <Section style={isReceipt ? undefined : singleButtonWrapperStyle}>
            <Button
              href={GOOGLE_REVIEW_URL}
              style={isReceipt ? receiptGoogleButtonStyle : googleButtonStyle}
            >
              ★ {copy.googleButton}
            </Button>
            {!isReceipt && (
              <Text style={microTextStyle}>
                {isEn ? 'Google Maps Review' : 'Google Maps Anmeldelse'}
              </Text>
            )}
          </Section>
        )}
      </Section>
    </>
  );
};

export const ReviewRequestEmail: React.FC<ReviewRequestEmailProps> = ({
  firstName,
  platform = 'both',
  language = 'no',
  personalNote,
  adminEmail = 'post@krsvr.no',
}) => {
  const isEn = language === 'en';

  const previewText = isEn
    ? `How was your visit to KRS VR Arena? Share your experience with us.`
    : `Hvordan var oppholdet ditt hos KRS VR Arena? Del gjerne din opplevelse.`;

  return (
    <EmailLayout previewText={previewText} adminEmail={adminEmail}>
      <ReviewRequestBodyContent
        firstName={firstName}
        platform={platform}
        language={language}
        personalNote={personalNote}
        variant="customer"
      />

      <Hr style={dividerStyle} />

      <Text style={supportTextStyle}>
        {isEn ? (
          <>
            Had any issues or feedback you would like to share directly with us? Feel free to reply directly to this email or contact us at{' '}
            <Link href={`mailto:${adminEmail}`} style={linkStyle}>{adminEmail}</Link>.
          </>
        ) : (
          <>
            Var det noe som ikke sto til forventningene, eller har du innspill du ønsker å dele direkte med oss? Svar gjerne direkte på denne e-posten eller skriv til oss på{' '}
            <Link href={`mailto:${adminEmail}`} style={linkStyle}>{adminEmail}</Link>.
          </>
        )}
      </Text>
    </EmailLayout>
  );
};

const headingStyle: React.CSSProperties = {
  fontSize: '22px',
  fontWeight: '600',
  color: '#111827',
  margin: '0 0 16px 0',
  lineHeight: '1.3',
};

const receiptHeadingStyle: React.CSSProperties = {
  fontSize: '18px',
  fontWeight: '600',
  color: '#111827',
  margin: '0 0 12px 0',
  lineHeight: '1.3',
};

const paragraphStyle: React.CSSProperties = {
  fontSize: '15px',
  color: '#374151',
  lineHeight: '1.6',
  margin: '0 0 16px 0',
};

const receiptParagraphStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#4b5563',
  lineHeight: '1.5',
  margin: '0 0 12px 0',
};

const listStyle: React.CSSProperties = {
  fontSize: '15px',
  color: '#374151',
  lineHeight: '1.6',
  margin: '0 0 18px 0',
  paddingLeft: '20px',
};

const receiptListStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#4b5563',
  lineHeight: '1.5',
  margin: '0 0 14px 0',
  paddingLeft: '18px',
};

const listItemStyle: React.CSSProperties = {
  marginBottom: '6px',
};

const buttonContainerStyle: React.CSSProperties = {
  margin: '28px 0 24px 0',
  textAlign: 'center',
};

const receiptButtonContainerStyle: React.CSSProperties = {
  textAlign: 'center',
  margin: '20px 0 10px 0',
};

const singleButtonWrapperStyle: React.CSSProperties = {
  margin: '0 0 16px 0',
};

const tripadvisorButtonStyle: React.CSSProperties = {
  backgroundColor: '#00aa6c',
  color: '#ffffff',
  fontSize: '15px',
  fontWeight: '600',
  textDecoration: 'none',
  padding: '13px 26px',
  borderRadius: '8px',
  display: 'inline-block',
  boxShadow: '0 2px 4px rgba(0, 170, 108, 0.25)',
};

const receiptTripadvisorButtonStyle: React.CSSProperties = {
  backgroundColor: '#00aa6c',
  color: '#ffffff',
  fontSize: '13px',
  fontWeight: '600',
  textDecoration: 'none',
  padding: '10px 20px',
  borderRadius: '6px',
  display: 'inline-block',
};

const googleButtonStyle: React.CSSProperties = {
  backgroundColor: '#1a73e8',
  color: '#ffffff',
  fontSize: '15px',
  fontWeight: '600',
  textDecoration: 'none',
  padding: '13px 26px',
  borderRadius: '8px',
  display: 'inline-block',
  boxShadow: '0 2px 4px rgba(26, 115, 232, 0.25)',
};

const receiptGoogleButtonStyle: React.CSSProperties = {
  backgroundColor: '#1a73e8',
  color: '#ffffff',
  fontSize: '13px',
  fontWeight: '600',
  textDecoration: 'none',
  padding: '10px 20px',
  borderRadius: '6px',
  display: 'inline-block',
};

const microTextStyle: React.CSSProperties = {
  fontSize: '11px',
  color: '#6b7280',
  margin: '6px 0 0 0',
};

const dividerStyle: React.CSSProperties = {
  borderColor: '#e5e7eb',
  margin: '28px 0 20px 0',
};

const supportTextStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#6b7280',
  lineHeight: '1.5',
  margin: 0,
};

const linkStyle: React.CSSProperties = {
  color: '#7c3aed',
  textDecoration: 'none',
};

export default ReviewRequestEmail;

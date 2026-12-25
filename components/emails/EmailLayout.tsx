import * as React from 'react';
import { Html, Head, Body, Container, Section, Text, Link, Hr, Img } from '@react-email/components';

interface EmailLayoutProps {
  previewText?: string;
  children: React.ReactNode;
  adminEmail?: string;
  locale?: "no" | "en";
  headerAlign?: "left" | "center";
  headerEditionLabel?: string;
  heroBanner?: React.ReactNode;
  surfaceVariant?: "default" | "classic";
}

export const EmailLayout: React.FC<EmailLayoutProps> = ({
  previewText,
  children,
  adminEmail = 'post@krsvr.no',
  locale = 'no',
  headerAlign = 'left',
  headerEditionLabel,
  heroBanner,
  surfaceVariant = 'default',
}) => {
  const isEn = locale === 'en';
  const isClassic = surfaceVariant === 'classic';
  const isCentered = headerAlign === 'center';

  return (
    <Html lang={isEn ? 'en' : 'no'}>
      <Head />
      <Body style={isClassic ? classicMainStyle : mainStyle}>
        {previewText && (
          <Text
            style={{
              display: 'none',
              fontSize: '1px',
              color: isClassic ? '#f4f4f2' : '#ffffff',
              lineHeight: '1px',
              maxHeight: '0px',
              maxWidth: '0px',
              opacity: 0,
              overflow: 'hidden',
              margin: 0,
            }}
          >
            {previewText}
          </Text>
        )}
        <Container style={isClassic ? classicContainerStyle : containerStyle}>
          {/* Clean Website Header */}
          <Section
            style={{
              ...(isClassic ? classicHeaderStyle : headerStyle),
              textAlign: isCentered ? 'center' : 'left',
            }}
          >
            <Link
              href={isEn ? 'https://krsvr.no/en' : 'https://krsvr.no'}
              style={{ textDecoration: 'none', display: 'inline-block' }}
            >
              <Img
                src="https://krsvr.no/krsvrarena_logo_sort.png"
                alt="KRS VR ARENA"
                width={isClassic ? '148' : '140'}
                height={isClassic ? '36' : '34'}
                style={{
                  ...logoImgStyle,
                  maxWidth: isClassic ? '148px' : '140px',
                  margin: isCentered ? '0 auto' : '0',
                }}
              />
            </Link>
            {headerEditionLabel && (
              <Text style={editionLabelStyle}>{headerEditionLabel}</Text>
            )}
          </Section>

          {/* Optional full-bleed hero image (classic Mailchimp style) */}
          {heroBanner}

          {/* Main Content */}
          <Section style={isClassic ? classicContentStyle : contentStyle}>
            {children}
          </Section>

          {/* Footer */}
          <Hr style={isClassic ? classicHrStyle : hrStyle} />
          <Section style={isClassic ? classicFooterStyle : footerStyle}>
            <Text style={footerTextStyle}>
              <strong>Krs VR Arena AS</strong> &bull; {isEn ? 'Org. no.: 936318878 MVA' : 'Org.nr: 936318878 MVA'}<br />
              Industrigata 12, 4632 Kristiansand{isEn ? ', Norway' : ''}<br />
              {isEn ? 'Phone:' : 'Telefon:'}{' '}
              <Link href="tel:+4740828302" style={isClassic ? classicLinkStyle : linkStyle}>
                +47 408 28 302
              </Link>{' '}
              &bull; {isEn ? 'Email:' : 'E-post:'}{' '}
              <Link href={`mailto:${adminEmail}`} style={isClassic ? classicLinkStyle : linkStyle}>
                {adminEmail}
              </Link>
            </Text>
            <Section style={socialLinksStyle}>
              <Link href="https://maps.app.goo.gl/JdnDJvuqd3rX9cDb8" style={socialLinkItem}>
                Google Maps
              </Link>
              <Link href={isEn ? 'https://krsvr.no/en/faq' : 'https://krsvr.no/faq'} style={socialLinkItem}>
                {isEn ? 'Frequently Asked Questions (FAQ)' : 'Ofte stilte spørsmål (FAQ)'}
              </Link>
              <Link href={isEn ? 'https://krsvr.no/en' : 'https://krsvr.no'} style={socialLinkItem}>
                krsvr.no
              </Link>
            </Section>
          </Section>
        </Container>
      </Body>
    </Html>
  );
};

const mainStyle: React.CSSProperties = {
  backgroundColor: '#f3f4f6',
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  margin: 0,
  padding: '32px 12px',
};

const classicMainStyle: React.CSSProperties = {
  backgroundColor: '#f4f4f2',
  fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  margin: 0,
  padding: '28px 12px',
};

const containerStyle: React.CSSProperties = {
  backgroundColor: '#ffffff',
  margin: '0 auto',
  maxWidth: '600px',
  borderRadius: '12px',
  overflow: 'hidden',
  border: '1px solid #e5e7eb',
  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
};

const classicContainerStyle: React.CSSProperties = {
  backgroundColor: '#ffffff',
  margin: '0 auto',
  maxWidth: '600px',
  borderRadius: '6px',
  overflow: 'hidden',
  border: '1px solid #e5e5e0',
};

const headerStyle: React.CSSProperties = {
  backgroundColor: '#ffffff',
  padding: '28px 32px 20px 32px',
  textAlign: 'left',
  borderBottom: '1px solid #f0f0f2',
};

const classicHeaderStyle: React.CSSProperties = {
  backgroundColor: '#ffffff',
  padding: '26px 28px 20px 28px',
  borderBottom: '1px solid #e5e5e0',
};

const editionLabelStyle: React.CSSProperties = {
  margin: '10px 0 0 0',
  fontSize: '11px',
  fontWeight: '600',
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: '#6b7280',
  lineHeight: '1.3',
};

const logoImgStyle: React.CSSProperties = {
  display: 'block',
  maxWidth: '140px',
  height: 'auto',
  border: '0',
  outline: 'none',
};

const contentStyle: React.CSSProperties = {
  padding: '32px',
  color: '#1f2937',
};

const classicContentStyle: React.CSSProperties = {
  padding: '30px 32px 28px 32px',
  color: '#1f2937',
};

const hrStyle: React.CSSProperties = {
  borderColor: '#f1f2f4',
  margin: '0',
};

const classicHrStyle: React.CSSProperties = {
  borderColor: '#e5e5e0',
  margin: '0',
};

const footerStyle: React.CSSProperties = {
  backgroundColor: '#fafbfc',
  padding: '24px 32px',
  textAlign: 'center',
};

const classicFooterStyle: React.CSSProperties = {
  backgroundColor: '#f9f9f7',
  padding: '22px 28px 26px 28px',
  textAlign: 'center',
};

const footerTextStyle: React.CSSProperties = {
  color: '#6b7280',
  fontSize: '12px',
  lineHeight: '1.6',
  margin: '0 0 10px 0',
};

const socialLinksStyle: React.CSSProperties = {
  textAlign: 'center',
  marginTop: '4px',
};

const socialLinkItem: React.CSSProperties = {
  color: '#52525b',
  fontSize: '12px',
  fontWeight: '500',
  textDecoration: 'underline',
  margin: '0 8px',
};

const linkStyle: React.CSSProperties = {
  color: '#7c3aed',
  textDecoration: 'none',
  fontWeight: '500',
};

const classicLinkStyle: React.CSSProperties = {
  color: '#18181b',
  textDecoration: 'underline',
  fontWeight: '500',
};

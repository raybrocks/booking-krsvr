import * as React from 'react';
import { Heading, Text, Section, Link, Button, Img, Hr } from '@react-email/components';
import { EmailLayout } from './EmailLayout';

export interface FeaturedExperienceProp {
  name: string;
  type?: string;
  shortDescription?: string;
  picture?: string;
  buttonText?: string;
  buttonUrl?: string;
  accentColor?: string;
}

export interface NewsletterEventItem {
  title: string;
  meta: string;
  tag?: string;
}

export interface NewsletterEventListProp {
  heading: string;
  intro?: string;
  items: NewsletterEventItem[];
  footnote?: string;
  buttonText?: string;
  buttonUrl?: string;
}

export interface NewsletterOpeningHourRow {
  day: string;
  hours: string;
  note?: string;
}

export interface NewsletterOpeningHoursProp {
  heading: string;
  intro?: string;
  rows: NewsletterOpeningHourRow[];
}

export interface NewsletterBroadcastEmailProps {
  headline: string;
  preheader?: string;
  teaser: string;
  bodyParagraphs: string[];
  featuredExperience?: FeaturedExperienceProp | null;
  ctaButtonText?: string;
  ctaButtonUrl?: string;
  discountCode?: string;
  adminEmail?: string;
  unsubscribeUrl?: string;
  layoutVariant?: 'default' | 'classic';
  editionLabel?: string;
  heroImageUrl?: string;
  heroImageAlt?: string;
  eventList?: NewsletterEventListProp | null;
  openingHours?: NewsletterOpeningHoursProp | null;
  signOff?: string;
}

export const NewsletterBroadcastEmail: React.FC<NewsletterBroadcastEmailProps> = ({
  headline = 'Nyheter fra KRS VR Arena',
  preheader,
  teaser = 'Vi utvider kapasiteten og lanserer nye opplevelser for høsten.',
  bodyParagraphs = [
    'Vi i KRS VR Arena jobber kontinuerlig med å tilby de beste VR- og Mixed Reality-opplevelsene i Kristiansand.',
    'Nå har vi oppgradert lokalene og lagt til rette for enda bedre tilpasning for grupper, teambuilding og private arrangementer.',
    'Bruk koden under ved bestilling for 15% rabatt på din neste spilløkt.',
  ],
  featuredExperience,
  ctaButtonText = 'Bestill tid på nett',
  ctaButtonUrl = 'https://krsvr.no/booking',
  discountCode = '',
  adminEmail = 'post@krsvr.no',
  unsubscribeUrl = '{{{RESEND_UNSUBSCRIBE_URL}}}',
  layoutVariant = 'default',
  editionLabel,
  heroImageUrl,
  heroImageAlt,
  eventList,
  openingHours,
  signOff,
}) => {
  const effectivePreview = preheader || teaser;
  const isClassic = layoutVariant === 'classic';

  const heroBanner =
    isClassic && heroImageUrl ? (
      <Section style={{ padding: 0, margin: 0, lineHeight: 0, backgroundColor: '#18181b' }}>
        <Img
          src={heroImageUrl}
          alt={heroImageAlt || headline}
          width="600"
          style={heroBannerImgStyle}
        />
      </Section>
    ) : undefined;

  if (isClassic) {
    const accent = featuredExperience?.accentColor || '#b5892e';

    return (
      <EmailLayout
        previewText={effectivePreview}
        adminEmail={adminEmail}
        headerAlign="center"
        headerEditionLabel={editionLabel}
        heroBanner={heroBanner}
        surfaceVariant="classic"
      >
        <Heading style={classicHeadingStyle}>{headline}</Heading>

        {teaser && <Text style={classicTeaserStyle}>{teaser}</Text>}

        {bodyParagraphs.map((para, idx) => (
          <Text key={idx} style={classicParagraphStyle}>
            {para}
          </Text>
        ))}

        {/* Event list block (e.g. Tactical Arena tournaments) */}
        {eventList && eventList.heading && eventList.items?.length > 0 && (
          <>
            <Hr style={classicSectionDividerStyle} />
            <Section style={{ margin: '0' }}>
              <Heading as="h2" style={classicSubheadingStyle}>
                {eventList.heading}
              </Heading>
              {eventList.intro && <Text style={classicParagraphStyle}>{eventList.intro}</Text>}

              <table
                width="100%"
                cellPadding={0}
                cellSpacing={0}
                role="presentation"
                style={classicTableStyle}
              >
                <tbody>
                  {eventList.items.map((item, idx) => {
                    const isLast = idx === eventList.items.length - 1;
                    return (
                      <tr key={idx}>
                        <td
                          style={{
                            ...classicEventCellLeftStyle,
                            borderBottom: isLast ? 'none' : '1px solid #e7e7e2',
                          }}
                        >
                          <div style={classicEventTitleStyle}>{item.title}</div>
                          <div style={classicEventMetaStyle}>{item.meta}</div>
                        </td>
                        {item.tag && (
                          <td
                            align="right"
                            valign="middle"
                            style={{
                              ...classicEventCellRightStyle,
                              borderBottom: isLast ? 'none' : '1px solid #e7e7e2',
                            }}
                          >
                            <span style={classicTagStyle}>{item.tag}</span>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {eventList.footnote && (
                <Text style={classicFootnoteStyle}>{eventList.footnote}</Text>
              )}

              {eventList.buttonText && eventList.buttonUrl && (
                <Section style={{ margin: '18px 0 6px 0' }}>
                  <Button href={eventList.buttonUrl} style={classicPrimaryButtonStyle}>
                    {eventList.buttonText}
                  </Button>
                </Section>
              )}
            </Section>
          </>
        )}

        {/* Featured Card (e.g. Nyttårslounge with warm muted gold top rule) */}
        {featuredExperience && featuredExperience.name && (
          <>
            <Hr style={classicSectionDividerStyle} />
            <Section
              style={{
                ...classicFeaturedCardStyle,
                borderTop: `3px solid ${accent}`,
              }}
            >
              {featuredExperience.picture && (
                <Img
                  src={featuredExperience.picture}
                  alt={featuredExperience.name}
                  width="534"
                  style={classicFeaturedImgStyle}
                />
              )}
              <div style={{ padding: '20px 22px 22px 22px' }}>
                {featuredExperience.type && (
                  <Text style={{ ...classicFeaturedKickerStyle, color: accent }}>
                    {featuredExperience.type}
                  </Text>
                )}
                <Heading as="h3" style={classicFeaturedTitleStyle}>
                  {featuredExperience.name}
                </Heading>
                {featuredExperience.shortDescription && (
                  <Text style={classicFeaturedDescStyle}>
                    {featuredExperience.shortDescription}
                  </Text>
                )}
                {featuredExperience.buttonUrl && (
                  <Button
                    href={featuredExperience.buttonUrl}
                    style={classicSecondaryButtonStyle}
                  >
                    {featuredExperience.buttonText || 'Les mer'}
                  </Button>
                )}
              </div>
            </Section>
          </>
        )}

        {/* Opening Hours Table */}
        {openingHours && openingHours.heading && openingHours.rows?.length > 0 && (
          <>
            <Hr style={classicSectionDividerStyle} />
            <Section>
              <Heading as="h2" style={classicSubheadingStyle}>
                {openingHours.heading}
              </Heading>
              {openingHours.intro && (
                <Text style={classicParagraphStyle}>{openingHours.intro}</Text>
              )}

              <table
                width="100%"
                cellPadding={0}
                cellSpacing={0}
                role="presentation"
                style={classicHoursTableStyle}
              >
                <tbody>
                  {openingHours.rows.map((row, idx) => {
                    const isLast = idx === openingHours.rows.length - 1;
                    const borderStyle = isLast ? 'none' : '1px solid #ecece8';
                    return (
                      <tr key={idx}>
                        <td
                          valign="top"
                          style={{
                            ...classicHoursDayCellStyle,
                            borderBottom: borderStyle,
                          }}
                        >
                          <div style={classicHoursDayStyle}>{row.day}</div>
                          {row.note && <div style={classicHoursNoteStyle}>{row.note}</div>}
                        </td>
                        <td
                          align="right"
                          valign="top"
                          style={{
                            ...classicHoursTimeCellStyle,
                            borderBottom: borderStyle,
                          }}
                        >
                          {row.hours}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Section>
          </>
        )}

        {discountCode && (
          <Section style={classicDiscountBoxStyle}>
            <Text
              style={{
                margin: '0 0 4px 0',
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#6b7280',
                fontWeight: '600',
              }}
            >
              Rabattkode
            </Text>
            <Text style={classicDiscountCodeStyle}>{discountCode}</Text>
            <Text style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#6b7280' }}>
              Oppgi koden i kassen på{' '}
              <Link href="https://www.krsvr.no/booking" style={{ color: '#18181b' }}>
                krsvr.no
              </Link>
            </Text>
          </Section>
        )}

        {ctaButtonText && ctaButtonUrl && (
          <Section style={{ margin: '24px 0 6px 0' }}>
            <Button href={ctaButtonUrl} style={classicOutlineButtonStyle}>
              {ctaButtonText}
            </Button>
          </Section>
        )}

        {signOff && (
          <>
            <Hr style={classicSectionDividerStyle} />
            <Text style={classicSignOffStyle}>
              {signOff.split('\n').map((line, idx, arr) => (
                <React.Fragment key={idx}>
                  {idx === arr.length - 1 ? <strong>{line}</strong> : line}
                  {idx < arr.length - 1 && <br />}
                </React.Fragment>
              ))}
            </Text>
          </>
        )}

        <Text
          style={{
            fontSize: '11px',
            color: '#9ca3af',
            textAlign: 'center',
            marginTop: '24px',
            lineHeight: '1.5',
          }}
        >
          Du mottar denne e-posten fordi du tidligere har booket hos KRS VR Arena eller meldt deg på
          nyhetsbrevet.
          <br />
          <Link href={unsubscribeUrl} style={{ color: '#6b7280', textDecoration: 'underline' }}>
            Meld deg av nyhetsbrevet her
          </Link>
        </Text>
      </EmailLayout>
    );
  }

  return (
    <EmailLayout previewText={effectivePreview} adminEmail={adminEmail}>
      <Heading style={headingStyle}>{headline}</Heading>

      <Text style={teaserStyle}>{teaser}</Text>

      {bodyParagraphs.map((para, idx) => (
        <Text key={idx} style={paragraphStyle}>
          {para}
        </Text>
      ))}

      {/* Optional Featured Experience Card */}
      {featuredExperience && featuredExperience.name && (
        <Section style={featuredCardStyle}>
          {featuredExperience.picture && (
            <Img
              src={featuredExperience.picture}
              alt={featuredExperience.name}
              width="550"
              style={featuredImgStyle}
            />
          )}
          <div style={{ padding: '16px' }}>
            {featuredExperience.type && (
              <Text style={featuredTypeStyle}>{featuredExperience.type}</Text>
            )}
            <Heading as="h3" style={featuredTitleStyle}>
              {featuredExperience.name}
            </Heading>
            {featuredExperience.shortDescription && (
              <Text style={featuredDescStyle}>{featuredExperience.shortDescription}</Text>
            )}
            {featuredExperience.buttonUrl && (
              <Button href={featuredExperience.buttonUrl} style={secondaryButtonStyle}>
                {featuredExperience.buttonText || 'Se opplevelse og bestill'} &rarr;
              </Button>
            )}
          </div>
        </Section>
      )}

      {discountCode && (
        <Section style={discountBoxStyle}>
          <Text
            style={{
              margin: '0 0 4px 0',
              fontSize: '12px',
              textTransform: 'uppercase',
              color: '#6b7280',
              fontWeight: '600',
            }}
          >
            Rabattkode:
          </Text>
          <Text style={discountCodeStyle}>{discountCode}</Text>
          <Text style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#6b7280' }}>
            Oppgi koden i kassen på{' '}
            <Link href="https://krsvr.no/booking" style={{ color: '#7c3aed' }}>
              krsvr.no
            </Link>
          </Text>
        </Section>
      )}

      {ctaButtonText && ctaButtonUrl && (
        <Section style={{ textAlign: 'center', margin: '24px 0' }}>
          <Button href={ctaButtonUrl} style={primaryButtonStyle}>
            {ctaButtonText} &rarr;
          </Button>
        </Section>
      )}

      <Text
        style={{
          fontSize: '11px',
          color: '#9ca3af',
          textAlign: 'center',
          marginTop: '28px',
          lineHeight: '1.5',
        }}
      >
        Du mottar denne e-posten fordi du har meldt deg på nyhetsbrevet eller booket hos oss.
        <br />
        <Link href={unsubscribeUrl} style={{ color: '#9ca3af', textDecoration: 'underline' }}>
          Meld deg av nyhetsbrevet her
        </Link>
      </Text>
    </EmailLayout>
  );
};

/* ---------- Classic Mailchimp-inspired Styles ---------- */

const heroBannerImgStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '600px',
  height: 'auto',
  display: 'block',
  border: '0',
};

const classicHeadingStyle: React.CSSProperties = {
  fontSize: '26px',
  fontWeight: '700',
  color: '#18181b',
  margin: '0 0 12px 0',
  lineHeight: '1.25',
  letterSpacing: '-0.015em',
};

const classicTeaserStyle: React.CSSProperties = {
  fontSize: '16px',
  lineHeight: '1.55',
  color: '#27272a',
  fontWeight: '400',
  margin: '0 0 14px 0',
};

const classicParagraphStyle: React.CSSProperties = {
  fontSize: '15px',
  lineHeight: '1.65',
  color: '#3f3f46',
  margin: '0 0 14px 0',
};

const classicSectionDividerStyle: React.CSSProperties = {
  borderColor: '#e5e5e0',
  margin: '26px 0 22px 0',
};

const classicSubheadingStyle: React.CSSProperties = {
  fontSize: '19px',
  fontWeight: '700',
  color: '#18181b',
  margin: '0 0 10px 0',
  lineHeight: '1.3',
};

const classicTableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  border: '1px solid #e5e5e0',
  borderRadius: '4px',
  marginTop: '14px',
  backgroundColor: '#fafaf8',
};

const classicEventCellLeftStyle: React.CSSProperties = {
  padding: '13px 16px',
  verticalAlign: 'middle',
};

const classicEventCellRightStyle: React.CSSProperties = {
  padding: '13px 16px',
  verticalAlign: 'middle',
  whiteSpace: 'nowrap',
  width: '72px',
};

const classicEventTitleStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: '700',
  color: '#18181b',
  lineHeight: '1.35',
};

const classicEventMetaStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#52525b',
  marginTop: '2px',
  lineHeight: '1.35',
};

const classicTagStyle: React.CSSProperties = {
  display: 'inline-block',
  fontSize: '12px',
  fontWeight: '700',
  color: '#18181b',
  backgroundColor: '#ecece6',
  padding: '3px 9px',
  borderRadius: '3px',
  whiteSpace: 'nowrap',
};

const classicFootnoteStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#52525b',
  margin: '12px 0 0 0',
  lineHeight: '1.5',
};

const classicPrimaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#6d28d9',
  color: '#ffffff',
  borderRadius: '4px',
  padding: '12px 24px',
  fontSize: '14px',
  fontWeight: '700',
  textDecoration: 'none',
  display: 'inline-block',
};

const classicFeaturedCardStyle: React.CSSProperties = {
  backgroundColor: '#fafaf8',
  border: '1px solid #e5e5e0',
  borderRadius: '4px',
  overflow: 'hidden',
  margin: '0',
};

const classicFeaturedImgStyle: React.CSSProperties = {
  width: '100%',
  height: 'auto',
  display: 'block',
  border: '0',
};

const classicFeaturedKickerStyle: React.CSSProperties = {
  fontSize: '11px',
  textTransform: 'uppercase',
  fontWeight: '700',
  letterSpacing: '0.08em',
  margin: '0 0 6px 0',
  lineHeight: '1.3',
};

const classicFeaturedTitleStyle: React.CSSProperties = {
  fontSize: '19px',
  fontWeight: '700',
  color: '#18181b',
  margin: '0 0 10px 0',
  lineHeight: '1.3',
};

const classicFeaturedDescStyle: React.CSSProperties = {
  fontSize: '14px',
  lineHeight: '1.6',
  color: '#3f3f46',
  margin: '0 0 18px 0',
};

const classicSecondaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#18181b',
  color: '#ffffff',
  borderRadius: '4px',
  padding: '11px 22px',
  fontSize: '14px',
  fontWeight: '700',
  textDecoration: 'none',
  display: 'inline-block',
};

const classicHoursTableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  marginTop: '8px',
};

const classicHoursDayCellStyle: React.CSSProperties = {
  padding: '10px 10px 10px 0',
};

const classicHoursTimeCellStyle: React.CSSProperties = {
  padding: '10px 0 10px 10px',
  fontSize: '14px',
  fontWeight: '600',
  color: '#18181b',
  whiteSpace: 'nowrap',
};

const classicHoursDayStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: '600',
  color: '#18181b',
  lineHeight: '1.35',
};

const classicHoursNoteStyle: React.CSSProperties = {
  fontSize: '12px',
  color: '#71717a',
  marginTop: '2px',
  lineHeight: '1.35',
};

const classicOutlineButtonStyle: React.CSSProperties = {
  backgroundColor: '#ffffff',
  color: '#18181b',
  border: '1.5px solid #18181b',
  borderRadius: '4px',
  padding: '11px 22px',
  fontSize: '14px',
  fontWeight: '700',
  textDecoration: 'none',
  display: 'inline-block',
};

const classicDiscountBoxStyle: React.CSSProperties = {
  backgroundColor: '#fafaf8',
  border: '1px dashed #a1a1aa',
  borderRadius: '4px',
  padding: '16px',
  margin: '20px 0',
  textAlign: 'center',
};

const classicDiscountCodeStyle: React.CSSProperties = {
  fontSize: '22px',
  fontWeight: '700',
  letterSpacing: '2px',
  color: '#18181b',
  fontFamily: 'monospace',
  margin: 0,
};

const classicSignOffStyle: React.CSSProperties = {
  fontSize: '15px',
  lineHeight: '1.65',
  color: '#27272a',
  margin: '0',
};

/* ---------- Legacy Default Variant Styles ---------- */

const headingStyle: React.CSSProperties = {
  fontSize: '22px',
  fontWeight: '700',
  color: '#111827',
  margin: '0 0 10px 0',
  lineHeight: '1.3',
};

const teaserStyle: React.CSSProperties = {
  fontSize: '15px',
  lineHeight: '1.5',
  color: '#4b5563',
  fontWeight: '500',
  margin: '0 0 16px 0',
};

const paragraphStyle: React.CSSProperties = {
  fontSize: '14px',
  lineHeight: '1.6',
  color: '#374151',
  margin: '0 0 12px 0',
};

const discountBoxStyle: React.CSSProperties = {
  backgroundColor: '#fbfbfe',
  border: '1.5px dashed #c4b5fd',
  borderRadius: '10px',
  padding: '16px',
  margin: '20px 0',
  textAlign: 'center',
};

const discountCodeStyle: React.CSSProperties = {
  fontSize: '24px',
  fontWeight: '800',
  letterSpacing: '2px',
  color: '#7c3aed',
  fontFamily: 'monospace',
  margin: 0,
};

const primaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#7c3aed',
  color: '#ffffff',
  borderRadius: '8px',
  padding: '12px 24px',
  fontSize: '14px',
  fontWeight: '600',
  textDecoration: 'none',
  textAlign: 'center',
  display: 'inline-block',
};

const featuredCardStyle: React.CSSProperties = {
  backgroundColor: '#f9fafb',
  border: '1px solid #e5e7eb',
  borderRadius: '12px',
  overflow: 'hidden',
  margin: '24px 0',
};

const featuredImgStyle: React.CSSProperties = {
  width: '100%',
  maxHeight: '260px',
  objectFit: 'cover',
  display: 'block',
};

const featuredTypeStyle: React.CSSProperties = {
  fontSize: '11px',
  textTransform: 'uppercase',
  fontWeight: '700',
  letterSpacing: '0.05em',
  color: '#7c3aed',
  margin: '0 0 6px 0',
};

const featuredTitleStyle: React.CSSProperties = {
  fontSize: '18px',
  fontWeight: '700',
  color: '#111827',
  margin: '0 0 8px 0',
  lineHeight: '1.3',
};

const featuredDescStyle: React.CSSProperties = {
  fontSize: '13px',
  lineHeight: '1.6',
  color: '#4b5563',
  margin: '0 0 16px 0',
};

const secondaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#18181b',
  color: '#ffffff',
  borderRadius: '8px',
  padding: '10px 20px',
  fontSize: '13px',
  fontWeight: '600',
  textDecoration: 'none',
  textAlign: 'center',
  display: 'inline-block',
};

import React from 'react';

export interface GiftCardOgProps {
  logoDataUri: string;
  isEn: boolean;
  personsLabel: string;
  amountLabel: string;
  recipientName?: string | null;
  senderName?: string | null;
  greeting: string;
  greetingFontSize: number;
  hasPersonalization: boolean;
  code: string;
  expiryFormatted: string;
}

export function buildGiftCardOgElement(props: GiftCardOgProps): React.ReactElement {
  const {
    logoDataUri,
    isEn,
    personsLabel,
    amountLabel,
    recipientName,
    senderName,
    greeting,
    greetingFontSize,
    hasPersonalization,
    code,
    expiryFormatted,
  } = props;

  return (
    <div
      style={{
        width: '1800px',
        height: '1200px',
        display: 'flex',
        backgroundColor: '#070709',
        backgroundImage:
          'radial-gradient(circle at 50% 0%, rgba(201, 164, 92, 0.16) 0%, rgba(7, 7, 9, 0) 62%)',
        padding: '44px',
        fontFamily: 'Inter',
        color: '#F5F0E6',
      }}
    >
      {/* Outer Gold Hairline Frame */}
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          border: '3px solid #C9A45C',
          padding: '12px',
          backgroundColor: '#0A0A0D',
        }}
      >
        {/* Inner Gold Hairline Frame */}
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            border: '1.5px solid rgba(201, 164, 92, 0.48)',
            padding: '36px 50px',
          }}
        >
          {/* Top Brand & Title Row */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoDataUri}
                alt="KRS VR Arena"
                width={256}
                height={132}
                style={{ objectFit: 'contain' }}
              />
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                }}
              >
                <span
                  style={{
                    fontSize: '34px',
                    fontWeight: 600,
                    letterSpacing: '0.18em',
                    color: '#E5C77B',
                  }}
                >
                  {isEn ? 'GIFT CERTIFICATE' : 'GAVEKORT'}
                </span>
                <span
                  style={{
                    fontFamily: 'Cormorant Garamond',
                    fontStyle: 'italic',
                    fontSize: '46px',
                    fontWeight: 600,
                    color: '#F3E5BE',
                    marginTop: '2px',
                  }}
                >
                  {isEn ? 'Experiences together' : 'Opplevelser sammen'}
                </span>
              </div>
            </div>

            {/* Hairline Gold Rule */}
            <div
              style={{
                width: '100%',
                height: '2px',
                marginTop: '22px',
                backgroundImage:
                  'linear-gradient(90deg, rgba(201, 164, 92, 0.14) 0%, rgba(201, 164, 92, 0.78) 50%, rgba(201, 164, 92, 0.14) 100%)',
              }}
            />
          </div>

          {/* Center Value & Personal Greeting */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              width: '100%',
              padding: '0 16px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'baseline',
                justifyContent: 'center',
                fontFamily: 'Cormorant Garamond',
                fontWeight: 600,
                fontSize: '104px',
                lineHeight: 1.05,
                color: '#FAF6EE',
              }}
            >
              <span>{personsLabel}</span>
              <span style={{ color: '#C9A45C', margin: '0 26px', fontSize: '78px' }}>
                &middot;
              </span>
              <span style={{ color: '#E5C77B' }}>{amountLabel}</span>
            </div>

            <span
              style={{
                fontSize: '34px',
                fontWeight: 400,
                color: '#D4D4DC',
                marginTop: '14px',
              }}
            >
              {isEn
                ? 'Valid for any wireless Free-Roam VR experience at KRS VR Arena'
                : 'Gjelder valgfri trådløs VR-opplevelse hos KRS VR Arena'}
            </span>

            {hasPersonalization && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  marginTop: '28px',
                  width: '100%',
                  maxWidth: '1460px',
                  backgroundColor: '#111116',
                  border: '1.5px solid rgba(201, 164, 92, 0.36)',
                  borderRadius: '16px',
                  padding: '26px 40px',
                }}
              >
                {(recipientName || senderName) && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '36px',
                      color: '#E4E4EC',
                      marginBottom: greeting ? '14px' : '0px',
                    }}
                  >
                    {recipientName && (
                      <div
                        style={{
                          display: 'flex',
                          marginRight: senderName ? '44px' : '0px',
                        }}
                      >
                        <span style={{ color: '#D4AF37', marginRight: '10px' }}>
                          {isEn ? 'To:' : 'Til:'}
                        </span>
                        <span style={{ color: '#FAF6EE', fontWeight: 600 }}>
                          {recipientName}
                        </span>
                      </div>
                    )}
                    {senderName && (
                      <div style={{ display: 'flex' }}>
                        <span style={{ color: '#D4AF37', marginRight: '10px' }}>
                          {isEn ? 'From:' : 'Fra:'}
                        </span>
                        <span style={{ color: '#FAF6EE', fontWeight: 600 }}>
                          {senderName}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {greeting && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      fontFamily: 'Cormorant Garamond',
                      fontStyle: 'italic',
                      fontWeight: 600,
                      fontSize: `${greetingFontSize}px`,
                      lineHeight: 1.28,
                      color: '#FAF6EE',
                      textAlign: 'center',
                    }}
                  >
                    &ldquo;{greeting}&rdquo;
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Code Plaque & Venue Footer */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '2px',
                marginBottom: '22px',
                backgroundImage:
                  'linear-gradient(90deg, rgba(201, 164, 92, 0.14) 0%, rgba(201, 164, 92, 0.78) 50%, rgba(201, 164, 92, 0.14) 100%)',
              }}
            />
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
              }}
            >
              {/* Gold Code Plaque */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: '#121218',
                  border: '2px solid rgba(201, 164, 92, 0.65)',
                  borderRadius: '14px',
                  padding: '16px 32px',
                }}
              >
                <span
                  style={{
                    fontSize: '34px',
                    fontWeight: 600,
                    letterSpacing: '0.12em',
                    color: '#C9A45C',
                    marginBottom: '4px',
                  }}
                >
                  {isEn ? 'GIFT CARD CODE' : 'GAVEKORTKODE'}
                </span>
                <span
                  style={{
                    fontSize: '50px',
                    fontWeight: 600,
                    letterSpacing: '0.1em',
                    color: '#E5C77B',
                  }}
                >
                  {code}
                </span>
              </div>

              {/* Expiry & Redemption Info */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'baseline',
                  }}
                >
                  <span style={{ fontSize: '34px', color: '#D4D4DC', marginRight: '10px' }}>
                    {isEn ? 'Valid until:' : 'Gyldig til:'}
                  </span>
                  <span
                    style={{
                      fontFamily: 'Cormorant Garamond',
                      fontWeight: 600,
                      fontSize: '44px',
                      color: '#FAF6EE',
                    }}
                  >
                    {expiryFormatted}
                  </span>
                </div>
                <span style={{ fontSize: '34px', fontWeight: 600, color: '#E5C77B', marginTop: '6px' }}>
                  www.krsvr.no/booking
                </span>
                <span style={{ fontSize: '34px', color: '#C4C4CE', marginTop: '4px' }}>
                  Industrigata 12, 4632 Kristiansand
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

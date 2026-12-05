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
        padding: '88px',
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
          border: '2px solid #C9A45C',
          padding: '16px',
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
            border: '1px solid rgba(201, 164, 92, 0.42)',
            padding: '44px 62px',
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
                width={124}
                height={64}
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
                    fontSize: '17px',
                    fontWeight: 600,
                    letterSpacing: '0.28em',
                    color: '#D4AF37',
                  }}
                >
                  {isEn ? 'GIFT CERTIFICATE' : 'GAVEKORT'}
                </span>
                <span
                  style={{
                    fontFamily: 'Cormorant Garamond',
                    fontStyle: 'italic',
                    fontSize: '27px',
                    fontWeight: 600,
                    color: '#E5D3A8',
                    marginTop: '4px',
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
                height: '1px',
                marginTop: '28px',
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
              padding: '0 24px',
            }}
          >
            <span
              style={{
                fontSize: '16px',
                fontWeight: 600,
                letterSpacing: '0.24em',
                color: '#9C8A62',
                marginBottom: '12px',
              }}
            >
              {isEn ? 'GIFT VALUE' : 'GAVEKORTVERDI'}
            </span>

            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'baseline',
                justifyContent: 'center',
                fontFamily: 'Cormorant Garamond',
                fontWeight: 600,
                fontSize: '74px',
                lineHeight: 1.05,
                color: '#FAF6EE',
              }}
            >
              <span>{personsLabel}</span>
              <span style={{ color: '#C9A45C', margin: '0 22px', fontSize: '58px' }}>
                &middot;
              </span>
              <span style={{ color: '#E5C77B' }}>{amountLabel}</span>
            </div>

            <span
              style={{
                fontSize: '21px',
                fontWeight: 400,
                color: '#B2B2BC',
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
                  marginTop: '34px',
                  width: '100%',
                  maxWidth: '1180px',
                  backgroundColor: '#111116',
                  border: '1px solid rgba(201, 164, 92, 0.3)',
                  borderRadius: '14px',
                  padding: '26px 40px',
                }}
              >
                {(recipientName || senderName) && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '22px',
                      color: '#D4D4DC',
                      marginBottom: greeting ? '14px' : '0px',
                    }}
                  >
                    {recipientName && (
                      <div
                        style={{
                          display: 'flex',
                          marginRight: senderName ? '36px' : '0px',
                        }}
                      >
                        <span style={{ color: '#9C8A62', marginRight: '8px' }}>
                          {isEn ? 'To:' : 'Til:'}
                        </span>
                        <span style={{ color: '#FAF6EE', fontWeight: 600 }}>
                          {recipientName}
                        </span>
                      </div>
                    )}
                    {senderName && (
                      <div style={{ display: 'flex' }}>
                        <span style={{ color: '#9C8A62', marginRight: '8px' }}>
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
                      lineHeight: 1.35,
                      color: '#EFE6D2',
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
                height: '1px',
                marginBottom: '26px',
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
                  border: '1px solid rgba(201, 164, 92, 0.55)',
                  borderRadius: '10px',
                  padding: '14px 28px',
                }}
              >
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: 600,
                    letterSpacing: '0.22em',
                    color: '#9C8A62',
                    marginBottom: '4px',
                  }}
                >
                  {isEn ? 'GIFT CARD CODE' : 'GAVEKORTKODE'}
                </span>
                <span
                  style={{
                    fontSize: '34px',
                    fontWeight: 600,
                    letterSpacing: '0.14em',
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
                    marginBottom: '8px',
                  }}
                >
                  <span style={{ fontSize: '17px', color: '#9CA3AF', marginRight: '10px' }}>
                    {isEn ? 'Valid until:' : 'Gyldig til:'}
                  </span>
                  <span
                    style={{
                      fontFamily: 'Cormorant Garamond',
                      fontWeight: 600,
                      fontSize: '28px',
                      color: '#FAF6EE',
                    }}
                  >
                    {expiryFormatted}
                  </span>
                </div>
                <span style={{ fontSize: '17px', color: '#9CA3AF' }}>
                  www.krsvr.no/booking &middot; Industrigata 12, 4632 Kristiansand
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

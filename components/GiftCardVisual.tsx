import React from 'react';
import Image from 'next/image';

export interface GiftCardVisualProps {
  targetPersons: number;
  amount: number;
  code?: string;
  recipientName?: string | null;
  senderName?: string | null;
  greetingMessage?: string | null;
  expiresAtLabel?: string;
  compact?: boolean;
  isPreviewPlaceholder?: boolean;
}

export default function GiftCardVisual({
  targetPersons,
  amount,
  code = 'KRS-XXXX-XXXX',
  recipientName,
  senderName,
  greetingMessage,
  expiresAtLabel = '12 måneder',
  compact = false,
  isPreviewPlaceholder = false,
}: GiftCardVisualProps) {
  const formattedAmount = Math.round(amount).toLocaleString('nb-NO');
  const personsLabel = targetPersons === 1 ? '1 person' : `${targetPersons} personer`;

  const displayRecipient = (recipientName || '').trim();
  const displaySender = (senderName || '').trim();
  const displayGreeting = (greetingMessage || '').trim();
  const hasAnyGreeting = Boolean(displayRecipient || displaySender || displayGreeting);

  return (
    <div
      className={`relative w-full sm:aspect-[3/2] flex flex-col rounded-xl bg-[#070709] text-[#F5F0E6] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] select-none ${
        compact ? 'p-3 sm:p-3.5' : 'p-4 sm:p-5'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 0%, rgba(201, 164, 92, 0.16) 0%, rgba(7, 7, 9, 0) 64%)',
      }}
    >
      {/* Outer Champagne-Gold Hairline Border */}
      <div className="relative flex-1 flex flex-col border border-[#C9A45C]/85 rounded-lg p-1.5 sm:p-2 bg-[#0A0A0D]">
        {/* Inner Gold Hairline Border */}
        <div
          className={`relative flex-1 flex flex-col justify-between gap-3 sm:gap-2 border border-[#C9A45C]/35 rounded-md ${
            compact ? 'px-3.5 py-3.5 sm:px-4 sm:py-3.5' : 'px-4 py-4 sm:px-6 sm:py-5'
          }`}
        >
          {/* Corner Ornaments */}
          <span className="pointer-events-none absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t border-l border-[#C9A45C]/70" />
          <span className="pointer-events-none absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t border-r border-[#C9A45C]/70" />
          <span className="pointer-events-none absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b border-l border-[#C9A45C]/70" />
          <span className="pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b border-r border-[#C9A45C]/70" />

          {/* Top Bar */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <Image
                src="/krsvrarena_logo_hvit.png"
                alt="KRS VR Arena"
                width={2500}
                height={1289}
                priority
                className={compact ? 'h-5 sm:h-6 w-auto object-contain' : 'h-6 sm:h-8 w-auto object-contain'}
              />
              <div className="text-right leading-tight">
                <span
                  className={`block uppercase font-semibold tracking-[0.22em] text-[#D4AF37] ${
                    compact ? 'text-[8px] sm:text-[9px]' : 'text-[9px] sm:text-[10px]'
                  }`}
                >
                  Gavekort
                </span>
                <span
                  className={`block italic text-[#E5D3A8] ${
                    compact ? 'text-[10px] sm:text-xs' : 'text-xs sm:text-sm'
                  }`}
                  style={{ fontFamily: 'var(--font-gift-serif), Georgia, serif' }}
                >
                  Opplevelser sammen
                </span>
              </div>
            </div>
            <div className="mt-2 sm:mt-2.5 h-px w-full bg-gradient-to-r from-[#C9A45C]/15 via-[#C9A45C]/70 to-[#C9A45C]/15" />
          </div>

          {/* Center Value & Optional Personalization */}
          <div className="text-center px-1 my-auto py-1">
            <span
              className={`block uppercase tracking-[0.2em] text-[#9C8A62] font-semibold ${
                compact ? 'text-[7px] sm:text-[8px]' : 'text-[8px] sm:text-[9px]'
              }`}
            >
              Gavekortverdi
            </span>
            <div
              className={`font-semibold tracking-tight text-[#FAF6EE] leading-tight mt-0.5 ${
                compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
              }`}
              style={{ fontFamily: 'var(--font-gift-serif), Georgia, serif' }}
            >
              {personsLabel} <span className="text-[#C9A45C] mx-1">&middot;</span>{' '}
              <span className="text-[#E5C77B]">{formattedAmount} kr</span>
            </div>
            <p
              className={`text-zinc-400 mt-0.5 ${
                compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-xs'
              }`}
            >
              Gjelder valgfri trådløs VR-opplevelse hos KRS VR Arena
            </p>

            {(hasAnyGreeting || isPreviewPlaceholder) && (
              <div
                className={`mx-auto max-w-md rounded-md bg-[#111116]/90 border border-[#C9A45C]/25 text-center ${
                  compact ? 'mt-2 px-2.5 py-1.5' : 'mt-2.5 px-3.5 py-2'
                }`}
              >
                <div
                  className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 ${
                    compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-xs'
                  }`}
                >
                  {(displayRecipient || isPreviewPlaceholder) && (
                    <span>
                      <span className="text-[#9C8A62]">Til:</span>{' '}
                      <span className={displayRecipient ? 'text-[#FAF6EE] font-medium' : 'text-zinc-500'}>
                        {displayRecipient || 'Mottakers navn'}
                      </span>
                    </span>
                  )}
                  {(displaySender || isPreviewPlaceholder) && (
                    <span>
                      <span className="text-[#9C8A62]">Fra:</span>{' '}
                      <span className={displaySender ? 'text-[#FAF6EE] font-medium' : 'text-zinc-500'}>
                        {displaySender || 'Ditt navn'}
                      </span>
                    </span>
                  )}
                </div>
                {(displayGreeting || isPreviewPlaceholder) && (
                  <p
                    className={`italic mt-0.5 line-clamp-2 ${
                      displayGreeting ? 'text-[#EFE6D2]' : 'text-zinc-500'
                    } ${compact ? 'text-[10px] sm:text-[11px]' : 'text-xs sm:text-sm'}`}
                    style={{ fontFamily: 'var(--font-gift-serif), Georgia, serif' }}
                  >
                    &ldquo;{displayGreeting || 'Din personlige hilsen vises her'}&rdquo;
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Bottom Plaque & Validity */}
          <div>
            <div className="mb-2 h-px w-full bg-gradient-to-r from-[#C9A45C]/15 via-[#C9A45C]/70 to-[#C9A45C]/15" />
            <div className="flex items-end justify-between gap-2">
              <div
                className={`rounded-md bg-[#121218] border border-[#C9A45C]/45 ${
                  compact ? 'px-2 py-1' : 'px-3 py-1.5'
                }`}
              >
                <span
                  className={`block uppercase tracking-[0.18em] text-[#9C8A62] font-semibold ${
                    compact ? 'text-[7px]' : 'text-[8px]'
                  }`}
                >
                  Gavekortkode
                </span>
                <span
                  className={`font-mono font-semibold tracking-[0.12em] text-[#E5C77B] ${
                    compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
                  }`}
                >
                  {code}
                </span>
              </div>

              <div className="text-right leading-tight">
                <div className={compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-xs'}>
                  <span className="text-zinc-400">Gyldig til: </span>
                  <span className="text-[#FAF6EE] font-medium">{expiresAtLabel}</span>
                </div>
                <div
                  className={`text-zinc-500 mt-0.5 ${
                    compact ? 'text-[8px]' : 'text-[9px] sm:text-[10px]'
                  }`}
                >
                  www.krsvr.no/booking &middot; Industrigata 12
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

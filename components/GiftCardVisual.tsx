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
        compact ? 'p-2.5 sm:p-3' : 'p-3 sm:p-4'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 0%, rgba(201, 164, 92, 0.16) 0%, rgba(7, 7, 9, 0) 64%)',
      }}
    >
      {/* Outer Champagne-Gold Hairline Border */}
      <div className="relative flex-1 flex flex-col border border-[#C9A45C]/85 rounded-lg p-1 sm:p-1.5 bg-[#0A0A0D]">
        {/* Inner Gold Hairline Border */}
        <div
          className={`relative flex-1 flex flex-col justify-between gap-2.5 sm:gap-2 border border-[#C9A45C]/40 rounded-md ${
            compact ? 'px-3 py-3 sm:px-4 sm:py-3' : 'px-4 py-3.5 sm:px-5 sm:py-4'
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
                className={compact ? 'h-8 sm:h-9 w-auto object-contain' : 'h-10 sm:h-12 w-auto object-contain'}
              />
              <div className="text-right leading-tight">
                <span
                  className={`block uppercase font-semibold tracking-[0.18em] text-[#E5C77B] ${
                    compact ? 'text-[10px] sm:text-xs' : 'text-xs sm:text-sm'
                  }`}
                >
                  Gavekort
                </span>
                <span
                  className={`block italic text-[#F3E5BE] ${
                    compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-lg'
                  }`}
                  style={{ fontFamily: 'var(--font-gift-serif), Georgia, serif' }}
                >
                  Opplevelser sammen
                </span>
              </div>
            </div>
            <div className="mt-2 h-px w-full bg-gradient-to-r from-[#C9A45C]/15 via-[#C9A45C]/70 to-[#C9A45C]/15" />
          </div>

          {/* Center Value & Optional Personalization */}
          <div className="text-center px-1 my-auto py-0.5">
            <div
              className={`font-semibold tracking-tight text-[#FAF6EE] leading-tight ${
                compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
              }`}
              style={{ fontFamily: 'var(--font-gift-serif), Georgia, serif' }}
            >
              {personsLabel} <span className="text-[#C9A45C] mx-1">&middot;</span>{' '}
              <span className="text-[#E5C77B]">{formattedAmount} kr</span>
            </div>
            <p
              className={`text-zinc-300 mt-1 ${
                compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
              }`}
            >
              Gjelder valgfri trådløs VR-opplevelse hos KRS VR Arena
            </p>

            {(hasAnyGreeting || isPreviewPlaceholder) && (
              <div
                className={`mx-auto max-w-lg rounded-md bg-[#111116]/90 border border-[#C9A45C]/30 text-center ${
                  compact ? 'mt-2 px-3 py-1.5' : 'mt-2.5 px-4 py-2.5'
                }`}
              >
                <div
                  className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 ${
                    compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
                  }`}
                >
                  {(displayRecipient || isPreviewPlaceholder) && (
                    <span>
                      <span className="text-[#D4AF37]">Til:</span>{' '}
                      <span className={displayRecipient ? 'text-[#FAF6EE] font-medium' : 'text-zinc-500'}>
                        {displayRecipient || 'Mottakers navn'}
                      </span>
                    </span>
                  )}
                  {(displaySender || isPreviewPlaceholder) && (
                    <span>
                      <span className="text-[#D4AF37]">Fra:</span>{' '}
                      <span className={displaySender ? 'text-[#FAF6EE] font-medium' : 'text-zinc-500'}>
                        {displaySender || 'Ditt navn'}
                      </span>
                    </span>
                  )}
                </div>
                {(displayGreeting || isPreviewPlaceholder) && (
                  <p
                    className={`italic mt-0.5 line-clamp-2 ${
                      displayGreeting ? 'text-[#FAF6EE]' : 'text-zinc-500'
                    } ${compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'}`}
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
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div
                className={`rounded-md bg-[#121218] border border-[#C9A45C]/55 ${
                  compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
                }`}
              >
                <span
                  className={`block uppercase tracking-[0.14em] text-[#C9A45C] font-semibold ${
                    compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-xs'
                  }`}
                >
                  Gavekortkode
                </span>
                <span
                  className={`font-mono font-semibold tracking-[0.1em] text-[#E5C77B] ${
                    compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-lg'
                  }`}
                >
                  {code}
                </span>
              </div>

              <div className="text-right leading-tight">
                <div className={compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'}>
                  <span className="text-zinc-300">Gyldig til: </span>
                  <span className="text-[#FAF6EE] font-medium">{expiresAtLabel}</span>
                </div>
                <div
                  className={`text-[#E5C77B] font-medium mt-0.5 ${
                    compact ? 'text-[10px] sm:text-[11px]' : 'text-[11px] sm:text-xs'
                  }`}
                >
                  www.krsvr.no/booking
                </div>
                <div
                  className={`text-zinc-400 ${
                    compact ? 'text-[10px]' : 'text-[11px] sm:text-xs'
                  }`}
                >
                  Industrigata 12, 4632 Kristiansand
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

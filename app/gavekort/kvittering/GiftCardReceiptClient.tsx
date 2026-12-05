"use client";

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  Printer,
  ArrowRight,
  AlertCircle,
  Download,
  Mail,
  Calendar,
} from 'lucide-react';
import GiftCardVisual from '@/components/GiftCardVisual';
import { formatOsloDate, formatOsloDateTime } from '@/lib/giftcard-schedule';

export default function GiftCardReceiptClient() {
  const searchParams = useSearchParams();
  const ref = searchParams.get('ref');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [giftCard, setGiftCard] = useState<any>(null);

  useEffect(() => {
    if (!ref) {
      setError('Mangler referanse for gavekortet.');
      setLoading(false);
      return;
    }

    let isMounted = true;
    async function verify() {
      try {
        const res = await fetch(`/api/gift-cards/verify?ref=${encodeURIComponent(ref!)}`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Kunne ikke verifisere betalingen.');
        }

        if (isMounted) {
          setGiftCard(data.giftCard);
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err.message || 'Noe gikk galt under verifiseringen.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    verify();

    return () => {
      isMounted = false;
    };
  }, [ref]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070709] text-white flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-full border-2 border-[#C9A45C]/30 border-t-[#E5C77B] animate-spin mb-6" />
        <h1 className="text-xl font-semibold text-[#FAF6EE] mb-2">
          Verifiserer betaling med Vipps
        </h1>
        <p className="text-sm text-zinc-400 text-center max-w-sm">
          Et øyeblikk mens vi bekrefter kjøpet og klargjør gavekortet ditt...
        </p>
      </div>
    );
  }

  if (error || !giftCard) {
    return (
      <div className="min-h-screen bg-[#070709] text-white flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#101014] border border-red-500/30 rounded-2xl p-8 text-center">
          <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
          <h1 className="text-xl font-semibold text-white mb-2">
            Kunne ikke bekrefte betaling
          </h1>
          <p className="text-sm text-zinc-400 mb-6">{error || 'Ukjent feil oppstod.'}</p>
          <div className="space-y-3">
            <Link
              href="/gavekort"
              className="block w-full py-3 px-4 rounded-full bg-[#D4AF37] hover:bg-[#E0BE52] text-[#09090B] font-semibold text-sm transition-all"
            >
              Prøv på nytt
            </Link>
            <Link
              href="/kontakt"
              className="block w-full py-3 px-4 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-sm transition-all"
            >
              Kontakt kundeservice
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const expiryFormatted = formatOsloDate(giftCard.expiresAt, 'no');
  const isRecipientDelivery =
    giftCard.deliveryMode === 'recipient_email' && Boolean(giftCard.recipientEmail);
  const scheduledMs = giftCard.scheduledSendAt
    ? new Date(giftCard.scheduledSendAt).getTime()
    : 0;
  const isScheduledFuture = isRecipientDelivery && scheduledMs > Date.now() + 60 * 1000;
  const scheduledFormatted = giftCard.scheduledSendAt
    ? formatOsloDateTime(giftCard.scheduledSendAt, 'no')
    : null;

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 py-12 px-4 sm:px-6 lg:px-8 flex flex-col items-center">
      <div className="w-full max-w-2xl bg-[#101014] border border-zinc-800/90 rounded-3xl p-6 sm:p-10 shadow-2xl">
        {/* Success Header */}
        <div className="text-center mb-8">
          <div className="w-14 h-14 bg-[#C9A45C]/10 border border-[#C9A45C]/40 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-7 h-7 text-[#E5C77B]" />
          </div>
          <span className="text-[11px] uppercase tracking-[0.2em] text-[#D4AF37] font-semibold block mb-1.5">
            Betaling bekreftet
          </span>
          <h1
            className="text-2xl sm:text-4xl font-semibold text-[#FAF6EE]"
            style={{ fontFamily: 'var(--font-gift-serif), Georgia, serif' }}
          >
            Takk for ditt kjøp, {giftCard.buyerName}
          </h1>
          <p className="text-sm text-zinc-400 mt-2">
            Gavekortet er aktivert og gyldig til <strong className="text-zinc-200">{expiryFormatted}</strong>.
          </p>
        </div>

        {/* Classic Black & Gold Card */}
        <div className="mb-6">
          <GiftCardVisual
            targetPersons={giftCard.targetPersons}
            amount={giftCard.initialAmount}
            code={giftCard.code}
            recipientName={giftCard.recipientName}
            senderName={giftCard.senderName}
            greetingMessage={giftCard.greetingMessage}
            expiresAtLabel={expiryFormatted}
          />
        </div>

        {/* Delivery Status Box */}
        <div className="mb-7 rounded-2xl bg-[#15151A] border border-zinc-800 px-4 py-3.5 text-xs text-zinc-300 space-y-1.5">
          {isRecipientDelivery ? (
            <>
              <div className="flex items-center gap-2 text-[#E5C77B] font-medium">
                <Calendar size={14} className="shrink-0" />
                <span>
                  {isScheduledFuture && scheduledFormatted
                    ? `Planlagt utsendelse til ${giftCard.recipientEmail} · ${scheduledFormatted}`
                    : `Sendt direkte på e-post til ${giftCard.recipientEmail}`}
                </span>
              </div>
              <div className="flex items-center gap-2 text-zinc-400">
                <Mail size={14} className="shrink-0" />
                <span>
                  Kjøpskvittering og kopi er sendt til <strong className="text-zinc-200">{giftCard.buyerEmail}</strong>.
                </span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center gap-2 text-zinc-300">
              <Mail size={14} className="text-[#C9A45C] shrink-0" />
              <span>
                Gavekort og kvittering er sendt til <strong className="text-white">{giftCard.buyerEmail}</strong>.
              </span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="space-y-3">
          <a
            href={`/api/gift-cards/image/${giftCard.code}?download=1`}
            download={`KRS-VR-Arena-Gavekort-${giftCard.code}-10x15cm-300dpi.png`}
            className="w-full py-3.5 px-6 rounded-full bg-[#D4AF37] hover:bg-[#E0BE52] text-[#09090B] font-semibold text-sm transition-all flex items-center justify-center gap-2"
          >
            <Download size={17} />
            Last ned fotokort (10 × 15 cm PNG, 300 DPI)
          </a>

          <Link
            href={`/gavekort/print/${giftCard.code}`}
            target="_blank"
            className="w-full py-3.5 px-6 rounded-full bg-[#16161B] hover:bg-zinc-800 text-[#FAF6EE] font-medium text-sm transition-all flex items-center justify-center gap-2 border border-zinc-800"
          >
            <Printer size={16} />
            Åpne utskriftsvisning (A4)
          </Link>

          <Link
            href="/booking"
            className="w-full py-3 px-6 rounded-full text-zinc-400 hover:text-[#E5C77B] font-medium text-sm transition-all flex items-center justify-center gap-2"
          >
            <span>Gå til booking på nett</span>
            <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </div>
  );
}

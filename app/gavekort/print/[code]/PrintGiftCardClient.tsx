"use client";

import React from 'react';
import Link from 'next/link';
import { Printer, ArrowLeft, Download } from 'lucide-react';
import GiftCardVisual from '@/components/GiftCardVisual';

interface Props {
  code: string;
  targetPersons: number;
  initialAmount: number;
  balance: number;
  recipientName?: string | null;
  senderName?: string | null;
  greetingMessage?: string | null;
  expiresAt: string;
}

export default function PrintGiftCardClient({
  code,
  targetPersons,
  initialAmount,
  recipientName,
  senderName,
  greetingMessage,
  expiresAt,
}: Props) {
  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 flex flex-col items-center py-8 px-4 print:bg-white print:text-black print:py-0 print:px-0">
      {/* Top Action Bar (hidden when printing) */}
      <div className="w-full max-w-2xl flex flex-wrap items-center justify-between gap-3 mb-7 no-print">
        <Link
          href="/gavekort"
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft size={16} />
          Tilbake
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={`/api/gift-cards/image/${code}?download=1&v=2`}
            download={`KRS-VR-Arena-Gavekort-${code}-10x15cm-300dpi.png`}
            className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#E0BE52] text-[#09090B] px-4 py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-all"
          >
            <Download size={15} />
            Last ned fotokort (10 × 15 cm PNG)
          </a>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 bg-[#16161B] hover:bg-zinc-800 text-[#FAF6EE] border border-zinc-700 px-4 py-2.5 rounded-full text-xs sm:text-sm font-medium transition-all cursor-pointer"
          >
            <Printer size={15} />
            Skriv ut / PDF (A4)
          </button>
        </div>
      </div>

      {/* A4 Certificate Container */}
      <div className="w-full max-w-2xl space-y-6 print:space-y-6">
        <div className="print-exact">
          <GiftCardVisual
            targetPersons={targetPersons}
            amount={initialAmount}
            code={code}
            recipientName={recipientName}
            senderName={senderName}
            greetingMessage={greetingMessage}
            expiresAtLabel={expiresAt}
          />
        </div>

        {/* Instructions Card for A4 Print */}
        <div className="rounded-2xl bg-[#101014] border border-zinc-800/90 p-6 print:bg-zinc-50 print:border-zinc-300 print:text-zinc-900">
          <h2 className="text-sm font-semibold text-[#FAF6EE] print:text-zinc-900 mb-2.5">
            Slik bruker du gavekortet
          </h2>
          <ol className="text-xs text-zinc-400 print:text-zinc-700 space-y-1.5 list-decimal list-inside">
            <li>
              Gå inn på <strong className="text-zinc-200 print:text-black">www.krsvr.no/booking</strong> og velg ønsket VR-opplevelse, dato og tidspunkt.
            </li>
            <li>
              Tast inn koden <strong className="font-mono text-[#E5C77B] print:text-black">{code}</strong> i gavekortfeltet ved bestilling.
            </li>
            <li>
              Blir dere flere enn gavekortet dekker, betales kun differansen ved utsjekk eller ved oppmøte. Blir dere færre, forblir restbeløpet tilgjengelig frem til utløpsdatoen.
            </li>
          </ol>
          <div className="mt-4 pt-3 border-t border-zinc-800 print:border-zinc-300 text-[11px] text-zinc-500 print:text-zinc-600 flex flex-wrap justify-between gap-2">
            <span>KRS VR Arena AS &middot; Industrigata 12, 4632 Kristiansand</span>
            <span>post@krsvr.no &middot; www.krsvr.no</span>
          </div>
        </div>
      </div>

      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 1.5cm;
          }
          body {
            background-color: #ffffff !important;
            color: #000000 !important;
          }
          .print-exact {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}

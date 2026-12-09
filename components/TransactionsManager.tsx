"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Receipt, Search, Printer, Download, CalendarDays, ChevronDown, ChevronRight, FileText, Send, CheckCircle2, AlertCircle, Gift } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatNok(value: number | string | null | undefined): string {
  return Number(value || 0).toLocaleString("nb-NO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getReceiptDisplayCode(tx: any): string {
  if (!tx) return "";
  if (tx.receiptCode) return String(tx.receiptCode);
  if (tx.receiptNumber) return `KV-${tx.receiptNumber}`;
  return String(tx.id || "").substring(0, 8).toUpperCase();
}

function printHtmlDocument(title: string, bodyHtml: string, landscape = false) {
  if (typeof document === "undefined") return;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html lang="nb">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #111827;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
      background: #ffffff;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    h1, h2, h3, p { margin: 0; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 14px; }
    .header-title { font-size: 18px; font-weight: 700; letter-spacing: 0.02em; }
    .header-sub { font-size: 11px; color: #4b5563; margin-top: 2px; }
    .meta-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; padding: 10px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; }
    .meta-label { font-size: 10px; text-transform: uppercase; color: #6b7280; font-weight: 600; }
    .meta-value { font-size: 12px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f3f4f6; font-size: 10px; text-transform: uppercase; color: #374151; font-weight: 700; }
    .text-right { text-align: right; }
    .font-bold { font-weight: 700; }
    tfoot td { border-top: 2px solid #111827; border-bottom: none; background: #f9fafb; font-weight: 700; }
    .footer-note { margin-top: 16px; padding-top: 8px; border-top: 1px dashed #d1d5db; font-size: 10px; color: #6b7280; display: flex; justify-content: space-between; }
    .receipt-wrapper { max-width: 360px; margin: 0 auto; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1000);
    }
  }, 150);
}

export default function TransactionsManager() {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [dailyReport, setDailyReport] = useState<any | null>(null);
  const [giftCardMonthlyReport, setGiftCardMonthlyReport] = useState<any | null>(null);
  const [viewMode, setViewMode] = useState<"receipts" | "daily" | "giftcard_monthly">("receipts");
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [experiencesMap, setExperiencesMap] = useState<Record<string, string>>({});

  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<any>(null);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [dailyPrintTarget, setDailyPrintTarget] = useState<{ mode: "all" } | { mode: "day"; day: any } | null>(null);

  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [dispatchingDate, setDispatchingDate] = useState<string | null>(null);
  const [dispatchingMonth, setDispatchingMonth] = useState<string | null>(null);

  const handleDispatchGiftCardMonthToFiken = async (monthData: any, forceResend: boolean = false) => {
    const code = monthData.reportCode || monthData.month;
    const targetEmail = giftCardMonthlyReport?.voucherEmail || dailyReport?.voucherEmail || "bilags-e-post";
    if (forceResend) {
      const ok = window.confirm(
        `${code} (${monthData.month}) er allerede sendt til ${targetEmail}.\n\nVil du sende det på nytt?`
      );
      if (!ok) return;
    }

    setDispatchingMonth(monthData.month);
    try {
      const res = await fetch('/api/admin/gift-cards/monthly-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: monthData.month, forceResend }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Kunne ikke sende ${code}`);
      }
      toast.success(`${code} (${monthData.month}) sendt som PDF til ${data.result?.recipientEmail || targetEmail}`);
      await fetchTransactions();
    } catch (err: any) {
      toast.error(err?.message || `Feil ved utsending av ${code}`);
    } finally {
      setDispatchingMonth(null);
    }
  };

  const handleDispatchToFiken = async (day: any, forceResend: boolean = false) => {
    const code = day.settlementCode || `DO-${day.settlementNumber}`;
    const targetEmail = dailyReport?.voucherEmail || "bilags-e-post";
    if (forceResend) {
      const ok = window.confirm(
        `${code} (${day.date}) er allerede sendt til ${targetEmail}.\n\nVil du sende det på nytt?`
      );
      if (!ok) return;
    }

    setDispatchingDate(day.date);
    try {
      const res = await fetch('/api/admin/receipts/daily-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: day.date, forceResend }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Kunne ikke sende ${code}`);
      }
      toast.success(`${code} (${day.date}) sendt som PDF til ${data.result?.recipientEmail || targetEmail}`);
      await fetchTransactions();
    } catch (err: any) {
      toast.error(err?.message || `Feil ved utsending av ${code}`);
    } finally {
      setDispatchingDate(null);
    }
  };

  const fetchTransactions = async () => {
    try {
      const [receiptsRes, experiencesRes, dailyRes, gcMonthlyRes] = await Promise.all([
        fetch('/api/admin/receipts'),
        fetch('/api/experiences?include_test=true'),
        fetch('/api/admin/receipts/daily-summary'),
        fetch('/api/admin/gift-cards/monthly-summary'),
      ]);

      if (experiencesRes.ok) {
        const exps = await experiencesRes.json();
        const expsMap: Record<string, string> = {};
        exps.forEach((e: any) => {
          expsMap[e.id] = e.title || e.name || e.id;
        });
        setExperiencesMap(expsMap);
      }

      if (dailyRes.ok) {
        const reportData = await dailyRes.json();
        setDailyReport(reportData);
      }

      if (gcMonthlyRes.ok) {
        const gcData = await gcMonthlyRes.json();
        setGiftCardMonthlyReport(gcData);
      }

      if (receiptsRes.ok) {
        const fetchedReceipts = await receiptsRes.json();
        const validAccountingReceipts = fetchedReceipts.filter(
          (r: any) =>
            (r.status === 'CAPTURED' || r.status === 'REFUNDED') &&
            r.type !== 'terminal' &&
            !String(r.paymentRef || '').startsWith('terminal-') &&
            Number(r.amount) !== 0
        );
        const data = validAccountingReceipts.map((r: any) => {
          const createdAtDate = r.createdAt ? new Date(r.createdAt) : new Date();
          const isRefund = r.type === 'refund' || r.amount < 0 || r.status === 'REFUNDED';
          
          return {
            ...r,
            createdAtDate,
            isRefund,
            vippsOrderId: r.paymentRef || r.bookingId || r.id
          };
        });
        
        setTransactions(data);
      }
    } catch (err) {
      console.error("Failed fetching transactions:", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchTransactions();
  }, []);

  const handleRefund = async (tx: any) => {
    const defaultAmount = Math.abs(tx.amount || tx.amountPaid || tx.totalPrice || 0);
    const input = prompt(
      `Hvor mye ønsker du å refundere til ${tx.firstName} ${tx.lastName} via Vipps? (i NOK)\n\nKunden vil automatisk motta en refusjonskvittering / kreditnota på e-post (${tx.email || 'kunden'}).`,
      String(defaultAmount)
    );

    if (!input) return;
    const amountNum = parseFloat(input.replace(',', '.'));
    if (isNaN(amountNum) || amountNum <= 0) {
      alert("Vennligst oppgi et gyldig refusjonsbeløp.");
      return;
    }

    if (amountNum > defaultAmount) {
      if (!confirm(`Beløpet (${amountNum} NOK) er høyere enn innbetalt beløp (${defaultAmount} NOK). Er du sikker på at du vil fortsette?`)) {
        return;
      }
    }

    setRefundingId(tx.id);
    try {
      const res = await fetch('/api/vipps/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: tx.bookingId || tx.id,
          amount: amountNum
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        alert(`✅ ${data.message}`);
        await fetchTransactions();
      } else {
        alert(`❌ Refusjon feilet: ${data.error || 'Ukjent feil fra Vipps'}`);
      }
    } catch (e: any) {
      alert(`❌ Feil ved forespørsel: ${e.message}`);
    } finally {
      setRefundingId(null);
    }
  };

  const handleViewReceipt = async (tx: any) => {
    setSelectedTx(tx);
    setIsReceiptOpen(true);
    setLoadingReceipt(true);
    setSelectedBooking(tx.booking || null);
    
    if (!tx.booking && tx.bookingId) {
      try {
        const res = await fetch('/api/admin/bookings');
        if (res.ok) {
          const allBookings = await res.json();
          const bookingDoc = allBookings.find((b: { id: any; }) => b.id === tx.bookingId);
          if (bookingDoc) {
             setSelectedBooking(bookingDoc);
          }
        }
      } catch (e) {
        console.error(e);
      }
    }
    setLoadingReceipt(false);
  };

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredTransactions = transactions.filter((t) => {
    if (!normalizedSearch) return true;
    const receiptCode = getReceiptDisplayCode(t).toLowerCase();
    return (
      receiptCode.includes(normalizedSearch) ||
      String(t.receiptNumber || "").includes(normalizedSearch) ||
      t.id?.toLowerCase().includes(normalizedSearch) ||
      t.bookingId?.toLowerCase().includes(normalizedSearch) ||
      t.paymentRef?.toLowerCase().includes(normalizedSearch) ||
      t.firstName?.toLowerCase().includes(normalizedSearch) ||
      t.lastName?.toLowerCase().includes(normalizedSearch) ||
      t.companyName?.toLowerCase().includes(normalizedSearch) ||
      t.discountCode?.toLowerCase().includes(normalizedSearch) ||
      t.giftCardCode?.toLowerCase().includes(normalizedSearch)
    );
  });

  const renderReceipt = () => {
    if (!selectedTx) return null;
    
    const isRefund = selectedTx.type === 'refund' || selectedTx.amount < 0 || selectedTx.status === 'REFUNDED';
    const amountVal = Math.abs(selectedTx.amount || selectedTx.amountPaid || 0);
    // Hver kvittering bruker sin lagrede MVA-snapshot (immutable) fra opprettelsestidspunktet
    const vatRatePercent = Math.max(0, Math.round(Number(selectedTx.vatRate ?? 0)));
    const isVatReceipt = vatRatePercent > 0;
    const vatAmountVal = isVatReceipt
      ? Math.abs(
          selectedTx.vatAmount !== undefined && selectedTx.vatAmount !== null
            ? Number(selectedTx.vatAmount)
            : Number((amountVal - amountVal / (1 + vatRatePercent / 100)).toFixed(2))
        )
      : 0;
    const netAmountVal = isVatReceipt
      ? Math.abs(
          selectedTx.netAmount !== undefined && selectedTx.netAmount !== null
            ? Number(selectedTx.netAmount)
            : Number((amountVal - vatAmountVal).toFixed(2))
        )
      : amountVal;

    const betalingsform = 'Vipps (Nettbutikk)';

    return (
      <div className="bg-white text-black font-mono text-sm max-w-sm mx-auto shadow-md p-8 print:shadow-none print:p-0 print:max-w-none">
         <div className="text-center mb-6 border-b border-dashed border-zinc-400 pb-4">
            <h1 className="text-2xl font-bold uppercase tracking-widest mb-1">Krs VR Arena AS</h1>
            <p>Organisasjonsnummer: 936 318 878{isVatReceipt ? ' MVA' : ''}</p>
            <p>Kristiansand, Norge</p>
            <p className={`mt-2 font-bold uppercase ${isRefund ? 'text-red-600' : ''}`}>
              {isRefund ? 'KREDITNOTA / REFUSJONSKVITTERING' : 'Salgskvittering'}
            </p>
         </div>
         
         <div className="mb-6 space-y-1">
            <div className="flex justify-between">
              <span>Dato:</span>
              <span>{selectedTx.createdAtDate.toLocaleDateString("no-NO")}</span>
            </div>
            <div className="flex justify-between">
              <span>Klokkeslett:</span>
              <span>{selectedTx.createdAtDate.toLocaleTimeString("no-NO")}</span>
            </div>
            <div className="flex justify-between">
              <span>Kvitteringsnr:</span>
              <span className="font-bold">
                {getReceiptDisplayCode(selectedTx)}
                {isRefund ? " (KREDIT)" : ""}
              </span>
            </div>
            {selectedTx.paymentRef && (
              <div className="flex justify-between">
                <span>Vipps Ref:</span>
                <span>{selectedTx.paymentRef}</span>
              </div>
            )}
         </div>
         
         {(selectedBooking || selectedTx.firstName) && (
             <div className="mb-6 border-b border-dashed border-zinc-400 pb-4">
                <p className="font-bold mb-1">KUNDE:</p>
                <p>{selectedBooking?.firstName || selectedTx.firstName} {selectedBooking?.lastName || selectedTx.lastName}</p>
                {(selectedBooking?.email || selectedTx.email) && <p>{selectedBooking?.email || selectedTx.email}</p>}
                {(selectedBooking?.phone || selectedTx.phone) && <p>{selectedBooking?.phone || selectedTx.phone}</p>}
             </div>
         )}
         
         <table className="w-full mb-6">
             <thead>
                <tr className="border-b border-dashed border-zinc-400">
                   <th className="text-left font-normal py-1 w-3/5">Varebeskrivelse</th>
                   <th className="text-center font-normal py-1 w-1/5">Antall</th>
                   <th className="text-right font-normal py-1 w-1/5">Pris</th>
                </tr>
             </thead>
             <tbody>
                <tr className="border-b border-zinc-200">
                   <td className="py-2 pr-2 leading-tight">
                       {loadingReceipt ? (
                         <span className="flex items-center gap-2"><Loader2 className="w-3 h-3 animate-spin"/> Henter...</span>
                       ) : (
                         selectedBooking?.experienceId ? (experiencesMap[selectedBooking.experienceId] || selectedTx.experienceName || `VR Opplevelse`) : (selectedTx.experienceName || "VR Opplevelse")
                       )}
                       {isRefund && <div className="text-xs text-red-600 font-bold mt-0.5">REFUSJON</div>}
                   </td>
                   <td className="text-center py-2">{selectedBooking?.players || 1}</td>
                   <td className="text-right py-2">{isRefund ? `-${amountVal.toFixed(2)}` : amountVal.toFixed(2)}</td>
                </tr>
             </tbody>
         </table>
         
         <div className="mb-6 space-y-1">
             <div className="flex justify-between font-bold text-lg border-t border-dashed border-zinc-400 pt-2">
               <span>{isRefund ? 'REFUNDERT TOTAL (NOK)' : 'TOTAL (NOK)'}</span>
               <span className={isRefund ? 'text-red-600' : ''}>
                 {isRefund ? `-${amountVal.toFixed(2)}` : amountVal.toFixed(2)}
               </span>
             </div>
         </div>

         {isVatReceipt && (
           <div className="mb-8 p-3 bg-zinc-50 border border-zinc-200 rounded text-xs space-y-1">
               <div className="flex justify-between font-bold text-zinc-600 border-b border-zinc-200 pb-1 mb-1">
                 <span>MVA-spesifikasjon</span>
                 <span>MVA %</span>
               </div>
               <div className="flex justify-between text-zinc-600">
                 <span>Grunnlag ({vatRatePercent}%): {isRefund ? `-${netAmountVal.toFixed(2)}` : netAmountVal.toFixed(2)} kr</span>
                 <span>{vatRatePercent}%</span>
               </div>
               <div className="flex justify-between text-zinc-600">
                 <span>MVA-beløp: {isRefund ? `-${vatAmountVal.toFixed(2)}` : vatAmountVal.toFixed(2)} kr</span>
                 <span>Inkl. i total</span>
               </div>
           </div>
         )}

         <div className="border-t border-zinc-400 pt-4 space-y-1 mb-12">
             <div className="flex justify-between">
               <span>Betalingsform:</span>
               <span className="font-bold capitalize">{betalingsform}</span>
             </div>
             {(selectedBooking?.discountCode || selectedTx.discountCode) && (
               <div className="flex justify-between">
                 <span>Rabattkode:</span>
                 <span className="font-bold">{selectedBooking?.discountCode || selectedTx.discountCode}</span>
               </div>
             )}
             {(selectedBooking?.giftCardCode || selectedTx.giftCardCode) && (
               <div className="flex justify-between">
                 <span>Gavekort:</span>
                 <span className="font-bold">
                   {selectedBooking?.giftCardCode || selectedTx.giftCardCode}
                   {(selectedBooking?.giftCardAmount || selectedTx.giftCardAmount) > 0
                     ? ` (-${selectedBooking?.giftCardAmount || selectedTx.giftCardAmount} kr)`
                     : ''}
                 </span>
               </div>
             )}
            <div className="flex justify-between">
               <span>Status:</span>
               <span className="font-bold">
                 {isRefund ? "Refundert via Vipps" : "Betalt / Godkjent"}
               </span>
             </div>
         </div>

         <div className="text-center text-xs text-zinc-500">
            Takk for besøket!<br/>
            Velkommen tilbake til Krs VR Arena.
         </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-300" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="apple-surface p-4 rounded-2xl text-xs sm:text-sm text-zinc-300 flex items-start gap-3">
        <div className="w-5 h-5 rounded-full bg-white/[0.08] flex items-center justify-center flex-shrink-0 mt-0.5">
          <span className="text-zinc-300 text-xs font-bold">i</span>
        </div>
        <p>
          Her finner du kun bokføringspliktige <strong>salgskvitteringer</strong> og <strong>kreditnotaer</strong> fra faktiske Vipps-betalinger i nettbutikken. Kjøp betalt fysisk i kasse/kortterminal ved oppmøte bokføres direkte i kassasystemet etter kassasystemloven og skal ikke dobbeltføres her.
        </p>
      </div>

      {/* View Mode Tabs & CSV Exports */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Velg regnskapsvisning"
          className="grid grid-cols-3 sm:inline-flex rounded-2xl sm:rounded-full bg-[#111114] border border-white/[0.1] p-1 w-full sm:w-auto gap-1"
        >
          <button
            type="button"
            onClick={() => setViewMode("receipts")}
            className={`apple-press inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-full text-xs sm:text-sm transition-all cursor-pointer ${
              viewMode === "receipts"
                ? "bg-white text-black font-semibold shadow-sm"
                : "text-zinc-400 hover:text-zinc-200 font-medium"
            }`}
          >
            <Receipt className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
            <span className="truncate">Kvitteringer</span>
            <span className="tabular-nums opacity-75 text-[11px]">({transactions.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("daily")}
            className={`apple-press inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-full text-xs sm:text-sm transition-all cursor-pointer ${
              viewMode === "daily"
                ? "bg-white text-black font-semibold shadow-sm"
                : "text-zinc-400 hover:text-zinc-200 font-medium"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
            <span className="truncate">Dagsoppgjør</span>
            <span className="tabular-nums opacity-75 text-[11px]">({dailyReport?.days?.length || 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("giftcard_monthly")}
            className={`apple-press inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-full text-xs sm:text-sm transition-all cursor-pointer ${
              viewMode === "giftcard_monthly"
                ? "bg-white text-black font-semibold shadow-sm"
                : "text-zinc-400 hover:text-zinc-200 font-medium"
            }`}
          >
            <Gift className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
            <span className="truncate">Gavekort</span>
            <span className="tabular-nums opacity-75 text-[11px]">({giftCardMonthlyReport?.months?.length || 0})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === "giftcard_monthly" ? (
            <>
              <a
                href="/api/admin/gift-cards/monthly-summary?format=csv"
                download
                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 rounded-xl text-xs font-medium transition-colors"
                title="Last ned månedlig gavekortrapport (semikolon-separert CSV for norsk Excel)"
              >
                <Download className="w-3.5 h-3.5 text-zinc-300" />
                Last ned Månedsrapport (.csv)
              </a>
              <a
                href="/api/admin/gift-cards/monthly-summary?format=csv&scope=redemptions"
                download
                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 rounded-xl text-xs font-medium transition-colors"
                title="Last ned alle enkeltinnløsninger av gavekort (.csv)"
              >
                <Download className="w-3.5 h-3.5 text-zinc-300" />
                Last ned Innløsninger (.csv)
              </a>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setDailyPrintTarget({ mode: "all" })}
                disabled={!dailyReport?.days || dailyReport.days.length === 0}
                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.07] hover:bg-white/[0.12] disabled:opacity-40 text-zinc-100 rounded-xl text-xs font-medium transition-colors"
                title="Vis og skriv ut / lagre samlet dagsoppgjørsoversikt (DO-101..DO-xxx) som PDF"
              >
                <Printer className="w-3.5 h-3.5 text-zinc-300" />
                Dagsoppgjør (PDF)
              </button>
              <a
                href="/api/admin/receipts/daily-summary?format=csv"
                download
                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 rounded-xl text-xs font-medium transition-colors"
                title="Last ned dagsoppgjør gruppert per dato (semikolon-separert CSV for norsk Excel)"
              >
                <Download className="w-3.5 h-3.5 text-zinc-300" />
                Last ned Dagsoppgjør (.csv)
              </a>
              <a
                href="/api/admin/receipts/daily-summary?format=csv&scope=receipts"
                download
                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 rounded-xl text-xs font-medium transition-colors"
                title="Last ned alle enkeltkvitteringer med dato, klokkeslett og løpende total (.csv)"
              >
                <Download className="w-3.5 h-3.5 text-zinc-300" />
                Last ned Enkeltkvitteringer (.csv)
              </a>
            </>
          )}
        </div>
      </div>

      {viewMode === "daily" ? (
        <div className="space-y-4">
          {/* Summary KPI */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="apple-surface rounded-2xl p-4">
              <div className="text-xs text-zinc-400">Brutto Vipps-salg ({dailyReport?.summary?.totalPayments || 0} salg)</div>
              <div className="apple-display text-2xl font-semibold text-white mt-1 tabular-nums">
                {Number(dailyReport?.summary?.totalGrossSales || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
              </div>
              <div className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                Refusjoner ({dailyReport?.summary?.totalRefunds || 0}): {Number(dailyReport?.summary?.totalRefundsAmount || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
              </div>
            </div>

            <div className="apple-surface rounded-2xl p-4">
              <div className="text-xs text-zinc-400">Netto Vipps-omsetning (inkl. MVA)</div>
              <div className="apple-display text-2xl font-semibold text-white mt-1 tabular-nums">
                {Number(dailyReport?.summary?.totalNetTurnover || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
              </div>
              <div className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                0 % MVA: {Number(dailyReport?.summary?.totalRevenue0Vat || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr · 12 % gr.l.: {Number(dailyReport?.summary?.totalRevenue12VatBasis || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr · MVA: {Number(dailyReport?.summary?.totalOutgoingVat || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
              </div>
            </div>

            <div className="apple-surface rounded-2xl p-4">
              <div className="text-xs text-zinc-400">Vipps-gebyrer (Støtte KTO 7770)</div>
              <div className="apple-display text-2xl font-semibold text-white mt-1 tabular-nums">
                {Number(dailyReport?.summary?.totalVippsFee || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
              </div>
              <div className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                Estimert nettoutbetaling fra Vipps: {Number(dailyReport?.summary?.totalEstimatedVippsPayout || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
              </div>
            </div>
          </div>

          {/* Mobile/Tablet Cards for Daily Settlement */}
          <div className="xl:hidden space-y-3">
            {!dailyReport?.days || dailyReport.days.length === 0 ? (
              <div className="apple-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
                Ingen godkjente Vipps-kvitteringer funnet.
              </div>
            ) : (
              dailyReport.days.map((day: any) => {
                const isExpanded = expandedDay === day.date;
                const dispatch = (dailyReport.dispatches || []).find(
                  (d: any) => d.settlementDate === day.date
                );
                const isSent = dispatch?.status === "sent";
                const isFailed = dispatch?.status === "failed";

                return (
                  <div key={day.date} className="apple-surface-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-sm text-white">
                            {day.settlementCode || `DO-${day.settlementNumber}`}
                          </span>
                          <span className="font-mono text-xs text-zinc-400 tabular-nums">
                            {day.date}
                          </span>
                          {isSent ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              Sendt
                            </span>
                          ) : isFailed ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 text-[10px] font-semibold">
                              <AlertCircle className="w-2.5 h-2.5" />
                              Feilet
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400 mt-0.5 tabular-nums">
                          {day.firstReceiptNumber === day.lastReceiptNumber
                            ? day.firstReceiptNumber
                            : `${day.firstReceiptNumber} → ${day.lastReceiptNumber}`}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-base font-semibold tabular-nums ${
                            day.netTurnover < 0 ? "text-red-400" : "text-emerald-400"
                          }`}
                        >
                          {Number(day.netTurnover).toLocaleString("nb-NO", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{" "}
                          kr
                        </div>
                        <div className="text-[11px] text-zinc-400 tabular-nums">
                          {day.receiptCount} salg
                          {day.refundCount > 0 ? ` (${day.refundCount} ref.)` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-black/35 rounded-xl p-2.5 border border-white/[0.06] tabular-nums">
                      <div>
                        <div className="text-[10px] text-zinc-500">Utgående MVA</div>
                        <div className="font-mono text-amber-300 font-medium">
                          {Number(day.outgoingVat || 0).toLocaleString("nb-NO", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{" "}
                          kr
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-zinc-500">Vipps-gebyr (7770)</div>
                        <div className="font-mono text-zinc-200">
                          {Number(day.vippsFee || 0).toLocaleString("nb-NO", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{" "}
                          kr
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setExpandedDay(isExpanded ? null : day.date)}
                        className="apple-press px-2.5 py-1.5 bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs rounded-lg font-medium"
                      >
                        {isExpanded ? "Skjul" : `Kvitteringer (${day.receiptCount})`}
                      </button>
                      <a
                        href={`/api/admin/receipts/daily-summary?format=pdf&date=${day.date}`}
                        download
                        className="apple-press inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] text-amber-300 text-xs rounded-lg font-medium"
                      >
                        <FileText className="w-3 h-3" />
                        Bilag PDF
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDispatchToFiken(day, isSent)}
                        disabled={dispatchingDate === day.date}
                        className={`apple-press inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border font-medium disabled:opacity-50 ${
                          isSent
                            ? "bg-white/[0.05] text-emerald-300 border-emerald-500/30"
                            : "bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 border-white/[0.14]"
                        }`}
                      >
                        {dispatchingDate === day.date ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Send className="w-3 h-3" />
                        )}
                        {isSent ? "Sendt" : "Send"}
                      </button>
                      <a
                        href={`/api/admin/receipts/daily-summary?format=csv&date=${day.date}`}
                        download
                        className="apple-press inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-xs rounded-lg font-medium"
                      >
                        <Download className="w-3 h-3" />
                        CSV
                      </a>
                    </div>

                    {isExpanded && (
                      <div className="pt-2 border-t border-white/[0.08] space-y-2">
                        {(day.receipts || []).map((r: any) => {
                          const matchedTx = transactions.find((t) => t.id === r.id);
                          return (
                            <div
                              key={r.id}
                              className="p-2.5 rounded-xl bg-black/40 border border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-semibold text-white">
                                    {r.receiptNumber}
                                  </span>
                                  <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                                    {r.osloTime}
                                  </span>
                                </div>
                                <div className="text-zinc-300 truncate">{r.customerName}</div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`font-mono font-semibold tabular-nums ${
                                    r.amount < 0 ? "text-red-400" : "text-emerald-400"
                                  }`}
                                >
                                  {Number(r.amount).toLocaleString("nb-NO", {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}{" "}
                                  kr
                                </span>
                                {matchedTx && (
                                  <button
                                    type="button"
                                    onClick={() => handleViewReceipt(matchedTx)}
                                    className="apple-press px-2 py-1 rounded-lg bg-white/[0.08] text-zinc-200 text-[11px] font-medium"
                                  >
                                    Åpne
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden xl:flex apple-surface rounded-2xl flex-col w-full max-w-full">
            <div className="overflow-x-auto max-h-[70vh] rounded-2xl relative w-full">
              <table className="w-full text-left text-sm whitespace-nowrap min-w-[1380px]">
                <thead className="bg-zinc-900 shadow-[0_1px_0_0_#27272a] text-zinc-400 sticky top-0 z-20">
                  <tr>
                    <th className="px-4 py-3.5 font-medium">Dagsoppgjørsnr.</th>
                    <th className="px-4 py-3.5 font-medium">Dato (Europe/Oslo)</th>
                    <th className="px-4 py-3.5 font-medium">Fra – Til kvitteringsnr.</th>
                    <th className="px-4 py-3.5 font-medium text-right">Antall salg</th>
                    <th className="px-4 py-3.5 font-medium text-right">Brutto inkl. MVA</th>
                    <th className="px-4 py-3.5 font-medium text-right">Omsetning 0 % MVA</th>
                    <th className="px-4 py-3.5 font-medium text-right">MVA-pliktig gr.l. (12 % / mva)</th>
                    <th className="px-4 py-3.5 font-medium text-right">Utgående MVA</th>
                    <th className="px-4 py-3.5 font-medium text-right">Dagens sum (inkl. MVA)</th>
                    <th className="px-4 py-3.5 font-medium text-right">Vipps-gebyr (KTO 7770)</th>
                    <th className="px-4 py-3.5 font-medium text-right">Akkumulert sum</th>
                    <th className="px-4 py-3.5 font-medium text-right">Detaljer / PDF / CSV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/50">
                  {!dailyReport?.days || dailyReport.days.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-6 py-10 text-center text-zinc-400">
                        Ingen godkjente Vipps-kvitteringer funnet.
                      </td>
                    </tr>
                  ) : (
                    dailyReport.days.map((day: any) => {
                      const isExpanded = expandedDay === day.date;
                      const dispatch = (dailyReport.dispatches || []).find(
                        (d: any) => d.settlementDate === day.date
                      );
                      const isSent = dispatch?.status === "sent";
                      const isFailed = dispatch?.status === "failed";

                      return (
                        <React.Fragment key={day.date}>
                          <tr
                            onClick={() => setExpandedDay(isExpanded ? null : day.date)}
                            className="cursor-pointer transition-colors hover:bg-zinc-800/30"
                          >
                            <td className="px-4 py-3.5 font-mono text-zinc-200">
                              <div className="flex items-center gap-2">
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-zinc-400" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-zinc-400" />
                                )}
                                <span className="font-bold text-white">{day.settlementCode || `DO-${day.settlementNumber}`}</span>
                                {isSent ? (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-sans text-[10px] font-semibold"
                                    title={`Sendt til ${dispatch.recipientEmail} (${new Date(dispatch.sentAt).toLocaleString("nb-NO")})`}
                                  >
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    Sendt
                                  </span>
                                ) : isFailed ? (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 font-sans text-[10px] font-semibold"
                                    title={dispatch.errorMessage || "Sending feilet"}
                                  >
                                    <AlertCircle className="w-2.5 h-2.5" />
                                    Feilet
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-zinc-200">
                              <span className="font-semibold">{day.date}</span>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-xs text-zinc-200">
                              <div>
                                {day.firstReceiptNumber === day.lastReceiptNumber
                                  ? day.firstReceiptNumber
                                  : `${day.firstReceiptNumber} → ${day.lastReceiptNumber}`}
                              </div>
                              <div className="text-[11px] text-zinc-500">
                                Løpenr. #{day.firstSequenceNo === day.lastSequenceNo ? day.firstSequenceNo : `${day.firstSequenceNo}–${day.lastSequenceNo}`}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right text-zinc-200">
                              <span className="font-semibold">{day.receiptCount}</span>
                              {day.refundCount > 0 && (
                                <div className="text-[11px] text-orange-400">
                                  ({day.refundCount} ref.)
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold text-white">
                              {Number(day.grossSales).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                              {day.refunds < 0 && (
                                <div className="text-[11px] text-red-400 font-normal">
                                  {Number(day.refunds).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr ref.
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-zinc-200">
                              {Number(day.revenue0Vat || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-zinc-200">
                              {Number((day.revenue12VatBasis || 0) + (day.revenue25VatBasis || 0) + (day.revenueOtherVatBasis || 0)).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-amber-300 font-semibold">
                              {Number(day.outgoingVat || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                            </td>
                            <td className={`px-4 py-3.5 text-right font-semibold ${day.netTurnover < 0 ? "text-red-400" : "text-emerald-400"}`}>
                              {Number(day.netTurnover).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-zinc-300">
                              <div>{Number(day.vippsFee || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr</div>
                              <div className="text-[10px] text-zinc-500">Est. utbet: {Number(day.estimatedVippsPayout ?? day.netTurnover).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr</div>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="font-bold text-white">
                                {Number(day.accumulatedTurnover).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                              </div>
                              <div className="text-[11px] text-zinc-500">
                                Brutto: {Number(day.accumulatedGrossSales).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setExpandedDay(isExpanded ? null : day.date)}
                                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded-md border border-zinc-700 transition-colors"
                                >
                                  {isExpanded ? "Skjul" : `Kvitteringer (${day.receiptCount})`}
                                </button>
                                <a
                                  href={`/api/admin/receipts/daily-summary?format=pdf&date=${day.date}`}
                                  download
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-amber-300 text-xs rounded-md border border-zinc-700 transition-colors"
                                  title={`Last ned offisielt bilag for ${day.settlementCode || day.date} som PDF`}
                                >
                                  <FileText className="w-3 h-3" />
                                  Bilag PDF
                                </a>
                                <button
                                  type="button"
                                  onClick={() => setDailyPrintTarget({ mode: "day", day })}
                                  className="inline-flex items-center gap-1 px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs rounded-md border border-zinc-700 transition-colors"
                                  title={`Forhåndsvis / skriv ut ${day.settlementCode || day.date}`}
                                >
                                  <Printer className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDispatchToFiken(day, isSent)}
                                  disabled={dispatchingDate === day.date}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border transition-colors disabled:opacity-50 ${
                                    isSent
                                      ? "bg-zinc-900 hover:bg-zinc-800 text-emerald-300 border-emerald-500/30"
                                      : "bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 border-white/[0.18]"
                                  }`}
                                  title={
                                    isSent
                                      ? `Allerede sendt til ${dispatch.recipientEmail}. Klikk for å sende på nytt.`
                                      : `Send ${day.settlementCode || day.date} som PDF til ${dailyReport?.voucherEmail || "bilags-e-post"}`
                                  }
                                >
                                  {dispatchingDate === day.date ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Send className="w-3 h-3" />
                                  )}
                                  {isSent ? "Sendt" : "Send"}
                                </button>
                                <a
                                  href={`/api/admin/receipts/daily-summary?format=csv&date=${day.date}`}
                                  download
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs rounded-md border border-zinc-700 transition-colors"
                                  title={`Last ned enkeltkvitteringer for ${day.date} som CSV`}
                                >
                                  <Download className="w-3 h-3" />
                                  CSV
                                </a>
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-zinc-950/80">
                              <td colSpan={12} className="px-6 py-4">
                                <div className="text-xs font-medium text-zinc-400 mb-2">
                                  Enkeltkvitteringer for {day.settlementCode || `DO-${day.settlementNumber}`} · {day.date} (tidssone Europe/Oslo):
                                </div>
                                <div className="border border-zinc-800 rounded-xl overflow-hidden">
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-zinc-900/90 text-zinc-400">
                                      <tr>
                                        <th className="px-3 py-2 font-medium">Klokkeslett</th>
                                        <th className="px-3 py-2 font-medium">Kvitteringsnummer</th>
                                        <th className="px-3 py-2 font-medium">Kunde / Opplevelse</th>
                                        <th className="px-3 py-2 font-medium">Status</th>
                                        <th className="px-3 py-2 font-medium text-right">MVA</th>
                                        <th className="px-3 py-2 font-medium text-right">Grunnlag</th>
                                        <th className="px-3 py-2 font-medium text-right">Utg. MVA</th>
                                        <th className="px-3 py-2 font-medium text-right">Beløp inkl. MVA</th>
                                        <th className="px-3 py-2 font-medium text-right">Gebyr (7770)</th>
                                        <th className="px-3 py-2 font-medium text-right">Akkumulert etter</th>
                                        <th className="px-3 py-2 font-medium text-right">Vis</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-800/60">
                                      {(day.receipts || []).map((r: any) => {
                                        const matchedTx = transactions.find((t) => t.id === r.id);
                                        return (
                                          <tr
                                            key={r.id}
                                            className="hover:bg-zinc-900/40"
                                          >
                                            <td className="px-3 py-2 font-mono text-zinc-200">
                                              {r.osloTime}
                                            </td>
                                            <td className="px-3 py-2 font-mono text-white font-semibold">
                                              {r.receiptNumber}
                                              <span className="text-zinc-500 font-normal ml-1.5">#{r.sequenceNo}</span>
                                            </td>
                                            <td className="px-3 py-2 text-zinc-200">
                                              <span className="font-medium">{r.customerName}</span>
                                              {r.companyName ? ` (${r.companyName})` : ""}
                                              <span className="text-zinc-500"> · {r.experienceName}</span>
                                              {r.discountCode && (
                                                <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-200 border border-white/[0.16] font-mono text-[10px] font-semibold">
                                                  {r.discountCode}
                                                </span>
                                              )}
                                            </td>
                                            <td className="px-3 py-2">
                                              <span
                                                className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                                  r.amount < 0
                                                    ? "bg-blue-500/20 text-blue-300"
                                                    : "bg-emerald-500/20 text-emerald-300"
                                                }`}
                                              >
                                                {r.status}
                                              </span>
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-zinc-300">
                                              {Number(r.vatRatePercent || 0)} %
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-zinc-300">
                                              {Number(r.netAmount ?? r.amount).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-amber-300">
                                              {Number(r.vatAmount || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                                            </td>
                                            <td className={`px-3 py-2 text-right font-mono font-semibold ${r.amount < 0 ? "text-red-400" : "text-emerald-400"}`}>
                                              {Number(r.amount).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-zinc-400">
                                              {Number(r.vippsFee || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-zinc-200">
                                              {Number(r.runningNetTurnover).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                                            </td>
                                            <td className="px-3 py-2 text-right">
                                              {matchedTx && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleViewReceipt(matchedTx)}
                                                  className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded border border-zinc-700"
                                                >
                                                  Åpne
                                                </button>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                                <div className="mt-2 text-[11px] text-zinc-400 flex flex-wrap justify-between gap-2">
                                  <span>Støttelinje (påvirker ikke brutto/netto salg): Bank og kortgebyrer føres mot KTO 7770 Bank- og kortgebyrer (2,99 % + 1 kr per salg).</span>
                                  <span className="font-mono text-zinc-300">
                                    Dagens gebyr: {Number(day.vippsFee || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr · Est. utbetaling: {Number(day.estimatedVippsPayout ?? day.netTurnover).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr
                                  </span>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
                {dailyReport?.days?.length > 0 && (
                  <tfoot className="bg-zinc-900/90 border-t border-zinc-700 text-xs font-semibold text-zinc-200">
                    <tr>
                      <td className="px-4 py-3.5" colSpan={3}>Sum totalt ({dailyReport.summary.totalDays} dager)</td>
                      <td className="px-4 py-3.5 text-right">{dailyReport.summary.totalReceipts}</td>
                      <td className="px-4 py-3.5 text-right">{Number(dailyReport.summary.totalGrossSales || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr</td>
                      <td className="px-4 py-3.5 text-right font-mono">{Number(dailyReport.summary.totalRevenue0Vat || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr</td>
                      <td className="px-4 py-3.5 text-right font-mono">{Number((dailyReport.summary.totalRevenue12VatBasis || 0) + (dailyReport.summary.totalRevenue25VatBasis || 0)).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr</td>
                      <td className="px-4 py-3.5 text-right font-mono text-amber-300">{Number(dailyReport.summary.totalOutgoingVat || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr</td>
                      <td className="px-4 py-3.5 text-right text-emerald-400">{Number(dailyReport.summary.totalNetTurnover || 0).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr</td>
                      <td className="px-4 py-3.5" colSpan={3}></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      ) : viewMode === "giftcard_monthly" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="apple-surface rounded-2xl p-4">
              <div className="text-xs text-zinc-400">
                Innløste betalte gavekort ({giftCardMonthlyReport?.summary?.totalPaidRedemptionCount || 0} innløsninger)
              </div>
              <div className="apple-display text-2xl font-semibold text-white mt-1 tabular-nums">
                {formatNok(giftCardMonthlyReport?.summary?.totalPaidRedeemedAmount || 0)} kr
              </div>
              <div className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                {giftCardMonthlyReport?.summary?.totalMonthsWithPaidRedemptions || 0} måneder med avgiftspliktig innløsning (sendes automatisk til Fiken ved månedslutt)
              </div>
            </div>

            <div className="apple-surface rounded-2xl p-4">
              <div className="text-xs text-zinc-400">Inntektsføring &amp; MVA ved innløsning</div>
              <div className="apple-display text-2xl font-semibold text-amber-300 mt-1 tabular-nums">
                {formatNok(giftCardMonthlyReport?.summary?.totalOutgoingVat || 0)} kr MVA
              </div>
              <div className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                0 %: {formatNok(giftCardMonthlyReport?.summary?.totalRevenue0VatBasis || 0)} kr · 12 % gr.l.: {formatNok(giftCardMonthlyReport?.summary?.totalRevenue12VatBasis || 0)} kr
              </div>
            </div>

            <div className="apple-surface rounded-2xl p-4">
              <div className="text-xs text-zinc-400">Avstemming: Solgt (0 % MVA) &amp; Goodwill</div>
              <div className="apple-display text-2xl font-semibold text-white mt-1 tabular-nums">
                {formatNok(giftCardMonthlyReport?.summary?.totalSoldPaidAmount || 0)} kr solgt
              </div>
              <div className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                {giftCardMonthlyReport?.summary?.totalSoldPaidCount || 0} betalte kort · Goodwill innløst (utelatt): {formatNok(giftCardMonthlyReport?.summary?.totalGoodwillRedeemedAmount || 0)} kr ({giftCardMonthlyReport?.summary?.totalGoodwillRedemptionCount || 0} stk)
              </div>
            </div>
          </div>

          {/* Mobile/Tablet Cards for Monthly Gift Card Report */}
          <div className="xl:hidden space-y-3">
            {!giftCardMonthlyReport?.months || giftCardMonthlyReport.months.length === 0 ? (
              <div className="apple-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
                Ingen gavekorttransaksjoner eller innløsninger funnet enda.
              </div>
            ) : (
              giftCardMonthlyReport.months.map((m: any) => {
                const isExpanded = expandedMonth === m.month;
                const hasPaidRedemptions = m.paidRedemptionCount > 0;
                const dispatch = (giftCardMonthlyReport.dispatches || []).find(
                  (d: any) => d.month === m.month
                );
                const isSent = dispatch?.status === "sent";
                const isFailed = dispatch?.status === "failed";

                return (
                  <div key={m.month} className="apple-surface-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-mono font-semibold text-sm ${hasPaidRedemptions ? "text-white" : "text-zinc-400"}`}>
                            {m.reportCode || "Kun info"}
                          </span>
                          <span className="font-mono text-xs text-zinc-400 tabular-nums">{m.month}</span>
                          {isSent ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              Sendt
                            </span>
                          ) : isFailed ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 text-[10px] font-semibold">
                              <AlertCircle className="w-2.5 h-2.5" />
                              Feilet
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                          {m.paidRedemptionCount} innløsninger · {m.soldPaidCount} solgt ({formatNok(m.soldPaidAmount)} kr)
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-base font-semibold text-emerald-400 tabular-nums">
                          {formatNok(m.paidTotalAmount)} kr
                        </div>
                        <div className="text-[11px] font-mono text-amber-300 tabular-nums">
                          MVA: {formatNok(m.outgoingVat)} kr
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setExpandedMonth(isExpanded ? null : m.month)}
                        className="apple-press px-2.5 py-1.5 bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs rounded-lg font-medium"
                      >
                        {isExpanded ? "Skjul" : `Detaljer (${m.redemptions?.length || 0})`}
                      </button>
                      {hasPaidRedemptions && (
                        <>
                          <a
                            href={`/api/admin/gift-cards/monthly-summary?format=pdf&month=${m.month}`}
                            download
                            className="apple-press inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] text-amber-300 text-xs rounded-lg font-medium"
                          >
                            <FileText className="w-3 h-3" />
                            Bilag PDF
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDispatchGiftCardMonthToFiken(m, isSent)}
                            disabled={dispatchingMonth === m.month}
                            className={`apple-press inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border font-medium disabled:opacity-50 ${
                              isSent
                                ? "bg-white/[0.05] text-emerald-300 border-emerald-500/30"
                                : "bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 border-white/[0.14]"
                            }`}
                          >
                            {dispatchingMonth === m.month ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Send className="w-3 h-3" />
                            )}
                            {isSent ? "Sendt" : "Send"}
                          </button>
                        </>
                      )}
                      {(m.redemptions?.length || 0) > 0 && (
                        <a
                          href={`/api/admin/gift-cards/monthly-summary?format=csv&month=${m.month}`}
                          download
                          className="apple-press inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-xs rounded-lg font-medium"
                        >
                          <Download className="w-3 h-3" />
                          CSV
                        </a>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="pt-2 border-t border-white/[0.08] space-y-2">
                        {!m.redemptions || m.redemptions.length === 0 ? (
                          <div className="text-xs text-zinc-500 py-1">
                            Ingen innløsninger denne måneden.
                          </div>
                        ) : (
                          m.redemptions.map((r: any) => (
                            <div
                              key={r.id}
                              className="p-2.5 rounded-xl bg-black/40 border border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-semibold text-white">
                                  {r.giftCardCode}
                                </div>
                                <div className="text-zinc-300 truncate">
                                  {r.customerName} · {r.experienceName}
                                </div>
                                <div className="text-[11px] text-zinc-500 tabular-nums">
                                  {r.osloDate} {r.osloTime} · {r.vatRatePercent} % MVA
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="font-mono font-semibold text-white tabular-nums">
                                  {formatNok(r.amount)} kr
                                </div>
                                <div className="text-[10px] font-mono text-amber-300 tabular-nums">
                                  MVA {formatNok(r.vatAmount)} kr
                                </div>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden xl:flex apple-surface rounded-2xl flex-col w-full max-w-full">
            <div className="overflow-x-auto max-h-[70vh] rounded-2xl relative w-full">
              <table className="w-full text-left text-sm whitespace-nowrap min-w-[1260px]">
                <thead className="bg-zinc-900 shadow-[0_1px_0_0_#27272a] text-zinc-400 sticky top-0 z-20">
                  <tr>
                    <th className="px-4 py-3.5 font-medium">Rapportnr.</th>
                    <th className="px-4 py-3.5 font-medium">Måned (Oslo)</th>
                    <th className="px-4 py-3.5 font-medium">Bilagsdato</th>
                    <th className="px-4 py-3.5 font-medium text-right">Betalte innløsn.</th>
                    <th className="px-4 py-3.5 font-medium text-right">0 % MVA</th>
                    <th className="px-4 py-3.5 font-medium text-right">12 % gr.l.</th>
                    <th className="px-4 py-3.5 font-medium text-right">Utg. MVA</th>
                    <th className="px-4 py-3.5 font-medium text-right">Sum innløst</th>
                    <th className="px-4 py-3.5 font-medium text-right">Solgt i mnd (0 %)</th>
                    <th className="px-4 py-3.5 font-medium text-right">Goodwill (utelatt)</th>
                    <th className="px-4 py-3.5 font-medium text-right">Detaljer / PDF / Send</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/50">
                  {!giftCardMonthlyReport?.months || giftCardMonthlyReport.months.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-6 py-10 text-center text-zinc-400">
                        Ingen gavekorttransaksjoner eller innløsninger funnet enda.
                      </td>
                    </tr>
                  ) : (
                    giftCardMonthlyReport.months.map((m: any) => {
                      const isExpanded = expandedMonth === m.month;
                      const hasPaidRedemptions = m.paidRedemptionCount > 0;
                      const dispatch = (giftCardMonthlyReport.dispatches || []).find(
                        (d: any) => d.month === m.month
                      );
                      const isSent = dispatch?.status === "sent";
                      const isFailed = dispatch?.status === "failed";

                      return (
                        <React.Fragment key={m.month}>
                          <tr
                            onClick={() => setExpandedMonth(isExpanded ? null : m.month)}
                            className="cursor-pointer transition-colors hover:bg-zinc-800/30"
                          >
                            <td className="px-4 py-3.5 font-mono text-zinc-200">
                              <div className="flex items-center gap-2">
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-zinc-400" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-zinc-400" />
                                )}
                                <span className={`font-bold ${hasPaidRedemptions ? "text-white" : "text-zinc-500"}`}>
                                  {m.reportCode || "Kun info"}
                                </span>
                                {isSent ? (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-sans text-[10px] font-semibold"
                                    title={`Sendt til ${dispatch.recipientEmail} (${new Date(dispatch.sentAt).toLocaleString("nb-NO")})`}
                                  >
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    Sendt
                                  </span>
                                ) : isFailed ? (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 font-sans text-[10px] font-semibold"
                                    title={dispatch.errorMessage || "Sending feilet"}
                                  >
                                    <AlertCircle className="w-2.5 h-2.5" />
                                    Feilet
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 font-mono font-semibold text-zinc-200">{m.month}</td>
                            <td className="px-4 py-3.5 font-mono text-zinc-400">{m.periodEndDate}</td>
                            <td className="px-4 py-3.5 text-right font-semibold text-zinc-200">{m.paidRedemptionCount}</td>
                            <td className="px-4 py-3.5 text-right font-mono text-zinc-200">{formatNok(m.revenue0VatBasis)} kr</td>
                            <td className="px-4 py-3.5 text-right font-mono text-zinc-200">{formatNok(m.revenue12VatBasis)} kr</td>
                            <td className="px-4 py-3.5 text-right font-mono text-amber-300 font-semibold">{formatNok(m.outgoingVat)} kr</td>
                            <td className="px-4 py-3.5 text-right font-semibold text-emerald-400">{formatNok(m.paidTotalAmount)} kr</td>
                            <td className="px-4 py-3.5 text-right font-mono text-zinc-300">
                              {formatNok(m.soldPaidAmount)} kr
                              <span className="text-[11px] text-zinc-500 ml-1">({m.soldPaidCount})</span>
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-zinc-400">
                              {formatNok(m.goodwillTotalAmount)} kr
                              {m.goodwillRedemptionCount > 0 && (
                                <span className="text-[11px] text-zinc-500 ml-1">({m.goodwillRedemptionCount})</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setExpandedMonth(isExpanded ? null : m.month)}
                                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded-md border border-zinc-700 transition-colors"
                                >
                                  {isExpanded ? "Skjul" : `Detaljer (${m.redemptions?.length || 0})`}
                                </button>
                                {hasPaidRedemptions && (
                                  <>
                                    <a
                                      href={`/api/admin/gift-cards/monthly-summary?format=pdf&month=${m.month}`}
                                      download
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-amber-300 text-xs rounded-md border border-zinc-700 transition-colors"
                                      title={`Last ned bilag for ${m.reportCode} (${m.month}) som PDF`}
                                    >
                                      <FileText className="w-3 h-3" />
                                      Bilag PDF
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => handleDispatchGiftCardMonthToFiken(m, isSent)}
                                      disabled={dispatchingMonth === m.month}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border transition-colors disabled:opacity-50 ${
                                        isSent
                                          ? "bg-zinc-900 hover:bg-zinc-800 text-emerald-300 border-emerald-500/30"
                                          : "bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 border-white/[0.18]"
                                      }`}
                                      title={
                                        isSent
                                          ? `Allerede sendt til ${dispatch.recipientEmail}. Klikk for å sende på nytt.`
                                          : `Send ${m.reportCode} (${m.month}) som PDF til ${giftCardMonthlyReport?.voucherEmail || "bilags-e-post"}`
                                      }
                                    >
                                      {dispatchingMonth === m.month ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Send className="w-3 h-3" />
                                      )}
                                      {isSent ? "Sendt" : "Send"}
                                    </button>
                                  </>
                                )}
                                {(m.redemptions?.length || 0) > 0 && (
                                  <a
                                    href={`/api/admin/gift-cards/monthly-summary?format=csv&month=${m.month}`}
                                    download
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs rounded-md border border-zinc-700 transition-colors"
                                    title={`Last ned innløsninger for ${m.month} som CSV`}
                                  >
                                    <Download className="w-3 h-3" />
                                    CSV
                                  </a>
                                )}
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-zinc-950/80">
                              <td colSpan={11} className="px-6 py-4">
                                <div className="text-xs font-medium text-zinc-400 mb-2">
                                  Innløsninger for {m.month} (Europe/Oslo):
                                </div>
                                {!m.redemptions || m.redemptions.length === 0 ? (
                                  <div className="text-xs text-zinc-500 py-2">
                                    Ingen innløsninger denne måneden (kun salg av gavekort: {m.soldPaidCount} stk · {formatNok(m.soldPaidAmount)} kr).
                                  </div>
                                ) : (
                                  <div className="border border-zinc-800 rounded-xl overflow-hidden">
                                    <table className="w-full text-left text-xs">
                                      <thead className="bg-zinc-900/90 text-zinc-400">
                                        <tr>
                                          <th className="px-3 py-2 font-medium">Dato / Kl.</th>
                                          <th className="px-3 py-2 font-medium">Gavekortkode</th>
                                          <th className="px-3 py-2 font-medium">Kunde / Opplevelse</th>
                                          <th className="px-3 py-2 font-medium">Type</th>
                                          <th className="px-3 py-2 font-medium text-right">MVA</th>
                                          <th className="px-3 py-2 font-medium text-right">Grunnlag</th>
                                          <th className="px-3 py-2 font-medium text-right">Utg. MVA</th>
                                          <th className="px-3 py-2 font-medium text-right">Innløst beløp</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-zinc-800/60">
                                        {m.redemptions.map((r: any) => (
                                          <tr key={r.id} className="hover:bg-zinc-900/40">
                                            <td className="px-3 py-2 font-mono text-zinc-200">
                                              {r.osloDate} {r.osloTime}
                                            </td>
                                            <td className="px-3 py-2 font-mono text-white font-semibold">
                                              {r.giftCardCode}
                                            </td>
                                            <td className="px-3 py-2 text-zinc-200">
                                              <span className="font-medium">{r.customerName}</span>
                                              <span className="text-zinc-500"> · {r.experienceName}</span>
                                              {r.note && (
                                                <span className="text-zinc-500"> ({r.note})</span>
                                              )}
                                            </td>
                                            <td className="px-3 py-2">
                                              {r.isPaidGiftCard ? (
                                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300">
                                                  Betalt ({r.giftCardPaymentType})
                                                </span>
                                              ) : (
                                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-zinc-700/60 text-zinc-300">
                                                  Goodwill (ikke inntekt)
                                                </span>
                                              )}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-zinc-300">
                                              {r.vatRatePercent} %
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-zinc-300">
                                              {formatNok(r.netAmount)} kr
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono text-amber-300">
                                              {formatNok(r.vatAmount)} kr
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono font-semibold text-white">
                                              {formatNok(r.amount)} kr
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Search */}
          <div className="apple-surface p-3 rounded-2xl">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Søk etter kvitteringsnr (KV-1001), navn, booking ref..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-black/50 border border-white/[0.07] rounded-xl pl-9 pr-3 py-2 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
              />
            </div>
          </div>

          {/* Mobile Receipt Cards (lg:hidden) */}
          <div className="lg:hidden space-y-3">
            {filteredTransactions.length === 0 ? (
              <div className="apple-surface rounded-2xl px-4 py-10 text-center text-sm text-zinc-400">
                Ingen kvitteringer eller transaksjoner funnet.
              </div>
            ) : (
              filteredTransactions.map((tx) => {
                const isRefund = tx.type === 'refund' || tx.amount < 0 || tx.status === 'REFUNDED';
                const absAmount = Math.abs(tx.amount || 0);
                const receiptCode = getReceiptDisplayCode(tx);
                const shortDate = tx.createdAtDate.toLocaleString("no-NO", {
                  day: '2-digit',
                  month: '2-digit',
                  year: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div key={tx.id} className="apple-surface-card rounded-2xl p-4 space-y-2.5">
                    {/* Top: Receipt code + Date | Amount + Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-sm text-white">
                          {receiptCode}
                        </div>
                        <div className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
                          {shortDate}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-base font-semibold tabular-nums ${
                            isRefund ? 'text-red-400' : 'text-emerald-400'
                          }`}
                        >
                          {isRefund ? '-' : '+'}{absAmount.toFixed(2)} kr
                        </div>
                        <span
                          className={`mt-0.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            isRefund
                              ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {isRefund ? 'Refundert' : 'Innbetalt'}
                        </span>
                      </div>
                    </div>

                    {/* Customer + VAT + Badges */}
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-zinc-100 truncate">
                        {tx.firstName} {tx.lastName}
                      </div>
                      <div className="text-[11px] text-zinc-400 tabular-nums">
                        {isRefund ? 'Kreditnota' : 'Salgskvittering'}
                        {Number(tx.vatRate || 0) > 0
                          ? ` · ${tx.vatRate}% MVA (${Math.abs(Number(tx.vatAmount || 0)).toFixed(2)} kr)`
                          : ' · 0% MVA'}
                      </div>
                      {(tx.discountCode || tx.giftCardCode) && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {tx.discountCode && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-200 border border-white/[0.16] font-mono text-[10px] font-semibold">
                              Rabattkode: {tx.discountCode}
                            </span>
                          )}
                          {tx.giftCardCode && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-[10px] font-semibold">
                              Gavekort: {tx.giftCardCode}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => handleViewReceipt(tx)}
                        className={`apple-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border font-medium cursor-pointer ${
                          isRefund
                            ? 'bg-red-500/10 hover:bg-red-500/20 text-red-300 border-red-500/30'
                            : 'bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 border-white/[0.12]'
                        }`}
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>{isRefund ? 'Kreditnota' : 'Kvittering'}</span>
                      </button>

                      {!isRefund &&
                        tx.booking &&
                        (tx.booking.amountPaid > 0 || tx.amount > 0) &&
                        tx.status !== 'REFUNDED' && (
                          <button
                            type="button"
                            onClick={() => handleRefund(tx)}
                            disabled={refundingId === tx.id}
                            className="apple-press inline-flex items-center gap-1 px-2.5 py-1.5 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 text-xs rounded-lg border border-orange-500/30 disabled:opacity-50 font-medium cursor-pointer"
                          >
                            {refundingId === tx.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : null}
                            <span>Refunder (Vipps)</span>
                          </button>
                        )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Receipt Table (hidden lg:block) */}
          <div className="hidden lg:flex apple-surface rounded-2xl flex-col w-full max-w-full overflow-hidden">
            <div className="overflow-x-auto max-h-[70vh] relative w-full">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-900 shadow-[0_1px_0_0_#27272a] text-zinc-400 sticky top-0 z-20">
                  <tr>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Kvittering</th>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Kunde</th>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Ref / Detaljer</th>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Beløp</th>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Status</th>
                    <th className="px-4 py-3.5 font-medium text-right whitespace-nowrap">Handlinger</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/50">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-zinc-400 font-medium">
                        Ingen kvitteringer eller transaksjoner funnet.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx) => {
                      const isRefund = tx.type === 'refund' || tx.amount < 0 || tx.status === 'REFUNDED';
                      const absAmount = Math.abs(tx.amount || 0);
                      const receiptCode = getReceiptDisplayCode(tx);

                      return (
                        <tr key={tx.id} className="hover:bg-zinc-800/20 transition-colors">
                          <td className="px-4 py-3.5 whitespace-nowrap align-top">
                            <div className="font-mono font-semibold text-white text-xs">{receiptCode}</div>
                            <div className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                              {tx.createdAtDate.toLocaleString("no-NO", {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <div className="font-medium text-zinc-200 max-w-[200px] truncate" title={`${tx.firstName} ${tx.lastName}`}>
                              {tx.firstName} {tx.lastName}
                            </div>
                            {tx.email && (
                              <div className="text-xs text-zinc-500 max-w-[200px] truncate" title={tx.email}>
                                {tx.email}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <div
                              className="font-mono text-zinc-300 text-xs max-w-[155px] truncate"
                              title={tx.bookingId || tx.paymentRef || 'N/A'}
                            >
                              {tx.bookingId || tx.paymentRef || 'N/A'}
                            </div>
                            {(tx.discountCode || tx.giftCardCode) && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {tx.discountCode && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-200 border border-white/[0.16] font-mono text-[10px] font-semibold">
                                    Rabattkode: {tx.discountCode}
                                  </span>
                                )}
                                {tx.giftCardCode && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-[10px] font-semibold">
                                    Gavekort: {tx.giftCardCode}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap align-top">
                            {isRefund ? (
                              <div>
                                <div className="font-bold text-red-400 text-sm tabular-nums">-{absAmount.toFixed(2)} NOK</div>
                                <div className="text-[11px] text-zinc-500 tabular-nums">
                                  Kreditnota{Number(tx.vatRate || 0) > 0 ? ` · ${tx.vatRate}% MVA (${Math.abs(Number(tx.vatAmount || 0)).toFixed(2)} kr)` : ' · 0% MVA'}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="font-bold text-emerald-400 text-sm tabular-nums">+{absAmount.toFixed(2)} NOK</div>
                                <div className="text-[11px] text-zinc-500 tabular-nums">
                                  Salgskvittering{Number(tx.vatRate || 0) > 0 ? ` · ${tx.vatRate}% MVA (${Number(tx.vatAmount || 0).toFixed(2)} kr)` : ' · 0% MVA'}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap align-top">
                            {isRefund ? (
                              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full inline-flex items-center bg-blue-500/15 text-blue-300 border border-blue-500/30">
                                Refundert
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full inline-flex items-center bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Innbetalt
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap align-top">
                            <div className="flex items-center justify-end gap-2">
                              {!isRefund && tx.booking && (tx.booking.amountPaid > 0 || tx.amount > 0) && tx.status !== 'REFUNDED' && (
                                <button
                                  onClick={() => handleRefund(tx)}
                                  disabled={refundingId === tx.id}
                                  className="apple-press inline-flex items-center gap-1 px-2.5 py-1.5 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 text-xs rounded-lg transition-colors border border-orange-500/30 disabled:opacity-50 font-medium cursor-pointer"
                                  title="Refunder via Vipps og opprett kreditnota"
                                >
                                  {refundingId === tx.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : null}
                                  Refunder
                                </button>
                              )}

                              <button
                                onClick={() => handleViewReceipt(tx)}
                                className={`apple-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-colors border font-medium cursor-pointer ${
                                  isRefund
                                    ? 'bg-red-500/10 hover:bg-red-500/20 text-red-300 border-red-500/30'
                                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                                }`}
                                title={isRefund ? "Åpne Kreditnota / Refusjonskvittering" : "Åpne Salgskvittering"}
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                {isRefund ? "Kreditnota" : "Kvittering"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Dialog open={isReceiptOpen} onOpenChange={setIsReceiptOpen}>
        <DialogContent className="max-w-lg bg-zinc-100 p-0 overflow-hidden border-zinc-300 sm:rounded-xl">
          <DialogHeader className="sr-only">
            <DialogTitle>Salgskvittering</DialogTitle>
            <DialogDescription>
              Utskriftsvennlig salgskvittering for bokføring.
            </DialogDescription>
          </DialogHeader>
          
          <div className="max-h-[85vh] overflow-y-auto w-full receipt-print-container">
            {renderReceipt()}
          </div>
          
          <div className="p-4 bg-zinc-200 border-t border-zinc-300 flex justify-end gap-3 print:hidden">
             <button 
                onClick={() => setIsReceiptOpen(false)}
                className="px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-300 rounded-lg transition-colors"
             >
               Lukk
             </button>
             <button 
                onClick={() => {
                  const printContents = document.querySelector('.receipt-print-container')?.innerHTML;
                  if (printContents) {
                    printHtmlDocument(
                      `Kvittering ${getReceiptDisplayCode(selectedTx)}`,
                      `<div class="receipt-wrapper">${printContents}</div>`,
                      false
                    );
                  } else {
                    window.print();
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-white text-black hover:bg-zinc-200 rounded-lg transition-colors shadow-sm"
             >
               <Printer className="w-4 h-4" /> Skriv ut
             </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(dailyPrintTarget)} onOpenChange={(open) => !open && setDailyPrintTarget(null)}>
        <DialogContent className="max-w-5xl bg-zinc-100 p-0 overflow-hidden border-zinc-300 sm:rounded-xl text-zinc-900">
          <DialogHeader className="sr-only">
            <DialogTitle>Dagsoppgjørsrapport</DialogTitle>
            <DialogDescription>
              Utskriftsvennlig dagsoppgjørsrapport for regnskap og arkivering (PDF).
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[82vh] overflow-y-auto bg-white p-8 daily-settlement-print-container">
            {dailyPrintTarget?.mode === "day" ? (() => {
              const day = dailyPrintTarget.day;
              const code = day.settlementCode || `DO-${day.settlementNumber}`;
              return (
                <div className="space-y-5 text-zinc-900">
                  <div className="header flex justify-between items-start border-b-2 border-zinc-900 pb-4">
                    <div>
                      <h2 className="header-title text-xl font-bold uppercase tracking-wide">
                        Vipps Dagsoppgjør {code}
                      </h2>
                      <p className="header-sub text-xs text-zinc-600 mt-0.5">
                        Krs VR Arena AS · Org.nr 936 318 878 · Betalingsløsning: VIPPS (Nettbutikk)
                      </p>
                    </div>
                    <div className="text-right font-mono text-xs text-zinc-700">
                      <div>Dato (Europe/Oslo): <strong>{day.date}</strong></div>
                      <div>Tidspunkt utskrift: {new Date().toLocaleString("no-NO")}</div>
                    </div>
                  </div>

                  <div className="meta-grid grid grid-cols-2 sm:grid-cols-4 gap-3 bg-zinc-50 border border-zinc-200 rounded-lg p-3">
                    <div>
                      <div className="meta-label text-[10px] uppercase text-zinc-500 font-semibold">Dagsoppgjørsnr.</div>
                      <div className="meta-value font-mono font-bold text-sm mt-0.5">{code}</div>
                    </div>
                    <div>
                      <div className="meta-label text-[10px] uppercase text-zinc-500 font-semibold">Kvitteringsserie</div>
                      <div className="meta-value font-mono font-bold text-sm mt-0.5">
                        {day.firstReceiptNumber === day.lastReceiptNumber
                          ? day.firstReceiptNumber
                          : `${day.firstReceiptNumber} – ${day.lastReceiptNumber}`}
                      </div>
                    </div>
                    <div>
                      <div className="meta-label text-[10px] uppercase text-zinc-500 font-semibold">Antall bilag</div>
                      <div className="meta-value font-bold text-sm mt-0.5">
                        {day.receiptCount} ({day.paymentCount} salg / {day.refundCount} ref.)
                      </div>
                    </div>
                    <div>
                      <div className="meta-label text-[10px] uppercase text-zinc-500 font-semibold">Dagens sum / Akkumulert</div>
                      <div className="meta-value font-mono font-bold text-sm mt-0.5">
                        {formatNok(day.netTurnover)} kr / {formatNok(day.accumulatedTurnover)} kr
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs border border-zinc-200 rounded-lg p-3 bg-white">
                    <div>
                      <span className="text-zinc-500">Omsetning 0 % MVA:</span>{" "}
                      <strong className="font-mono">{formatNok(day.revenue0Vat)} kr</strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">MVA-pliktig gr.l. (12 % / mva):</span>{" "}
                      <strong className="font-mono">{formatNok(Number(day.revenue12VatBasis || 0) + Number(day.revenue25VatBasis || 0) + Number(day.revenueOtherVatBasis || 0))} kr</strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">Utgående MVA:</span>{" "}
                      <strong className="font-mono">{formatNok(day.outgoingVat)} kr</strong>
                    </div>
                  </div>

                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-300 bg-zinc-100 text-zinc-700">
                        <th className="py-2 px-2 text-left">Kvitteringsnr.</th>
                        <th className="py-2 px-2 text-left">Klokkeslett</th>
                        <th className="py-2 px-2 text-left">Kunde / Beskrivelse</th>
                        <th className="py-2 px-2 text-left">Status</th>
                        <th className="py-2 px-2 text-right">MVA %</th>
                        <th className="py-2 px-2 text-right">Grunnlag</th>
                        <th className="py-2 px-2 text-right">MVA</th>
                        <th className="py-2 px-2 text-right">Beløp</th>
                        <th className="py-2 px-2 text-right">Gebyr (7770)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {(day.receipts || []).map((r: any) => (
                        <tr key={r.id}>
                          <td className="py-2 px-2 font-mono font-semibold">{r.receiptNumber}</td>
                          <td className="py-2 px-2 font-mono">{r.osloTime}</td>
                          <td className="py-2 px-2">
                            {r.customerName}
                            {r.experienceName ? ` · ${r.experienceName}` : ""}
                          </td>
                          <td className="py-2 px-2">{r.status}</td>
                          <td className="py-2 px-2 text-right font-mono">{Number(r.vatRatePercent || 0)} %</td>
                          <td className="py-2 px-2 text-right font-mono">{formatNok(r.netAmount ?? r.amount)} kr</td>
                          <td className="py-2 px-2 text-right font-mono">{formatNok(r.vatAmount || 0)} kr</td>
                          <td className="py-2 px-2 text-right font-mono font-semibold">{formatNok(r.amount)} kr</td>
                          <td className="py-2 px-2 text-right font-mono text-zinc-600">{formatNok(r.vippsFee || 0)} kr</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-zinc-900 bg-zinc-50 font-bold">
                        <td className="py-2 px-2" colSpan={5}>Sum {code} ({day.date})</td>
                        <td className="py-2 px-2 text-right font-mono">
                          {formatNok(Number(day.revenue0Vat || 0) + Number(day.revenue12VatBasis || 0) + Number(day.revenue25VatBasis || 0) + Number(day.revenueOtherVatBasis || 0))} kr
                        </td>
                        <td className="py-2 px-2 text-right font-mono">{formatNok(day.outgoingVat)} kr</td>
                        <td className="py-2 px-2 text-right font-mono">{formatNok(day.netTurnover)} kr</td>
                        <td className="py-2 px-2 text-right font-mono text-zinc-700">{formatNok(day.vippsFee || 0)} kr</td>
                      </tr>
                    </tfoot>
                  </table>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-900">
                        KONTERINGSOPPSUMMERING FOR FIKEN
                      </h4>
                      <span className="text-[11px] text-zinc-500">
                        Bookinger (KTO 3050) vs. Gavekort (KTO 2900/2970)
                      </span>
                    </div>
                    <table className="w-full text-xs border-collapse border border-zinc-300">
                      <thead>
                        <tr className="border-b border-zinc-300 bg-zinc-100 text-zinc-700">
                          <th className="py-1.5 px-2 text-left">Kategori / Fiken-konto</th>
                          <th className="py-1.5 px-2 text-right">Antall</th>
                          <th className="py-1.5 px-2 text-right">MVA</th>
                          <th className="py-1.5 px-2 text-right">Grunnlag</th>
                          <th className="py-1.5 px-2 text-right">Utg. MVA</th>
                          <th className="py-1.5 px-2 text-right">Sum inkl. MVA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 bg-white">
                        {(() => {
                          const bSum = day.bookingSummary || {
                            count: day.receiptCount,
                            vat0Basis: day.revenue0Vat,
                            vat12Basis: day.revenue12VatBasis,
                            vat25Basis: day.revenue25VatBasis,
                            vatOtherBasis: day.revenueOtherVatBasis,
                            outgoingVat: day.outgoingVat,
                            netTurnover: day.netTurnover,
                          };
                          const gSum = day.giftCardSummary || {
                            count: 0,
                            vat0Basis: 0,
                            netTurnover: 0,
                          };
                          const bTaxableBasis = Number(bSum.vat12Basis || 0) + Number(bSum.vat25Basis || 0) + Number(bSum.vatOtherBasis || 0);
                          const hasZeroBookings = Math.abs(bSum.vat0Basis || 0) > 0.005;
                          const hasTaxableBookings = Math.abs(bTaxableBasis) > 0.005 || Math.abs(bSum.outgoingVat || 0) > 0.005;
                          return (
                            <>
                              {hasTaxableBookings && hasZeroBookings ? (
                                <>
                                  <tr>
                                    <td className="py-1.5 px-2 font-medium">VR-opplevelser / Bookinger (KTO 3050 · 12 % MVA)</td>
                                    <td className="py-1.5 px-2 text-right font-mono">-</td>
                                    <td className="py-1.5 px-2 text-right font-mono">12 %</td>
                                    <td className="py-1.5 px-2 text-right font-mono">{formatNok(bTaxableBasis)} kr</td>
                                    <td className="py-1.5 px-2 text-right font-mono">{formatNok(bSum.outgoingVat)} kr</td>
                                    <td className="py-1.5 px-2 text-right font-mono font-semibold">{formatNok(bTaxableBasis + Number(bSum.outgoingVat || 0))} kr</td>
                                  </tr>
                                  <tr>
                                    <td className="py-1.5 px-2 font-medium">VR-opplevelser / Bookinger (KTO 3050 · 0 % MVA)</td>
                                    <td className="py-1.5 px-2 text-right font-mono">{bSum.count} stk</td>
                                    <td className="py-1.5 px-2 text-right font-mono">0 %</td>
                                    <td className="py-1.5 px-2 text-right font-mono">{formatNok(bSum.vat0Basis)} kr</td>
                                    <td className="py-1.5 px-2 text-right font-mono">{formatNok(0)} kr</td>
                                    <td className="py-1.5 px-2 text-right font-mono font-semibold">{formatNok(bSum.vat0Basis)} kr</td>
                                  </tr>
                                </>
                              ) : (
                                <tr>
                                  <td className="py-1.5 px-2 font-medium">
                                    VR-opplevelser / Bookinger (KTO 3050 · {!hasTaxableBookings && hasZeroBookings ? "0 %" : "12 %"} MVA)
                                  </td>
                                  <td className="py-1.5 px-2 text-right font-mono">{bSum.count} stk</td>
                                  <td className="py-1.5 px-2 text-right font-mono">{!hasTaxableBookings && hasZeroBookings ? "0 %" : "12 %"}</td>
                                  <td className="py-1.5 px-2 text-right font-mono">{formatNok(hasTaxableBookings ? bTaxableBasis : bSum.vat0Basis)} kr</td>
                                  <td className="py-1.5 px-2 text-right font-mono">{formatNok(bSum.outgoingVat)} kr</td>
                                  <td className="py-1.5 px-2 text-right font-mono font-semibold">{formatNok(bSum.netTurnover)} kr</td>
                                </tr>
                              )}
                              <tr>
                                <td className="py-1.5 px-2 font-medium">Salg av gavekort (KTO 2900/2970 Gavekortgjeld)</td>
                                <td className="py-1.5 px-2 text-right font-mono">{gSum.count} stk</td>
                                <td className="py-1.5 px-2 text-right font-mono">0 %</td>
                                <td className="py-1.5 px-2 text-right font-mono">{formatNok(gSum.vat0Basis)} kr</td>
                                <td className="py-1.5 px-2 text-right font-mono">{formatNok(0)} kr</td>
                                <td className="py-1.5 px-2 text-right font-mono font-semibold">{formatNok(gSum.netTurnover)} kr</td>
                              </tr>
                            </>
                          );
                        })()}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-zinc-900 bg-zinc-50 font-bold">
                          <td className="py-1.5 px-2">Sum kontering {code}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{day.receiptCount} stk</td>
                          <td className="py-1.5 px-2 text-right font-mono">-</td>
                          <td className="py-1.5 px-2 text-right font-mono">
                            {formatNok(Number(day.revenue0Vat || 0) + Number(day.revenue12VatBasis || 0) + Number(day.revenue25VatBasis || 0) + Number(day.revenueOtherVatBasis || 0))} kr
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatNok(day.outgoingVat)} kr</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatNok(day.netTurnover)} kr</td>
                        </tr>
                      </tfoot>
                    </table>
                    <div className="text-[11px] text-zinc-600">
                      Bookinger føres mot KTO 3050 Salgsinntekt tjenester. Solgte gavekort (0 % MVA) føres mot KTO 2900/2970 Gavekortgjeld og inntektsføres ved innløsning i egen månedlig gavekortrapport.
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-900">GEBYRER (VIPPS)</h4>
                      <span className="text-[11px] text-zinc-500">
                        Støttelinje for bokføring &middot; {day.settlementNumber <= 102 ? "Vipps Handlekurv 1,75 %" : "2,99 % + 1 kr per salg"}
                      </span>
                    </div>
                    <div className="border border-zinc-300 rounded-lg p-3 bg-zinc-50 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>Sum Vipps-gebyrer:</strong>{" "}
                          <span className="font-mono font-bold">{formatNok(day.vippsFee || 0)} kr</span>
                        </span>
                        <span>
                          <span className="text-zinc-600">Estimert netto utbetaling fra Vipps:</span>{" "}
                          <strong className="font-mono">{formatNok(day.estimatedVippsPayout ?? day.netTurnover)} kr</strong>
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-600">
                        Bank og kortgebyrer føres mot KTO 7770 Bank- og kortgebyrer. Gebyret påvirker ikke brutto salg eller netto salg.
                      </div>
                    </div>
                  </div>

                  <div className="footer-note text-[10px] text-zinc-500 border-t border-dashed border-zinc-300 pt-3 flex justify-between">
                    <span>Ubrutt nummerserie · Kun godkjente Vipps-bilag i nettbutikk</span>
                    <span>Akkumulert Vipps-omsetning t.o.m. {day.date}: {formatNok(day.accumulatedTurnover)} kr</span>
                  </div>
                </div>
              );
            })() : dailyPrintTarget?.mode === "all" && dailyReport ? (
              <div className="space-y-4 text-zinc-900">
                <div className="header flex justify-between items-start border-b-2 border-zinc-900 pb-4">
                  <div>
                    <h2 className="header-title text-xl font-bold uppercase tracking-wide">
                      Samlet Dagsoppgjørsrapport
                    </h2>
                    <p className="header-sub text-xs text-zinc-600 mt-0.5">
                      Krs VR Arena AS · Org.nr 936 318 878 · Nettbutikk (Vipps)
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs text-zinc-700">
                    <div>Antall dager: <strong>{dailyReport.summary?.totalDays || 0}</strong></div>
                    <div>Tidspunkt utskrift: {new Date().toLocaleString("no-NO")}</div>
                  </div>
                </div>

                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-300 bg-zinc-100 text-zinc-700">
                      <th className="py-2 px-2 text-left">Dagsoppgjørsnr.</th>
                      <th className="py-2 px-2 text-left">Dato</th>
                      <th className="py-2 px-2 text-left">Fra kvitteringsnr.</th>
                      <th className="py-2 px-2 text-left">Til kvitteringsnr.</th>
                      <th className="py-2 px-2 text-right">Antall salg</th>
                      <th className="py-2 px-2 text-right">Omsetning 0 %</th>
                      <th className="py-2 px-2 text-right">MVA-pliktig gr.l.</th>
                      <th className="py-2 px-2 text-right">Utgående MVA</th>
                      <th className="py-2 px-2 text-right">Booking (3050)</th>
                      <th className="py-2 px-2 text-right">Gavekort (2900)</th>
                      <th className="py-2 px-2 text-right">Dagens sum</th>
                      <th className="py-2 px-2 text-right">Gebyr (7770)</th>
                      <th className="py-2 px-2 text-right">Akkumulert sum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {(dailyReport.days || []).map((day: any) => (
                      <tr key={day.date}>
                        <td className="py-1.5 px-2 font-mono font-bold">{day.settlementCode || `DO-${day.settlementNumber}`}</td>
                        <td className="py-1.5 px-2 font-mono">{day.date}</td>
                        <td className="py-1.5 px-2 font-mono">{day.firstReceiptNumber}</td>
                        <td className="py-1.5 px-2 font-mono">{day.lastReceiptNumber}</td>
                        <td className="py-1.5 px-2 text-right">{day.receiptCount}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatNok(day.revenue0Vat)} kr</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatNok(Number(day.revenue12VatBasis || 0) + Number(day.revenue25VatBasis || 0) + Number(day.revenueOtherVatBasis || 0))} kr</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatNok(day.outgoingVat)} kr</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatNok(day.bookingSummary?.netTurnover ?? day.netTurnover)} kr</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatNok(day.giftCardSummary?.netTurnover ?? 0)} kr</td>
                        <td className="py-1.5 px-2 text-right font-mono font-semibold">{formatNok(day.netTurnover)} kr</td>
                        <td className="py-1.5 px-2 text-right font-mono text-zinc-600">{formatNok(day.vippsFee || 0)} kr</td>
                        <td className="py-1.5 px-2 text-right font-mono font-bold">{formatNok(day.accumulatedTurnover)} kr</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-zinc-900 bg-zinc-50 font-bold">
                      <td className="py-2 px-2" colSpan={4}>Sum totalt ({dailyReport.summary?.totalDays || 0} dager)</td>
                      <td className="py-2 px-2 text-right">{dailyReport.summary?.totalReceipts || 0}</td>
                      <td className="py-2 px-2 text-right font-mono">{formatNok(dailyReport.summary?.totalRevenue0Vat)} kr</td>
                      <td className="py-2 px-2 text-right font-mono">
                        {formatNok(Number(dailyReport.summary?.totalRevenue12VatBasis || 0) + Number(dailyReport.summary?.totalRevenue25VatBasis || 0) + Number(dailyReport.summary?.totalRevenueOtherVatBasis || 0))} kr
                      </td>
                      <td className="py-2 px-2 text-right font-mono">{formatNok(dailyReport.summary?.totalOutgoingVat)} kr</td>
                      <td className="py-2 px-2 text-right font-mono">{formatNok(dailyReport.summary?.totalBookingNetTurnover ?? dailyReport.summary?.totalNetTurnover)} kr</td>
                      <td className="py-2 px-2 text-right font-mono">{formatNok(dailyReport.summary?.totalGiftCardNetTurnover ?? 0)} kr</td>
                      <td className="py-2 px-2 text-right font-mono">{formatNok(dailyReport.summary?.totalNetTurnover)} kr</td>
                      <td className="py-2 px-2 text-right font-mono text-zinc-700">{formatNok(dailyReport.summary?.totalVippsFee || 0)} kr</td>
                      <td className="py-2 px-2 text-right font-mono">{formatNok(dailyReport.summary?.totalNetTurnover)} kr</td>
                    </tr>
                  </tfoot>
                </table>

                <div className="border border-zinc-300 rounded-lg p-3 bg-zinc-50 text-xs flex flex-wrap justify-between gap-2">
                  <span>
                    <strong>Støttelinje (påvirker ikke brutto eller netto salg):</strong> Bank og kortgebyrer føres mot KTO 7770 Bank- og kortgebyrer (2,99 % + 1 kr per salg).
                  </span>
                  <span className="font-mono">
                    Sum gebyrer: <strong>{formatNok(dailyReport.summary?.totalVippsFee || 0)} kr</strong> · Est. nettoutbetaling Vipps: <strong>{formatNok(dailyReport.summary?.totalEstimatedVippsPayout ?? dailyReport.summary?.totalNetTurnover ?? 0)} kr</strong>
                  </span>
                </div>

                <div className="footer-note text-[10px] text-zinc-500 border-t border-dashed border-zinc-300 pt-3 flex justify-between">
                  <span>Ubrutte serier for kvitteringer (KV-xxxx) og dagsoppgjør (DO-xxx) · Europe/Oslo</span>
                  <span>Krs VR Arena AS · Org.nr 936 318 878</span>
                </div>
              </div>
            ) : null}
          </div>

          <div className="p-4 bg-zinc-200 border-t border-zinc-300 flex justify-end gap-3 print:hidden">
            <button
              type="button"
              onClick={() => setDailyPrintTarget(null)}
              className="px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-300 rounded-lg transition-colors"
            >
              Lukk
            </button>
            <button
              type="button"
              onClick={() => {
                const printContents = document.querySelector(".daily-settlement-print-container")?.innerHTML;
                if (!printContents) return;
                const title =
                  dailyPrintTarget?.mode === "day"
                    ? `Dagsoppgjor_${dailyPrintTarget.day.settlementCode || dailyPrintTarget.day.date}_${dailyPrintTarget.day.date}`
                    : "Dagsoppgjor_Samlet_Oversikt";
                printHtmlDocument(title, printContents, dailyPrintTarget?.mode === "all");
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-white text-black hover:bg-zinc-200 rounded-lg transition-colors shadow-sm"
            >
              <Printer className="w-4 h-4" /> Skriv ut / Lagre PDF
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}


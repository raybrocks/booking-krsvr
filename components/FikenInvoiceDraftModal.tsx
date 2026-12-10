"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  FileText,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
  ExternalLink,
  Search,
  Building2,
  StickyNote,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getBookingPaymentBreakdown } from "@/lib/booking-utils";

interface FikenCustomerOption {
  contactId: number;
  name: string;
  organizationNumber?: string | null;
  email?: string | null;
  customerNumber?: number | null;
}

type AccountCode = "3050" | "3006" | "3007" | "3000" | "3220";
type VatTypeCode = "LOW" | "HIGH" | "OUTSIDE";

interface InvoiceDraftLineState {
  id: string;
  key?: string;
  description: string;
  quantity: number;
  unitPriceNok: number;
  priceIncludesVat: boolean;
  incomeAccount: AccountCode;
  vatType: VatTypeCode;
  comment: string;
}

interface FikenInvoiceDraftModalProps {
  booking: any | null;
  experienceName: string;
  isOpen: boolean;
  onClose: () => void;
}

const ACCOUNT_OPTIONS: Array<{
  account: AccountCode;
  vatType: VatTypeCode;
  vatPercent: number;
  label: string;
}> = [
  { account: "3050", vatType: "LOW", vatPercent: 12, label: "3050 · VR / Tjenester (12 % MVA)" },
  { account: "3006", vatType: "HIGH", vatPercent: 25, label: "3006 · Salg av øl (25 % MVA)" },
  { account: "3007", vatType: "HIGH", vatPercent: 25, label: "3007 · Salg av rusbrus/cider (25 % MVA)" },
  { account: "3000", vatType: "HIGH", vatPercent: 25, label: "3000 · Varer / Mineralvann / Pizza (25 % MVA)" },
  { account: "3220", vatType: "OUTSIDE", vatPercent: 0, label: "3220 · Unntatt MVA (0 %)" },
];

function getVatPercent(vatType: VatTypeCode): number {
  if (vatType === "HIGH") return 25;
  if (vatType === "LOW") return 12;
  return 0;
}

function getTodayOsloDate(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Oslo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function computeLineAmountsOre(line: InvoiceDraftLineState) {
  const vatRate = getVatPercent(line.vatType) / 100;
  const qty = Number.isFinite(line.quantity) && line.quantity > 0 ? line.quantity : 0;
  const unitPrice = Number.isFinite(line.unitPriceNok) && line.unitPriceNok >= 0 ? line.unitPriceNok : 0;
  const netUnitOre = line.priceIncludesVat
    ? Math.round((unitPrice * 100) / (1 + vatRate))
    : Math.round(unitPrice * 100);
  const netOre = Math.round(netUnitOre * qty);
  const vatOre = Math.round(netOre * vatRate);
  const grossOre = netOre + vatOre;
  return { netOre, vatOre, grossOre };
}

function buildInitialMainLine(booking: any, experienceName: string): InvoiceDraftLineState {
  const breakdown = getBookingPaymentBreakdown(booking);
  const baseTotal = breakdown.remaining > 0 ? breakdown.remaining : Number(booking.totalPrice || 0);
  const players = Math.max(1, Number(booking.players || 1));
  const isCorporate = booking.bookingType === "corporate";

  // Check if baseTotal divides cleanly into whole kroner per player
  const perPerson = baseTotal / players;
  const canSplitByPlayer = players > 1 && Number.isInteger(perPerson) && baseTotal > 0;

  return {
    id: "line-main",
    key: "vr-main",
    description: `${isCorporate ? "Teambuilding / VR-opplevelse" : "VR-opplevelse"} – ${experienceName} (${booking.date})`,
    quantity: canSplitByPlayer ? players : 1,
    unitPriceNok: canSplitByPlayer ? perPerson : baseTotal,
    priceIncludesVat: !isCorporate,
    incomeAccount: "3050",
    vatType: "LOW",
    comment: `${players} deltakere · ${booking.date} kl. ${booking.time}`,
  };
}

export default function FikenInvoiceDraftModal({
  booking,
  experienceName,
  isOpen,
  onClose,
}: FikenInvoiceDraftModalProps) {
  const [customers, setCustomers] = useState<FikenCustomerOption[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [customersError, setCustomersError] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerMode, setCustomerMode] = useState<"existing" | "new">("existing");
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | "">("");

  // New customer fields
  const [newOrgNr, setNewOrgNr] = useState("");
  const [lookingUpBrreg, setLookingUpBrreg] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerEmail, setNewCustomerEmail] = useState("");
  const [newStreet, setNewStreet] = useState("");
  const [newPostCode, setNewPostCode] = useState("");
  const [newCity, setNewCity] = useState("");

  // Invoice metadata & lines
  const [issueDate, setIssueDate] = useState(getTodayOsloDate);
  const [daysUntilDueDate, setDaysUntilDueDate] = useState(14);
  const [yourReference, setYourReference] = useState("");
  const [orderReference, setOrderReference] = useState("");
  const [invoiceText, setInvoiceText] = useState("");
  const [lines, setLines] = useState<InvoiceDraftLineState[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [createdDraft, setCreatedDraft] = useState<{
    draftId: string;
    fikenUrl: string;
    customerName?: string;
  } | null>(null);

  const bookingId = booking?.id;

  useEffect(() => {
    if (!isOpen || !bookingId || !booking) return;

    setCreatedDraft(null);
    setCustomersError(null);
    setCustomerSearch("");
    setNewOrgNr("");
    setNewCustomerName(booking.companyName || `${booking.firstName || ""} ${booking.lastName || ""}`.trim());
    setNewCustomerEmail(booking.email || "");
    setNewStreet("");
    setNewPostCode("");
    setNewCity("");

    setIssueDate(getTodayOsloDate());
    setDaysUntilDueDate(14);
    setYourReference(`${booking.firstName || ""} ${booking.lastName || ""}`.trim());
    setOrderReference("");
    setInvoiceText(
      `Arrangement ${booking.date} kl. ${booking.time} · ${booking.players || 1} deltakere`
    );
    setLines([buildInitialMainLine(booking, experienceName)]);

    let cancelled = false;
    setLoadingCustomers(true);
    fetch("/api/admin/fiken/customers")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Kunne ikke hente Fiken-kunder");
        if (cancelled) return;
        const list: FikenCustomerOption[] = Array.isArray(data.customers) ? data.customers : [];
        setCustomers(list);

        const companyLower = (booking.companyName || "").trim().toLowerCase();
        const emailLower = (booking.email || "").trim().toLowerCase();
        const fullNameLower = `${booking.firstName || ""} ${booking.lastName || ""}`.trim().toLowerCase();

        const matched =
          list.find((c) => companyLower && c.name.toLowerCase() === companyLower) ||
          list.find((c) => emailLower && c.email?.toLowerCase() === emailLower) ||
          list.find((c) => companyLower && c.name.toLowerCase().includes(companyLower)) ||
          list.find((c) => fullNameLower && c.name.toLowerCase() === fullNameLower);

        if (matched) {
          setCustomerMode("existing");
          setSelectedCustomerId(matched.contactId);
        } else {
          setSelectedCustomerId("");
          setCustomerMode(list.length > 0 ? "existing" : "new");
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setCustomersError(err?.message || "Kunne ikke hente kunder fra Fiken");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCustomers(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, bookingId, booking, experienceName]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.organizationNumber || "").includes(q) ||
        (c.email || "").toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const totals = useMemo(() => {
    return lines.reduce(
      (acc, l) => {
        const { netOre, vatOre, grossOre } = computeLineAmountsOre(l);
        return {
          netOre: acc.netOre + netOre,
          vatOre: acc.vatOre + vatOre,
          grossOre: acc.grossOre + grossOre,
        };
      },
      { netOre: 0, vatOre: 0, grossOre: 0 }
    );
  }, [lines]);

  if (!isOpen || !booking) return null;

  const handleBrregLookup = async () => {
    const clean = newOrgNr.replace(/\D/g, "");
    if (clean.length !== 9) {
      toast.error("Skriv inn 9 siffer for organisasjonsnummer");
      return;
    }
    setLookingUpBrreg(true);
    try {
      const res = await fetch(`/api/admin/fiken/customers?orgNr=${clean}`);
      const data = await res.json();
      if (!res.ok || !data.found) {
        throw new Error(data.error || "Fant ikke foretaket i Brønnøysund");
      }
      setNewOrgNr(data.organizationNumber || clean);
      setNewCustomerName(data.name || newCustomerName);
      setNewStreet(data.address?.streetAddress || "");
      setNewPostCode(data.address?.postCode || "");
      setNewCity(data.address?.city || "");
      toast.success(`Hentet ${data.name} fra Brønnøysund`);
    } catch (err: any) {
      toast.error(err?.message || "Kunne ikke hente firmaopplysninger");
    } finally {
      setLookingUpBrreg(false);
    }
  };

  const addOrIncrementQuickLine = (preset: {
    key: string;
    description: string;
    unitPriceNok: number;
    incomeAccount: AccountCode;
    vatType: VatTypeCode;
  }) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.key === preset.key);
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          key: preset.key,
          description: preset.description,
          quantity: 1,
          unitPriceNok: preset.unitPriceNok,
          priceIncludesVat: true,
          incomeAccount: preset.incomeAccount,
          vatType: preset.vatType,
          comment: "",
        },
      ];
    });
  };

  const addCustomLine = () => {
    setLines((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        description: "",
        quantity: 1,
        unitPriceNok: 0,
        priceIncludesVat: true,
        incomeAccount: "3050",
        vatType: "LOW",
        comment: "",
      },
    ]);
  };

  const updateLine = (id: string, patch: Partial<InvoiceDraftLineState>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const removeLine = (id: string) => {
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      toast.error("Legg til minst én fakturalinje");
      return;
    }

    if (customerMode === "existing" && !selectedCustomerId) {
      toast.error("Velg en kunde i Fiken eller opprett en ny kunde");
      return;
    }

    if (customerMode === "new" && !newCustomerName.trim()) {
      toast.error("Fyll ut kundenavn for den nye kunden");
      return;
    }

    setSubmitting(true);
    try {
      const selectedCust = customers.find((c) => c.contactId === selectedCustomerId);
      const payload: Record<string, unknown> = {
        issueDate,
        daysUntilDueDate,
        yourReference: yourReference.trim() || undefined,
        orderReference: orderReference.trim() || undefined,
        invoiceText: invoiceText.trim() || undefined,
        lines: lines.map((l) => ({
          description: l.description.trim(),
          quantity: l.quantity,
          unitPriceNok: l.unitPriceNok,
          priceIncludesVat: l.priceIncludesVat,
          incomeAccount: l.incomeAccount,
          vatType: l.vatType,
          comment: l.comment.trim() || undefined,
        })),
      };

      if (customerMode === "existing") {
        payload.customerId = Number(selectedCustomerId);
        payload.customerName = selectedCust?.name;
      } else {
        payload.newCustomer = {
          name: newCustomerName.trim(),
          email: newCustomerEmail.trim() || undefined,
          organizationNumber: newOrgNr.replace(/\D/g, "") || undefined,
          phoneNumber: booking.phone || undefined,
          address:
            newStreet || newPostCode || newCity
              ? {
                  streetAddress: newStreet.trim() || undefined,
                  postCode: newPostCode.trim() || undefined,
                  city: newCity.trim() || undefined,
                  country: "Norge",
                }
              : undefined,
        };
      }

      const res = await fetch("/api/admin/fiken/invoice-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Kunne ikke opprette fakturautkast i Fiken");
      }

      setCreatedDraft({
        draftId: data.draftId,
        fikenUrl: data.fikenUrl,
        customerName: data.customerName,
      });
      toast.success("Fakturautkast opprettet i Fiken");
    } catch (err: any) {
      toast.error(err?.message || "Feil ved opprettelse av fakturautkast");
    } finally {
      setSubmitting(false);
    }
  };

  const fmtKr = (ore: number) =>
    (ore / 100).toLocaleString("nb-NO", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-[3px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lag fakturautkast i Fiken"
        className="relative z-10 w-full max-w-2xl max-h-[92vh] bg-[#111114] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="apple-chrome px-5 py-4 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <FileText className="w-3.5 h-3.5 text-zinc-300" />
              <span>Fiken Fakturautkast (ikke sendt til kunde)</span>
            </div>
            <h2 className="apple-display text-lg sm:text-xl font-semibold text-white mt-0.5 truncate">
              {booking.companyName
                ? `${booking.companyName} (${booking.firstName} ${booking.lastName})`
                : `${booking.firstName} ${booking.lastName}`}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
              {experienceName} · {booking.date} kl. {booking.time} · {booking.players} deltakere
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Lukk vindu"
            className="apple-press p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-zinc-300 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success view after draft creation */}
        {createdDraft ? (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-5 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-white">
                  Fakturautkast opprettet i Fiken
                </h3>
                <p className="text-sm text-zinc-300">
                  Utkastet for{" "}
                  <strong className="text-white">
                    {createdDraft.customerName || "valgt kunde"}
                  </strong>{" "}
                  på{" "}
                  <strong className="text-white tabular-nums">
                    {fmtKr(totals.grossOre)} kr
                  </strong>{" "}
                  inkl. MVA er lagret i Fiken (utkast-ID {createdDraft.draftId}). Ingenting er sendt til kunden ennå.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="apple-press px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-sm font-medium"
              >
                Lukk
              </button>
              <a
                href={createdDraft.fikenUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="apple-press inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-semibold"
              >
                <span>Åpne utkast i Fiken</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {/* Highlighted internalNotes from booking */}
            {booking.internalNotes && booking.internalNotes.trim() && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-start gap-2.5">
                <StickyNote className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                    Internt notat fra bookingen
                  </div>
                  <p className="text-xs sm:text-sm text-amber-100 whitespace-pre-wrap mt-0.5">
                    {booking.internalNotes}
                  </p>
                </div>
              </div>
            )}

            {/* Section 1: Fiken Customer */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-zinc-400" />
                  Kunde i Fiken
                </label>
                <div className="inline-flex rounded-lg bg-white/[0.05] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setCustomerMode("existing")}
                    className={`apple-press px-2.5 py-1 rounded-md font-medium ${
                      customerMode === "existing"
                        ? "bg-white/[0.14] text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Eksisterende ({customers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerMode("new")}
                    className={`apple-press px-2.5 py-1 rounded-md font-medium ${
                      customerMode === "new"
                        ? "bg-white/[0.14] text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    + Ny kunde
                  </button>
                </div>
              </div>

              {customersError && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3 text-xs text-red-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{customersError}</span>
                </div>
              )}

              {customerMode === "existing" ? (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Søk i Fiken-kunder (navn, org.nr, e-post)..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                  </div>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) =>
                      setSelectedCustomerId(e.target.value ? Number(e.target.value) : "")
                    }
                    disabled={loadingCustomers}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#18181c] border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/30"
                  >
                    <option value="">
                      {loadingCustomers
                        ? "Henter kunder fra Fiken..."
                        : `Velg kunde (${filteredCustomers.length} treff)...`}
                    </option>
                    {filteredCustomers.map((c) => (
                      <option key={c.contactId} value={c.contactId}>
                        {c.name}
                        {c.organizationNumber ? ` · Org.nr ${c.organizationNumber}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="apple-surface rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex flex-wrap sm:flex-nowrap gap-2">
                    <input
                      type="text"
                      value={newOrgNr}
                      onChange={(e) => setNewOrgNr(e.target.value)}
                      placeholder="Org.nr (9 siffer)"
                      className="flex-1 min-w-[140px] px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                    <button
                      type="button"
                      onClick={handleBrregLookup}
                      disabled={lookingUpBrreg}
                      className="apple-press px-3.5 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {lookingUpBrreg && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Hent fra Brønnøysund</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newCustomerName}
                      onChange={(e) => setNewCustomerName(e.target.value)}
                      placeholder="Firmanavn / Kundenavn *"
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                    <input
                      type="email"
                      value={newCustomerEmail}
                      onChange={(e) => setNewCustomerEmail(e.target.value)}
                      placeholder="Faktura e-post"
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={newStreet}
                      onChange={(e) => setNewStreet(e.target.value)}
                      placeholder="Adresse"
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                    <input
                      type="text"
                      value={newPostCode}
                      onChange={(e) => setNewPostCode(e.target.value)}
                      placeholder="Postnr"
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                    <input
                      type="text"
                      value={newCity}
                      onChange={(e) => setNewCity(e.target.value)}
                      placeholder="Poststed"
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Section 2: Quick-add bar & kiosk buttons */}
            <section className="space-y-2">
              <div className="text-xs font-medium text-zinc-300">
                Hurtigvalg for tillegg (legger på riktig konto & MVA)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    addOrIncrementQuickLine({
                      key: "beer-3006",
                      description: "Salg av øl",
                      unitPriceNok: 69,
                      incomeAccount: "3006",
                      vatType: "HIGH",
                    })
                  }
                  className="apple-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-zinc-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Øl (69 kr)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addOrIncrementQuickLine({
                      key: "cider-3007",
                      description: "Salg av rusbrus",
                      unitPriceNok: 79,
                      incomeAccount: "3007",
                      vatType: "HIGH",
                    })
                  }
                  className="apple-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-zinc-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Rusbrus (79 kr)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addOrIncrementQuickLine({
                      key: "soda-3000",
                      description: "Mineralvann / Kiosk",
                      unitPriceNok: 35,
                      incomeAccount: "3000",
                      vatType: "HIGH",
                    })
                  }
                  className="apple-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-zinc-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Mineralvann (35 kr)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addOrIncrementQuickLine({
                      key: "pizza-3000",
                      description: "Pizza / Servering",
                      unitPriceNok: 250,
                      incomeAccount: "3000",
                      vatType: "HIGH",
                    })
                  }
                  className="apple-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-zinc-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Pizza</span>
                </button>
                <button
                  type="button"
                  onClick={addCustomLine}
                  className="apple-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] text-xs font-medium text-zinc-300"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Egen linje</span>
                </button>
              </div>
            </section>

            {/* Section 3: Invoice Lines */}
            <section className="space-y-2.5">
              <div className="text-xs font-medium text-zinc-300">
                Fakturalinjer ({lines.length})
              </div>
              <div className="space-y-2.5">
                {lines.map((line, index) => {
                  const { netOre, vatOre, grossOre } = computeLineAmountsOre(line);
                  return (
                    <div
                      key={line.id}
                      className="apple-surface rounded-2xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="text"
                          value={line.description}
                          onChange={(e) => updateLine(line.id, { description: e.target.value })}
                          placeholder={`Beskrivelse for linje ${index + 1}`}
                          className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                        />
                        <button
                          type="button"
                          onClick={() => removeLine(line.id)}
                          aria-label="Fjern linje"
                          className="apple-press p-2 rounded-xl bg-white/[0.05] hover:bg-red-500/20 text-zinc-400 hover:text-red-300 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Antall</label>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={line.quantity}
                            onChange={(e) =>
                              updateLine(line.id, {
                                quantity: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-base sm:text-sm text-white tabular-nums focus:outline-none focus:border-white/30"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Pris/stk ({line.priceIncludesVat ? "inkl. MVA" : "eks. MVA"})
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={line.unitPriceNok}
                            onChange={(e) =>
                              updateLine(line.id, {
                                unitPriceNok: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-base sm:text-sm text-white tabular-nums focus:outline-none focus:border-white/30"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Pristype</label>
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.id, { priceIncludesVat: !line.priceIncludesVat })
                            }
                            className="apple-press w-full py-1.5 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-200"
                          >
                            {line.priceIncludesVat ? "Inkl. MVA" : "Eks. MVA"}
                          </button>
                        </div>

                        <div className="col-span-2 sm:col-span-5">
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Konto & MVA
                          </label>
                          <select
                            value={`${line.incomeAccount}:${line.vatType}`}
                            onChange={(e) => {
                              const [acc, vat] = e.target.value.split(":") as [
                                AccountCode,
                                VatTypeCode,
                              ];
                              updateLine(line.id, { incomeAccount: acc, vatType: vat });
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#18181c] border border-white/10 text-base sm:text-xs text-white focus:outline-none focus:border-white/30"
                          >
                            {ACCOUNT_OPTIONS.map((opt) => (
                              <option
                                key={`${opt.account}:${opt.vatType}`}
                                value={`${opt.account}:${opt.vatType}`}
                              >
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-xs">
                        <input
                          type="text"
                          value={line.comment}
                          onChange={(e) => updateLine(line.id, { comment: e.target.value })}
                          placeholder="Valgfri linjekommentar synlig på faktura..."
                          className="flex-1 min-w-[180px] px-2.5 py-1 rounded-lg bg-black/35 border border-white/[0.06] text-base sm:text-xs text-zinc-300 placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
                        />
                        <div className="text-right tabular-nums text-zinc-300 shrink-0">
                          Netto {fmtKr(netOre)} + MVA {fmtKr(vatOre)} ={" "}
                          <strong className="text-white">{fmtKr(grossOre)} kr</strong>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Section 4: Invoice metadata */}
            <section className="apple-surface rounded-2xl p-3.5 space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-0.5">Fakturadato</label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-base sm:text-xs text-white focus:outline-none focus:border-white/30"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-0.5">Forfall (dager)</label>
                  <input
                    type="number"
                    min="0"
                    max="180"
                    value={daysUntilDueDate}
                    onChange={(e) => setDaysUntilDueDate(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-base sm:text-xs text-white tabular-nums focus:outline-none focus:border-white/30"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-0.5">Deres referanse</label>
                  <input
                    type="text"
                    value={yourReference}
                    onChange={(e) => setYourReference(e.target.value)}
                    placeholder="Kontaktperson"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-base sm:text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-0.5">
                    EHF-ordrereferanse
                  </label>
                  <input
                    type="text"
                    value={orderReference}
                    onChange={(e) => setOrderReference(e.target.value)}
                    placeholder="Valgfri"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-base sm:text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">
                  Fakturatekst (vises øverst på faktura til kunden)
                </label>
                <input
                  type="text"
                  value={invoiceText}
                  onChange={(e) => setInvoiceText(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-black/50 border border-white/10 text-base sm:text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
            </section>

            {/* Footer totals & submit */}
            <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-zinc-400 tabular-nums">
                <div>
                  Netto: <span className="text-zinc-200">{fmtKr(totals.netOre)} kr</span> · MVA:{" "}
                  <span className="text-zinc-200">{fmtKr(totals.vatOre)} kr</span>
                </div>
                <div className="text-sm font-semibold text-white mt-0.5">
                  Totalt inkl. MVA: {fmtKr(totals.grossOre)} kr
                </div>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="apple-press px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-300"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  disabled={submitting || lines.length === 0}
                  className="apple-press px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  <span>Opprett fakturautkast i Fiken</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

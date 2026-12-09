"use client";

import React, { useState, useEffect } from "react";
import { 
  Loader2, 
  Search, 
  Calendar, 
  Clock, 
  Mail, 
  Phone, 
  Building2, 
  Users, 
  Utensils, 
  Plus, 
  Trash2, 
  ChevronDown, 
  ChevronUp, 
  CheckCircle2, 
  MessageSquare, 
  Sparkles,
  RefreshCw,
  Tag,
  ExternalLink,
  RotateCcw,
  Archive
} from "lucide-react";
import { toast } from "sonner";

export interface ContactInquiryItem {
  id: string;
  formType: "arrangement" | "annet" | string;
  name: string;
  email: string;
  phone?: string | null;
  message: string;
  groupType?: string | null;
  companyName?: string | null;
  eventType?: string | null;
  packageType?: string | null;
  peopleCount?: string | null;
  date?: string | null;
  altDate?: string | null;
  time?: string | null;
  food?: string | null;
  status: "new" | "contacted" | "booked" | "rejected" | string;
  internalNotes?: string | null;
  bookingId?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface InquiriesManagerProps {
  onCreateBooking?: (inquiry: ContactInquiryItem) => void;
  onInquiriesUpdated?: () => void;
}

export default function InquiriesManager({ onCreateBooking, onInquiriesUpdated }: InquiriesManagerProps) {
  const [inquiries, setInquiries] = useState<ContactInquiryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [archiveOpen, setArchiveOpen] = useState(false);

  // Note editing modal or inline
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");

  // Date editing
  const [editingDateId, setEditingDateId] = useState<string | null>(null);
  const [dateDraft, setDateDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [timeDraft, setTimeDraft] = useState("");

  const fetchInquiries = React.useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch("/api/admin/inquiries?t=" + Date.now());
      if (res.ok) {
        const data = await res.json();
        setInquiries(data);
        if (onInquiriesUpdated) onInquiriesUpdated();
      } else {
        toast.error("Kunne ikke laste henvendelser");
      }
    } catch (err) {
      console.error("Error fetching inquiries:", err);
      toast.error("Nettverksfeil ved henting av henvendelser");
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  }, [onInquiriesUpdated]);

  useEffect(() => {
    fetchInquiries();
  }, [fetchInquiries]);

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/admin/inquiries/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        setInquiries(prev => prev.map(item => item.id === id ? { ...item, status: newStatus } : item));
        toast.success(`Status endret til ${getStatusLabel(newStatus)}`);
        if (onInquiriesUpdated) onInquiriesUpdated();
      } else {
        toast.error("Kunne ikke oppdatere status");
      }
    } catch (err) {
      toast.error("Feil ved oppdatering av status");
    }
  };

  const handleSaveNote = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/inquiries/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ internalNotes: noteDraft }),
      });
      if (res.ok) {
        setInquiries(prev => prev.map(item => item.id === id ? { ...item, internalNotes: noteDraft } : item));
        setEditingNoteId(null);
        toast.success("Notat lagret");
      } else {
        toast.error("Kunne ikke lagre notat");
      }
    } catch (err) {
      toast.error("Feil ved lagring av notat");
    }
  };

  const handleSaveDate = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/inquiries/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: dateDraft || null, time: timeDraft || null }),
      });
      if (res.ok) {
        setInquiries(prev => prev.map(item => item.id === id ? { ...item, date: dateDraft || null, time: timeDraft || null } : item));
        setEditingDateId(null);
        toast.success("Ønsket dato oppdatert");
        if (onInquiriesUpdated) onInquiriesUpdated();
      } else {
        toast.error("Kunne ikke oppdatere dato");
      }
    } catch (err) {
      toast.error("Feil ved lagring av dato");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/inquiries/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfirmDeleteId(null);
        setInquiries(prev => prev.filter(item => item.id !== id));
        toast.success("Henvendelse slettet");
        if (onInquiriesUpdated) onInquiriesUpdated();
      } else {
        toast.error("Kunne ikke slette henvendelse");
      }
    } catch (err) {
      toast.error("Feil ved sletting");
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "new": return "Ny";
      case "contacted": return "Kontaktet";
      case "booked": return "Booket";
      case "rejected": return "Avslått";
      default: return status;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "new":
        return <span className="bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs px-2.5 py-0.5 rounded-md font-medium inline-flex items-center gap-1.5">Ny</span>;
      case "contacted":
        return <span className="bg-white/[0.08] text-zinc-200 text-xs px-2.5 py-0.5 rounded-md font-medium inline-flex items-center">Kontaktet</span>;
      case "booked":
        return <span className="bg-white/[0.1] text-white text-xs px-2.5 py-0.5 rounded-md font-medium inline-flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Booket</span>;
      case "rejected":
        return <span className="bg-white/[0.04] text-zinc-400 text-xs px-2.5 py-0.5 rounded-md font-medium inline-flex items-center">Avslått</span>;
      default:
        return <span className="bg-white/[0.06] text-zinc-300 text-xs px-2.5 py-0.5 rounded-md font-medium">{status}</span>;
    }
  };

  const formatDateShort = (dateStr: string | null | undefined) => {
    if (!dateStr) return "";
    if (dateStr.includes("-")) {
      const parts = dateStr.split("-");
      if (parts.length === 3) {
        const year = parts[0].slice(-2);
        const month = parts[1];
        const day = parts[2];
        return `${day}.${month}.${year}`;
      }
    }
    return dateStr;
  };

  const isDatePassed = (dateStr: string | null | undefined) => {
    if (!dateStr) return false;
    const today = new Date().toISOString().split("T")[0];
    return dateStr < today;
  };

  const isClosedInquiry = (item: ContactInquiryItem) => {
    return item.status === "booked" || !!item.bookingId || item.status === "rejected";
  };

  // Filter items
  const filteredInquiries = inquiries.filter(item => {
    // Search
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q || (
      item.name?.toLowerCase().includes(q) ||
      item.email?.toLowerCase().includes(q) ||
      item.phone?.toLowerCase().includes(q) ||
      item.companyName?.toLowerCase().includes(q) ||
      item.message?.toLowerCase().includes(q) ||
      item.eventType?.toLowerCase().includes(q)
    );

    // Status
    const matchesStatus = statusFilter === "all" || item.status === statusFilter;

    // Type
    const matchesType = typeFilter === "all" || item.formType === typeFilter;

    return matchesSearch && matchesStatus && matchesType;
  });

  // Split into active and archive
  const activeInquiries = filteredInquiries.filter(item => {
    // If explicitly filtering (by status, type, or search), show all matches directly in main list
    if (statusFilter !== "all" || typeFilter !== "all" || searchQuery) {
      return true;
    }
    return !isClosedInquiry(item);
  });

  const archiveInquiries = filteredInquiries.filter(item => {
    if (statusFilter !== "all" || typeFilter !== "all" || searchQuery) {
      return false; // already shown above
    }
    return isClosedInquiry(item);
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-300" />
      </div>
    );
  }

  const renderInquiryCard = (item: ContactInquiryItem) => {
    const isArrangement = item.formType === "arrangement";

    return (
      <div 
        key={item.id} 
        className="apple-surface-card rounded-2xl p-4 sm:p-6 space-y-4 w-full max-w-full overflow-hidden"
      >
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-white/[0.06] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="text-base sm:text-lg font-semibold text-white">
                {item.companyName ? `${item.companyName} (${item.name})` : item.name}
              </h3>
              {item.groupType === "bedrift" || item.companyName ? (
                <span className="bg-white/[0.08] text-zinc-200 border border-white/[0.14] text-[11px] font-bold px-2 py-0.5 rounded uppercase">
                  Bedrift
                </span>
              ) : null}
              <span className="bg-zinc-800 text-zinc-400 text-[11px] px-2 py-0.5 rounded">
                {isArrangement ? "Arrangement" : "Generell"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-400">
              <a href={`mailto:${item.email}`} className="flex items-center gap-1.5 hover:text-white transition-colors break-all">
                <Mail className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                {item.email}
              </a>
              {item.phone && (
                <a href={`tel:${item.phone}`} className="flex items-center gap-1.5 hover:text-white transition-colors tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  {item.phone}
                </a>
              )}
              <span className="text-zinc-500 tabular-nums">
                Mottatt: {new Intl.DateTimeFormat("no-NO", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {getStatusBadge(item.status)}
            <select
              value={item.status}
              onChange={(e) => handleUpdateStatus(item.id, e.target.value)}
              className="bg-black/50 border border-white/[0.08] rounded-xl px-2.5 py-1.5 text-base sm:text-xs text-zinc-200 focus:outline-none focus:border-white/35 cursor-pointer"
            >
              <option value="new">Ny</option>
              <option value="contacted">Kontaktet</option>
              <option value="booked">Booket</option>
              <option value="rejected">Avslått</option>
            </select>
          </div>
        </div>

        {/* Arrangement details grid (if arrangement) */}
        {isArrangement && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-zinc-950/60 p-3.5 rounded-xl border border-zinc-800/60 text-xs min-w-0">
            <div className="min-w-0">
              <span className="text-zinc-500 block mb-0.5">Type arrangement:</span>
              <span className="font-medium text-zinc-200">{item.eventType || "Ikke oppgitt"}</span>
            </div>
            <div className="min-w-0">
              <span className="text-zinc-500 block mb-0.5">Antall personer:</span>
              <span className="font-medium text-zinc-200 flex items-center gap-1">
                <Users className="w-3 h-3 text-zinc-500" />
                {item.peopleCount ? `${item.peopleCount} pers` : "Ikke oppgitt"}
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-zinc-500">Ønsket dato:</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingDateId(item.id);
                    setDateDraft(item.date || "");
                    setTimeDraft(item.time || "");
                  }}
                  className="text-[10px] text-zinc-500 hover:text-white underline decoration-dotted transition-colors"
                >
                  Endre
                </button>
              </div>

              {editingDateId === item.id ? (
                <div className="mt-1 space-y-1.5 bg-zinc-900 p-2 rounded-lg border border-zinc-700 min-w-0">
                  <input
                    type="date"
                    value={dateDraft}
                    onChange={(e) => setDateDraft(e.target.value)}
                    className="w-full min-w-0 max-w-full bg-zinc-950 border border-zinc-700 rounded px-1.5 py-1 text-base sm:text-xs text-zinc-200"
                  />
                  <input
                    type="text"
                    placeholder="Tid (f.eks. 16:00)"
                    value={timeDraft}
                    onChange={(e) => setTimeDraft(e.target.value)}
                    className="w-full min-w-0 max-w-full bg-zinc-950 border border-zinc-700 rounded px-1.5 py-1 text-base sm:text-xs text-zinc-200 placeholder:text-zinc-600"
                  />
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleSaveDate(item.id)}
                      className="px-2 py-0.5 bg-white text-black text-[11px] font-medium rounded hover:bg-zinc-200 transition-colors"
                    >
                      Lagre
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingDateId(null)}
                      className="px-2 py-0.5 bg-zinc-800 text-zinc-400 text-[11px] rounded hover:text-white transition-colors"
                    >
                      Avbryt
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <span className="font-medium text-zinc-200 font-mono flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-zinc-500" />
                    {formatDateShort(item.date) || "Ikke oppgitt"}
                    {item.time && ` kl. ${item.time}`}
                  </span>
                  {item.altDate && (
                    <span className="text-[10px] text-zinc-400 block font-mono mt-0.5">
                      Alt: {formatDateShort(item.altDate)}
                    </span>
                  )}
                  {isDatePassed(item.date) && item.status !== "booked" && item.status !== "rejected" && (
                    <span className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded font-medium mt-1 inline-block">
                      Tidligere foreslått dato
                    </span>
                  )}
                </>
              )}
            </div>
            <div>
              <span className="text-zinc-500 block mb-0.5">Ønsket opplegg/Pakke:</span>
              <span className="font-medium text-zinc-200">{item.packageType || "Standard"}</span>
              {item.food && (
                <span className="text-[10px] text-amber-300 flex items-center gap-1 mt-0.5">
                  <Utensils className="w-2.5 h-2.5" /> {item.food}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Customer Message */}
        <div className="bg-zinc-950/40 border border-zinc-800/40 rounded-xl p-3.5">
          <div className="text-xs text-zinc-500 mb-1 flex items-center gap-1">
            <MessageSquare className="w-3 h-3" /> Melding fra kunden:
          </div>
          <p className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed">
            {item.message}
          </p>
        </div>

        {/* Internal notes */}
        <div className="pt-1">
          {editingNoteId === item.id ? (
            <div className="flex flex-col gap-2">
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Skriv internt notat..."
                rows={2}
                className="w-full bg-black/50 border border-white/[0.08] rounded-xl p-2.5 text-base sm:text-xs text-zinc-200 focus:outline-none focus:border-white/35"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleSaveNote(item.id)}
                  className="px-3 py-1 bg-white text-black text-xs font-medium rounded hover:bg-zinc-200 transition-colors"
                >
                  Lagre notat
                </button>
                <button
                  onClick={() => setEditingNoteId(null)}
                  className="px-3 py-1 bg-zinc-800 text-zinc-400 text-xs font-medium rounded hover:text-white transition-colors"
                >
                  Avbryt
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs">
              <div 
                className="text-zinc-400 cursor-pointer hover:text-zinc-200 flex items-center gap-1.5"
                onClick={() => {
                  setEditingNoteId(item.id);
                  setNoteDraft(item.internalNotes || "");
                }}
              >
                <Tag className="w-3 h-3 text-zinc-500" />
                {item.internalNotes ? (
                  <span className="italic text-zinc-300">Notat: {item.internalNotes}</span>
                ) : (
                  <span className="text-zinc-400 underline decoration-dotted">+ Legg til internt notat</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800/60">
          <div className="flex flex-wrap items-center gap-2">
            {onCreateBooking && item.status !== "booked" && (
              <button
                type="button"
                onClick={() => onCreateBooking(item)}
                className="px-4 py-2 bg-white hover:bg-zinc-200 text-black text-xs font-semibold rounded-xl flex items-center gap-2 transition-colors"
                title="Åpne manuell booking forhåndsutfylt med denne kundens data"
              >
                <Plus className="w-3.5 h-3.5" />
                Opprett booking
              </button>
            )}

            {item.status === "booked" && (
              <span className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Booking er opprettet {item.bookingId ? `(#${item.bookingId.substring(0, 8)})` : ""}
              </span>
            )}

            {/* UN-ARCHIVE / GJENÅPNE KNAPP FOR LUKKEDE / AVVISTE / ARKIVERTE */}
            {(item.status === "rejected" || item.status === "booked") && (
              <button
                type="button"
                onClick={() => handleUpdateStatus(item.id, "contacted")}
                className="px-3.5 py-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors"
                title="Gjenåpne henvendelsen og flytt den tilbake til aktive henvendelser"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Gjenåpne henvendelse
              </button>
            )}

            {/* LUKK / ARKIVER KNAPP FOR AKTIVE HENVENDELSER */}
            {item.status !== "rejected" && item.status !== "booked" && (
              <button
                type="button"
                onClick={() => handleUpdateStatus(item.id, "rejected")}
                className="px-3 py-2 bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-700/60 text-xs font-medium rounded-xl flex items-center gap-1.5 transition-colors"
                title="Lukk eller arkiver henvendelsen (sett som avslått/avsluttet)"
              >
                <Archive className="w-3.5 h-3.5" />
                Lukk / Arkiver
              </button>
            )}
          </div>

          {confirmDeleteId === item.id ? (
            <div className="inline-flex items-center gap-1.5 ml-auto">
              <button type="button" onClick={() => setConfirmDeleteId(null)} className="apple-press px-2.5 py-1 text-xs rounded-lg bg-white/[0.08] text-zinc-300">Avbryt</button>
              <button type="button" onClick={() => handleDelete(item.id)} className="apple-press px-3 py-1 text-xs rounded-lg bg-red-500/80 text-white font-medium">Slett</button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDeleteId(item.id)}
              className="apple-press p-2 text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors ml-auto"
              title="Slett henvendelse"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top filter toolbar */}
      <div className="apple-surface flex flex-col md:flex-row gap-3 p-3 sm:p-4 rounded-2xl w-full max-w-full min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Søk i henvendelser (navn, e-post, bedrift, type)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full box-border bg-black/50 border border-white/[0.08] rounded-xl pl-9 pr-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-black/50 border border-white/[0.08] rounded-xl px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
          >
            <option value="all">Alle statuser</option>
            <option value="new">Kun Nye</option>
            <option value="contacted">Kontaktet</option>
            <option value="booked">Booket</option>
            <option value="rejected">Avslått</option>
          </select>

          <div className="flex items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="flex-1 min-w-0 bg-black/50 border border-white/[0.08] rounded-xl px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
            >
              <option value="all">Alle typer</option>
              <option value="arrangement">Arrangement / Gruppe</option>
              <option value="annet">Generell henvendelse</option>
            </select>

            <button
              onClick={() => fetchInquiries(true)}
              disabled={refreshing}
              className="apple-press p-2.5 bg-white/[0.07] hover:bg-white/[0.12] text-zinc-300 rounded-xl transition-colors shrink-0"
              title="Oppdater henvendelser"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin text-zinc-300" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Main active inquiries list */}
      <div className="space-y-4">
        {activeInquiries.length === 0 ? (
          <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-10 text-center text-zinc-400">
            {searchQuery || statusFilter !== "all" || typeFilter !== "all"
              ? "Ingen henvendelser matchet søket/filteret."
              : "Ingen aktive henvendelser å behandle akkurat nå."}
          </div>
        ) : (
          activeInquiries.map(renderInquiryCard)
        )}
      </div>

      {/* Archive Accordion (for booked / rejected / passed inquiries) */}
      {statusFilter === "all" && typeFilter === "all" && !searchQuery && archiveInquiries.length > 0 && (
        <div className="border border-zinc-800 rounded-2xl overflow-hidden bg-zinc-900/30 mt-8">
          <button
            onClick={() => setArchiveOpen(prev => !prev)}
            className="w-full flex items-center justify-between p-4 sm:p-5 bg-zinc-900/60 hover:bg-zinc-800/40 transition-colors text-left"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400/80" />
              <h3 className="text-sm font-semibold text-zinc-300">
                Avsluttede henvendelser (Booket, fullført eller passert)
              </h3>
              <span className="text-xs bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded-full font-medium">
                {archiveInquiries.length}
              </span>
            </div>
            {archiveOpen ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
          </button>

          {archiveOpen && (
            <div className="p-4 sm:p-5 space-y-4 border-t border-zinc-800/60 bg-zinc-950/40">
              {archiveInquiries.map(renderInquiryCard)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

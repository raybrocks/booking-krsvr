"use client";

import React, { useState, useEffect } from "react";
import {
  Loader2,
  Mail,
  User,
  Shield,
  Check,
  Trash2,
  UserPlus,
  Info,
  Send,
  UserCheck,
  UserX,
  Clock,
  AlertCircle,
  Pencil,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { formatRateNok } from "@/lib/payroll";

type EmployeeRow = {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  hourlyRate?: number | null;
  eveningSupplement?: number | null;
  lastLogin?: string | null;
  authStatus?: "active" | "pending_invite" | "missing_auth";
};

function AuthStatusBadge({ emp }: { emp: EmployeeRow }) {
  if (!emp.isActive) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-500/10 border border-zinc-500/20 text-zinc-400 text-[11px] font-medium whitespace-nowrap">
        <UserX className="w-3 h-3" /> Inaktiv
      </span>
    );
  }
  if (emp.authStatus === "pending_invite") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[11px] font-medium whitespace-nowrap">
        <Clock className="w-3 h-3" /> Venter på aksept
      </span>
    );
  }
  if (emp.authStatus === "missing_auth") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-[11px] font-medium whitespace-nowrap">
        <AlertCircle className="w-3 h-3" /> Mangler konto
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-medium whitespace-nowrap">
      <Check className="w-3 h-3" /> Aktiv
    </span>
  );
}

function PayRateDisplay({ emp }: { emp: EmployeeRow }) {
  const hasHourly = emp.hourlyRate !== null && emp.hourlyRate !== undefined;
  const hasSupp = emp.eveningSupplement !== null && emp.eveningSupplement !== undefined;

  if (!hasHourly && !hasSupp) {
    return <span className="text-zinc-500 text-xs">Ikke satt</span>;
  }

  return (
    <div className="tabular-nums leading-snug">
      <div className="text-zinc-100 font-medium text-sm">
        {hasHourly ? formatRateNok(emp.hourlyRate!) : "Ingen timelønn"}
      </div>
      {hasSupp && (
        <div className="text-[11px] text-zinc-400 mt-0.5">
          +{formatRateNok(emp.eveningSupplement!)} kveld/søn
        </div>
      )}
    </div>
  );
}

export default function EmployeesManager() {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [currentUserEmail, setCurrentUserEmail] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "gamemaster">("admin");
  const [hourlyRate, setHourlyRate] = useState("");
  const [eveningSupplement, setEveningSupplement] = useState("");

  // Inline pay-rate edit state
  const [editingPayId, setEditingPayId] = useState<string | null>(null);
  const [editHourlyRate, setEditHourlyRate] = useState("");
  const [editEveningSupp, setEditEveningSupp] = useState("");

  useEffect(() => {
    fetchInitial();
  }, []);

  async function fetchInitial() {
    setLoading(true);
    try {
      const [empRes, meRes] = await Promise.all([
        fetch("/api/admin/employees"),
        fetch("/api/admin/me"),
      ]);
      if (empRes.ok) {
        setEmployees(await empRes.json());
      } else if (empRes.status === 403) {
        toast.error("Kun administrator har tilgang til å styre ansatte.");
      }
      if (meRes.ok) {
        const meData = await meRes.json();
        setCurrentUserEmail((meData?.user?.email || "").toLowerCase());
      }
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  }

  async function fetchEmployees() {
    try {
      const res = await fetch("/api/admin/employees");
      if (res.ok) {
        setEmployees(await res.json());
      }
    } catch (e) {
      console.error(e);
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          role,
          hourlyRate: hourlyRate.trim() === "" ? null : hourlyRate,
          eveningSupplement: eveningSupplement.trim() === "" ? null : eveningSupplement,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setName("");
        setEmail("");
        setRole("admin");
        setHourlyRate("");
        setEveningSupplement("");
        if (data.inviteStatus === "email_failed") {
          toast.warning(data.warning || "Ansatt lagt til, men e-post feilet.");
        } else if (data.inviteStatus === "recovery_sent") {
          toast.success("Ansatt lagt til og passordlenke sendt på e-post.");
        } else {
          toast.success("Ansatt lagt til og invitasjon sendt på e-post.");
        }
        await fetchEmployees();
      } else {
        toast.error(data.error || "Kunne ikke opprette ansatt");
      }
    } catch (e) {
      console.error(e);
      toast.error("En feil oppstod");
    }
    setSubmitting(false);
  };

  const startEditPay = (emp: EmployeeRow) => {
    setEditingPayId(emp.id);
    setEditHourlyRate(
      emp.hourlyRate !== null && emp.hourlyRate !== undefined ? String(emp.hourlyRate) : ""
    );
    setEditEveningSupp(
      emp.eveningSupplement !== null && emp.eveningSupplement !== undefined
        ? String(emp.eveningSupplement)
        : ""
    );
    setConfirmDeleteId(null);
  };

  const cancelEditPay = () => {
    setEditingPayId(null);
    setEditHourlyRate("");
    setEditEveningSupp("");
  };

  const handleSavePay = async (emp: EmployeeRow) => {
    setBusyId(emp.id);
    try {
      const res = await fetch(`/api/admin/employees/${emp.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hourlyRate: editHourlyRate.trim() === "" ? null : editHourlyRate,
          eveningSupplement: editEveningSupp.trim() === "" ? null : editEveningSupp,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`Lønnssatser oppdatert for ${emp.name}.`);
        setEditingPayId(null);
        await fetchEmployees();
      } else {
        toast.error(data.error || "Kunne ikke lagre lønnssatser.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved lagring av lønnssatser.");
    } finally {
      setBusyId(null);
    }
  };

  const handleResendInvite = async (emp: EmployeeRow) => {
    setBusyId(emp.id);
    try {
      const res = await fetch(`/api/admin/employees/${emp.id}/resend-invite`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(
          data.linkType === "recovery"
            ? `Ny passordlenke sendt til ${emp.email}.`
            : `Ny invitasjon sendt til ${emp.email}.`
        );
        await fetchEmployees();
      } else {
        toast.error(data.error || "Kunne ikke sende ny invitasjon.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved utsending av invitasjon.");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (emp: EmployeeRow) => {
    setBusyId(emp.id);
    try {
      const res = await fetch(`/api/admin/employees/${emp.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !emp.isActive }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(
          emp.isActive ? `${emp.name} er deaktivert.` : `${emp.name} er aktivert.`
        );
        await fetchEmployees();
      } else {
        toast.error(data.error || "Kunne ikke oppdatere status.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved oppdatering.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string, empEmail: string) => {
    if (empEmail.toLowerCase() === "post@krsvr.no") {
      toast.error("Du kan ikke slette hovedkontoen.");
      return;
    }
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/employees/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setConfirmDeleteId(null);
        toast.success("Ansatt slettet");
        await fetchEmployees();
      } else {
        toast.error(data.error || "Kunne ikke slette ansatt");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved sletting");
    } finally {
      setBusyId(null);
    }
  };

  const isProtected = (emp: EmployeeRow) =>
    emp.email.toLowerCase() === "post@krsvr.no" ||
    (currentUserEmail !== "" && emp.email.toLowerCase() === currentUserEmail);

  const formatLastLogin = (iso?: string | null) =>
    iso
      ? new Date(iso).toLocaleString("no-NO", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Aldri";

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-300" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white/[0.04] border border-white/[0.08] text-zinc-300 p-4 rounded-2xl flex items-start gap-3 text-sm">
        <Info className="w-5 h-5 flex-shrink-0 mt-0.5 text-zinc-400" />
        <div className="space-y-1 max-w-[70ch]">
          <p className="font-semibold text-white">Invitasjon og lønnssatser</p>
          <p className="text-zinc-400 leading-relaxed">
            Nye ansatte mottar en tidsbegrenset engangslenke på e-post for å velge eget passord. Timelønn og kvelds-/søndagstillegg brukes til automatisk lønnsberegning i Timeføring og er kun synlig for den ansatte selv og administratorer.
          </p>
        </div>
      </div>

      <div className="apple-surface rounded-2xl p-4 sm:p-6 max-w-full overflow-hidden">
        <h2 className="text-lg font-medium text-white mb-4">Legg til ansatt</h2>
        <form onSubmit={handleCreate} className="space-y-4 w-full max-w-full">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="w-full min-w-0 space-y-1.5">
              <label className="text-xs sm:text-sm text-zinc-400">Navn</label>
              <div className="relative w-full min-w-0">
                <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full box-border block bg-black/50 border border-white/[0.1] rounded-xl pl-10 pr-3 h-11 text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                  placeholder="F.eks. Kari Nordmann"
                />
              </div>
            </div>

            <div className="w-full min-w-0 space-y-1.5">
              <label className="text-xs sm:text-sm text-zinc-400">E-post</label>
              <div className="relative w-full min-w-0">
                <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full box-border block bg-black/50 border border-white/[0.1] rounded-xl pl-10 pr-3 h-11 text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                  placeholder="kari@krsvr.no"
                />
              </div>
            </div>

            <div className="w-full min-w-0 space-y-1.5">
              <label className="text-xs sm:text-sm text-zinc-400">Rolle</label>
              <select
                value={role}
                onChange={(e) =>
                  setRole(e.target.value === "gamemaster" ? "gamemaster" : "admin")
                }
                className="w-full box-border block bg-black/50 border border-white/[0.1] rounded-xl pl-3 pr-8 h-11 text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
              >
                <option value="admin">Administrator</option>
                <option value="gamemaster">Gamemaster</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-[1fr_1fr_auto] gap-4 md:items-end">
            <div className="w-full min-w-0 space-y-1.5">
              <label className="text-xs sm:text-sm text-zinc-400">
                Timelønn (kr/t) <span className="text-zinc-500">(valgfri)</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                className="w-full box-border block bg-black/50 border border-white/[0.1] rounded-xl px-3.5 h-11 text-base sm:text-sm text-white tabular-nums focus:outline-none focus:border-white/35 transition-colors"
                placeholder="F.eks. 230"
              />
            </div>

            <div className="w-full min-w-0 space-y-1.5">
              <label className="text-xs sm:text-sm text-zinc-400">
                Kvelds-/søndagstillegg (kr/t) <span className="text-zinc-500">(valgfri)</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={eveningSupplement}
                onChange={(e) => setEveningSupplement(e.target.value)}
                className="w-full box-border block bg-black/50 border border-white/[0.1] rounded-xl px-3.5 h-11 text-base sm:text-sm text-white tabular-nums focus:outline-none focus:border-white/35 transition-colors"
                placeholder="F.eks. 15"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="apple-press w-full md:w-auto sm:col-span-2 md:col-span-1 h-11 px-6 bg-white text-black text-sm font-semibold rounded-xl hover:bg-zinc-200 transition-colors disabled:opacity-50 flex-shrink-0 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin mx-auto" />
              ) : (
                <span className="flex items-center justify-center gap-2 whitespace-nowrap">
                  <UserPlus className="w-4 h-4" /> Inviter ansatt
                </span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Mobile Employee Cards (md:hidden) */}
      <div className="md:hidden space-y-3">
        {employees.length === 0 ? (
          <div className="apple-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
            Ingen ansatte funnet.
          </div>
        ) : (
          employees.map((emp) => {
            const locked = isProtected(emp);
            const busy = busyId === emp.id;
            const isEditingPay = editingPayId === emp.id;
            return (
              <div
                key={emp.id}
                className="apple-surface-card rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-white truncate">
                        {emp.name}
                      </span>
                      <AuthStatusBadge emp={emp} />
                    </div>
                    <div className="text-xs text-zinc-400 truncate">{emp.email}</div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-500 tabular-nums">
                      <span>
                        {emp.role === "gamemaster" ? "Gamemaster" : "Administrator"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Sist innlogget: {formatLastLogin(emp.lastLogin)}</span>
                    </div>
                  </div>
                </div>

                {/* Pay rate block on mobile */}
                <div className="rounded-xl bg-black/35 border border-white/[0.07] p-3">
                  {isEditingPay ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400 block">
                            Timelønn (kr/t)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editHourlyRate}
                            onChange={(e) => setEditHourlyRate(e.target.value)}
                            placeholder="230"
                            className="w-full h-10 px-3 bg-black/60 border border-white/[0.14] rounded-lg text-base text-white tabular-nums focus:outline-none focus:border-white/40"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400 block">
                            Kveld/søn (kr/t)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editEveningSupp}
                            onChange={(e) => setEditEveningSupp(e.target.value)}
                            placeholder="15"
                            className="w-full h-10 px-3 bg-black/60 border border-white/[0.14] rounded-lg text-base text-white tabular-nums focus:outline-none focus:border-white/40"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={cancelEditPay}
                          className="apple-press px-3 py-1.5 text-xs rounded-lg bg-white/[0.07] text-zinc-300 cursor-pointer"
                        >
                          Avbryt
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSavePay(emp)}
                          className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white text-black disabled:opacity-50 cursor-pointer"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Lagre sats
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] uppercase tracking-[0.05em] text-zinc-500 mb-0.5">
                          Lønnssatser
                        </div>
                        <PayRateDisplay emp={emp} />
                      </div>
                      <button
                        type="button"
                        onClick={() => startEditPay(emp)}
                        className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Endre
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                  {emp.isActive && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResendInvite(emp)}
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 disabled:opacity-40 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> Ny invitasjon
                    </button>
                  )}

                  {!locked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleActive(emp)}
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 disabled:opacity-40 cursor-pointer"
                    >
                      {emp.isActive ? (
                        <>
                          <UserX className="w-3.5 h-3.5" /> Deaktiver
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3.5 h-3.5" /> Aktiver
                        </>
                      )}
                    </button>
                  )}

                  {confirmDeleteId === emp.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-white/[0.08] text-zinc-300 cursor-pointer"
                      >
                        Avbryt
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(emp.id, emp.email)}
                        className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-red-500/80 text-white font-medium cursor-pointer"
                      >
                        Slett
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(emp.id)}
                      className="apple-press p-1.5 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-lg transition-colors disabled:opacity-30 cursor-pointer"
                      title="Slett ansatt"
                      disabled={locked || busy}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Employee Table (hidden md:block) */}
      <div className="hidden md:block apple-surface rounded-2xl overflow-hidden w-full">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-zinc-900/90 shadow-[0_1px_0_0_rgba(255,255,255,0.08)] text-zinc-400">
              <tr>
                <th className="px-5 py-3.5 font-medium">Ansatt</th>
                <th className="px-5 py-3.5 font-medium">Rolle</th>
                <th className="px-5 py-3.5 font-medium">Lønnssatser</th>
                <th className="px-5 py-3.5 font-medium">Sist innlogget</th>
                <th className="px-5 py-3.5 font-medium">Status</th>
                <th className="px-5 py-3.5 font-medium text-right">Handling</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {employees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-zinc-400 font-medium">
                    Ingen ansatte funnet.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => {
                  const locked = isProtected(emp);
                  const busy = busyId === emp.id;
                  const isEditingPay = editingPayId === emp.id;
                  return (
                    <tr key={emp.id} className="hover:bg-white/[0.025] transition-colors align-middle">
                      <td className="px-5 py-4">
                        <div className="text-zinc-100 font-medium">{emp.name}</div>
                        <div className="text-zinc-500 text-xs mt-0.5">{emp.email}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1.5 text-zinc-300 text-xs font-medium">
                          <Shield className="w-3.5 h-3.5 text-zinc-500" />
                          {emp.role === "gamemaster" ? "Gamemaster" : "Admin"}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        {isEditingPay ? (
                          <div className="flex items-center gap-2">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] uppercase tracking-[0.04em] text-zinc-500">
                                kr/t
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editHourlyRate}
                                onChange={(e) => setEditHourlyRate(e.target.value)}
                                placeholder="230"
                                autoFocus
                                className="w-24 h-8 px-2.5 bg-black/60 border border-white/[0.18] rounded-lg text-sm text-white tabular-nums focus:outline-none focus:border-white/45"
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleSavePay(emp);
                                  if (e.key === "Escape") cancelEditPay();
                                }}
                              />
                            </div>
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] uppercase tracking-[0.04em] text-zinc-500">
                                +kveld/søn
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editEveningSupp}
                                onChange={(e) => setEditEveningSupp(e.target.value)}
                                placeholder="15"
                                className="w-24 h-8 px-2.5 bg-black/60 border border-white/[0.18] rounded-lg text-sm text-white tabular-nums focus:outline-none focus:border-white/45"
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleSavePay(emp);
                                  if (e.key === "Escape") cancelEditPay();
                                }}
                              />
                            </div>
                            <div className="flex items-center gap-1 pt-3.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSavePay(emp)}
                                className="apple-press inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
                                title="Lagre lønnssatser"
                              >
                                {busy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                Lagre
                              </button>
                              <button
                                type="button"
                                onClick={cancelEditPay}
                                className="apple-press h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 hover:text-white cursor-pointer"
                                title="Avbryt"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-3">
                            <div className="min-w-[130px]">
                              <PayRateDisplay emp={emp} />
                            </div>
                            <button
                              type="button"
                              onClick={() => startEditPay(emp)}
                              className="apple-press inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg bg-white/[0.05] hover:bg-white/[0.11] text-zinc-300 transition-colors cursor-pointer"
                              title="Endre timelønn og tillegg"
                            >
                              <Pencil className="w-3 h-3" /> Lønn
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <span className="text-zinc-400 text-xs tabular-nums">
                          {formatLastLogin(emp.lastLogin)}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <AuthStatusBadge emp={emp} />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {emp.isActive && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleResendInvite(emp)}
                              className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 transition-colors disabled:opacity-40 cursor-pointer"
                              title="Send ny invitasjon eller passordlenke"
                            >
                              <Send className="w-3.5 h-3.5" /> Ny invitasjon
                            </button>
                          )}

                          {!locked && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleActive(emp)}
                              className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 transition-colors disabled:opacity-40 cursor-pointer"
                              title={emp.isActive ? "Deaktiver tilgang" : "Aktiver tilgang"}
                            >
                              {emp.isActive ? "Deaktiver" : "Aktiver"}
                            </button>
                          )}

                          {confirmDeleteId === emp.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="apple-press px-2 py-1 text-xs rounded-md bg-white/[0.08] text-zinc-300 cursor-pointer"
                              >
                                Avbryt
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDelete(emp.id, emp.email)}
                                className="apple-press px-2.5 py-1 text-xs rounded-md bg-red-500/80 text-white font-medium cursor-pointer"
                              >
                                Slett
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(emp.id)}
                              className="apple-press p-2 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-lg transition-colors disabled:opacity-30 cursor-pointer"
                              title="Slett ansatt"
                              disabled={locked || busy}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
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
    </div>
  );
}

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
} from "lucide-react";
import { toast } from "sonner";

type EmployeeRow = {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  lastLogin?: string | null;
  authStatus?: "active" | "pending_invite" | "missing_auth";
};

function AuthStatusBadge({ emp }: { emp: EmployeeRow }) {
  if (!emp.isActive) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-500/10 border border-zinc-500/20 text-zinc-400 text-[11px] font-medium">
        <UserX className="w-3 h-3" /> Inaktiv
      </span>
    );
  }
  if (emp.authStatus === "pending_invite") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[11px] font-medium">
        <Clock className="w-3 h-3" /> Venter på aksept
      </span>
    );
  }
  if (emp.authStatus === "missing_auth") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-[11px] font-medium">
        <AlertCircle className="w-3 h-3" /> Mangler konto
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-medium">
      <Check className="w-3 h-3" /> Aktiv
    </span>
  );
}

export default function EmployeesManager() {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [currentUserEmail, setCurrentUserEmail] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "gamemaster">("admin");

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
        body: JSON.stringify({ name, email, role }),
      });
      const data = await res.json();
      if (res.ok) {
        setName("");
        setEmail("");
        setRole("admin");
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
      <div className="bg-white/[0.04] border border-white/[0.08] text-zinc-300 p-4 rounded-xl flex items-start gap-3 text-sm">
        <Info className="w-5 h-5 flex-shrink-0 mt-0.5 text-zinc-400" />
        <div>
          <p className="font-semibold text-white mb-1">Invitasjon av nye ansatte</p>
          <p className="text-zinc-400 leading-relaxed">
            Når du legger til en ansatt her, opprettes brukeren automatisk via sikker server-side invitasjon i Supabase Auth og mottar en tidsbegrenset engangslenke på e-post for å velge sitt eget passord.
          </p>
        </div>
      </div>

      <div className="apple-surface rounded-2xl p-4 sm:p-6 max-w-full overflow-hidden">
        <h2 className="text-lg font-medium text-white mb-4">Legg til Ansatt</h2>
        <form
          onSubmit={handleCreate}
          className="grid grid-cols-1 md:grid-cols-[1fr_1fr_170px_auto] gap-4 md:items-end w-full max-w-full"
        >
          <div className="w-full min-w-0 max-w-full space-y-2">
            <label className="text-xs sm:text-sm text-zinc-400">Navn</label>
            <div className="relative w-full min-w-0 max-w-full">
              <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full max-w-full box-border block bg-black/50 border border-white/[0.08] rounded-xl pl-10 pr-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                placeholder="F.eks. Kari Nordmann"
              />
            </div>
          </div>

          <div className="w-full min-w-0 max-w-full space-y-2">
            <label className="text-xs sm:text-sm text-zinc-400">E-post</label>
            <div className="relative w-full min-w-0 max-w-full">
              <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full max-w-full box-border block bg-black/50 border border-white/[0.08] rounded-xl pl-10 pr-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                placeholder="kari@krsvr.no"
              />
            </div>
          </div>

          <div className="w-full min-w-0 max-w-full space-y-2">
            <label className="text-xs sm:text-sm text-zinc-400">Rolle</label>
            <select
              value={role}
              onChange={(e) =>
                setRole(e.target.value === "gamemaster" ? "gamemaster" : "admin")
              }
              className="w-full max-w-full box-border block bg-black/50 border border-white/[0.08] rounded-xl px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
            >
              <option value="admin">Administrator</option>
              <option value="gamemaster">Gamemaster</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="apple-press w-full md:w-auto px-6 py-2.5 bg-white text-black text-sm font-semibold rounded-xl hover:bg-zinc-200 transition-colors disabled:opacity-50 flex-shrink-0 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin mx-auto" />
            ) : (
              <span className="flex items-center justify-center gap-2">
                <UserPlus className="w-4 h-4" /> Inviter ansatt
              </span>
            )}
          </button>
        </form>
      </div>

      {/* Mobile Employee Cards (md:hidden) */}
      <div className="md:hidden space-y-2.5">
        {employees.length === 0 ? (
          <div className="apple-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
            Ingen ansatte funnet.
          </div>
        ) : (
          employees.map((emp) => {
            const locked = isProtected(emp);
            const busy = busyId === emp.id;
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
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500 tabular-nums">
                      <span>
                        {emp.role === "gamemaster" ? "Gamemaster" : "Administrator"}
                      </span>
                      <span>·</span>
                      <span>Sist innlogget: {formatLastLogin(emp.lastLogin)}</span>
                    </div>
                  </div>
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
                        className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-white/[0.08] text-zinc-300"
                      >
                        Avbryt
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(emp.id, emp.email)}
                        className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-red-500/80 text-white font-medium"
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
            <thead className="bg-zinc-900 shadow-[0_1px_0_0_#27272a] text-zinc-400">
              <tr>
                <th className="px-6 py-4 font-medium">Navn</th>
                <th className="px-6 py-4 font-medium">E-post</th>
                <th className="px-6 py-4 font-medium">Rolle</th>
                <th className="px-6 py-4 font-medium">Sist innlogget</th>
                <th className="px-6 py-4 font-medium">Status</th>
                <th className="px-6 py-4 font-medium text-right">Handling</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50">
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
                  return (
                    <tr key={emp.id} className="hover:bg-zinc-800/20 transition-colors">
                      <td className="px-6 py-4 text-zinc-200 font-medium">
                        {emp.name}
                      </td>
                      <td className="px-6 py-4 text-zinc-400">{emp.email}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 text-zinc-200 text-xs font-medium">
                          <Shield className="w-3.5 h-3.5 text-zinc-400" />
                          {emp.role === "gamemaster" ? "Gamemaster" : "Admin"}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-zinc-400 text-xs tabular-nums">
                          {formatLastLogin(emp.lastLogin)}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <AuthStatusBadge emp={emp} />
                      </td>
                      <td className="px-6 py-4 text-right">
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
                                className="apple-press px-2 py-1 text-xs rounded-md bg-white/[0.08] text-zinc-300"
                              >
                                Avbryt
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDelete(emp.id, emp.email)}
                                className="apple-press px-2.5 py-1 text-xs rounded-md bg-red-500/80 text-white font-medium"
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

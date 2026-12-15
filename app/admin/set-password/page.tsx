"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";

function SetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const tokenHash = searchParams.get("token_hash")?.trim() || "";
  const rawType = searchParams.get("type")?.trim() || "";
  const initialVerified = searchParams.get("verified") === "1";
  const initialError = searchParams.get("error");

  const validType = rawType === "invite" || rawType === "recovery" ? rawType : null;
  const hasPendingToken = Boolean(tokenHash && validType);

  const [verified, setVerified] = useState(initialVerified);
  const [verifiedEmail, setVerifiedEmail] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(() => {
    if (initialError === "access_denied") {
      return "Kontoen din er deaktivert eller mangler ansatt-tilgang. Kontakt administrator.";
    }
    if (initialError === "invalid_link") {
      return "Lenken er ugyldig, utløpt eller allerede brukt. Be administrator om en ny invitasjon eller bruk «Glemt passord?».";
    }
    if (tokenHash && !validType) {
      return "Ugyldig lenketype. Be administrator om en ny invitasjon.";
    }
    return "";
  });

  const handleConfirmLink = async () => {
    if (!tokenHash || !validType) return;
    setConfirming(true);
    setError("");
    try {
      const res = await fetch("/api/auth/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokenHash, type: validType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          data.error ||
            "Lenken er ugyldig, utløpt eller allerede brukt. Be administrator om en ny invitasjon."
        );
        return;
      }
      setVerifiedEmail(data.email || "");
      setVerified(true);
      window.history.replaceState({}, "", "/admin/set-password?verified=1");
    } catch {
      setError("Kunne ikke bekrefte lenken. Prøv igjen.");
    } finally {
      setConfirming(false);
    }
  };

  const handleSubmitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Passordet må være minst 8 tegn.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passordene er ikke like.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Kunne ikke lagre passordet.");
        return;
      }
      setDone(true);
      setPassword("");
      setConfirmPassword("");
    } catch {
      setError("En feil oppstod ved lagring av passord.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-apple w-full max-w-full overflow-x-clip flex items-center justify-center min-h-screen bg-black px-4">
      <div className="apple-surface w-full max-w-md p-8 space-y-6 rounded-3xl shadow-2xl">
        <div className="flex flex-col items-center justify-center space-y-2 text-center">
          <div className="w-12 h-12 bg-white/[0.06] rounded-2xl flex items-center justify-center mb-2">
            {done ? (
              <Check className="w-5 h-5 text-emerald-400" />
            ) : verified ? (
              <KeyRound className="w-5 h-5 text-zinc-300" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-zinc-300" />
            )}
          </div>
          <h1 className="apple-display text-2xl font-semibold text-white">KRS VR Arena</h1>
          <p className="text-zinc-400 text-sm">
            {done
              ? "Passordet er lagret"
              : verified
              ? "Velg et nytt passord for din konto"
              : validType === "recovery"
              ? "Bekreft tilbakestilling av passord"
              : "Bekreft invitasjon til administrasjonspanelet"}
          </p>
        </div>

        {error && (
          <div className="p-3.5 text-sm text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl">
            {error}
          </div>
        )}

        {done ? (
          <div className="space-y-4">
            <div className="p-3.5 text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl">
              Passordet ditt er nå lagret og kontoen er klar til bruk.
            </div>
            <button
              type="button"
              onClick={() => router.push("/admin")}
              className="apple-press w-full py-2.5 bg-white hover:bg-zinc-200 text-black text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Gå til administrasjonspanelet
            </button>
          </div>
        ) : verified ? (
          <form onSubmit={handleSubmitPassword} className="space-y-4">
            {verifiedEmail && (
              <div className="p-3 text-xs text-zinc-300 bg-white/[0.04] border border-white/[0.08] rounded-xl">
                Bekreftet konto: <span className="font-medium text-white">{verifiedEmail}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400">Nytt passord</label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-black/60 border border-white/10 rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                placeholder="Minst 8 tegn"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400">Bekreft passord</label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-black/60 border border-white/10 rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                placeholder="Gjenta passord"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="apple-press w-full py-2.5 bg-white hover:bg-zinc-200 text-black text-sm font-semibold rounded-xl transition-colors flex items-center justify-center disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                "Lagre passord"
              )}
            </button>
          </form>
        ) : hasPendingToken && !error ? (
          <div className="space-y-4">
            <p className="text-sm text-zinc-300 text-center leading-relaxed">
              {validType === "recovery"
                ? "Trykk på knappen under for å bekrefte lenken og velge nytt passord."
                : "Trykk på knappen under for å bekrefte invitasjonen din og opprette ditt personlige passord."}
            </p>
            <button
              type="button"
              onClick={handleConfirmLink}
              disabled={confirming}
              className="apple-press w-full py-2.5 bg-white hover:bg-zinc-200 text-black text-sm font-semibold rounded-xl transition-colors flex items-center justify-center disabled:opacity-50 cursor-pointer"
            >
              {confirming ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : validType === "recovery" ? (
                "Bekreft og velg nytt passord"
              ) : (
                "Bekreft invitasjon og opprett passord"
              )}
            </button>
          </div>
        ) : (
          <div className="space-y-4 text-center">
            {!error && (
              <p className="text-sm text-zinc-400">
                Ingen gyldig invitasjons- eller passordlenke ble funnet. Åpne lenken fra e-posten din på nytt, eller be administrator om en ny invitasjon.
              </p>
            )}
            <Link
              href="/admin"
              className="apple-press inline-flex items-center justify-center gap-2 w-full py-2.5 bg-white/[0.08] hover:bg-white/[0.12] text-white text-sm font-medium rounded-xl transition-colors"
            >
              <Lock className="w-4 h-4" /> Tilbake til innlogging
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminSetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen bg-black">
          <Loader2 className="w-8 h-8 animate-spin text-zinc-300" />
        </div>
      }
    >
      <SetPasswordContent />
    </Suspense>
  );
}

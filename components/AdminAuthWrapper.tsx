"use client";

import React, { useState, useEffect } from "react";
import { Lock, Loader2, LogOut } from "lucide-react";
import { createClient } from "@/utils/supabase/client";

export default function AdminAuthWrapper({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const supabase = createClient();

  const checkAuth = async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.user) {
        const headers: Record<string, string> = {};
        if (session.access_token) {
          headers["Authorization"] = `Bearer ${session.access_token}`;
        }
        const res = await fetch("/api/admin/me", { headers });
        if (res.ok) {
          const data = await res.json();
          setUser({ ...session.user, employeeProfile: data.user });
        } else if (res.status === 401) {
          await supabase.auth.signOut();
          setUser(null);
        } else {
          setUser({ ...session.user, accessDenied: true });
        }
      } else {
        setUser(null);
      }
    } catch (err) {
      console.error("Auth check failed:", err);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      checkAuth();
    });

    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase.auth]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      if (isForgotPassword) {
        const res = await fetch("/api/auth/request-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Kunne ikke behandle forespørselen. Prøv igjen.");
        } else {
          setSuccessMsg(
            data.message ||
              "Hvis e-postadressen tilhører en aktiv ansatt, har vi sendt en lenke for å tilbakestille passordet."
          );
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (signInError) {
          setError(
            signInError.message === "Invalid login credentials"
              ? "Feil e-post eller passord."
              : signInError.message
          );
        } else {
          await checkAuth();
        }
      }
    } catch (err) {
      console.error(err);
      setError(
        isForgotPassword
          ? "Kunne ikke sende tilbakestillingslenke."
          : "Feil e-post eller passord."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[80vh]">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-300" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="admin-apple w-full max-w-full overflow-x-clip flex items-center justify-center min-h-screen bg-black px-4">
        <div className="apple-surface w-full max-w-md p-8 space-y-6 rounded-3xl shadow-2xl">
          <div className="flex flex-col items-center justify-center space-y-2">
            <div className="w-12 h-12 bg-white/[0.06] rounded-2xl flex items-center justify-center mb-2">
              <Lock className="w-5 h-5 text-zinc-300" />
            </div>
            <h1 className="apple-display text-2xl font-semibold text-white">KRS VR Arena</h1>
            <p className="text-zinc-400 text-sm">
              {isForgotPassword
                ? "Tilbakestill passord for ansatt"
                : "Logg inn for å få tilgang"}
            </p>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            {error && (
              <div className="p-3 text-sm text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl">
                {error}
              </div>
            )}
            {successMsg && (
              <div className="p-3 text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl">
                {successMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400">E-post</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-black/60 border border-white/10 rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                placeholder="navn@krsvr.no"
              />
            </div>

            {!isForgotPassword && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-400">Passord</label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-black/60 border border-white/10 rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                  placeholder="••••••••"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="apple-press w-full py-2.5 bg-white hover:bg-zinc-200 text-black text-sm font-semibold rounded-xl transition-colors flex items-center justify-center disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isForgotPassword ? (
                "Send lenke for nytt passord"
              ) : (
                "Logg inn"
              )}
            </button>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsForgotPassword(!isForgotPassword);
                  setError("");
                  setSuccessMsg("");
                }}
                className="text-sm text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                {isForgotPassword
                  ? "Tilbake til innlogging"
                  : "Glemt passord?"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (user.accessDenied) {
    return (
      <div className="admin-apple w-full max-w-full overflow-x-clip flex flex-col items-center justify-center min-h-[80vh] space-y-4 text-center px-4">
        <Lock className="w-12 h-12 text-red-400" />
        <h2 className="apple-display text-xl font-semibold text-white">Ingen tilgang</h2>
        <p className="text-zinc-400 text-sm">
          Kontoen din har ikke tilgang til administrasjonspanelet, eller er deaktivert.
        </p>
        <button
          onClick={handleLogout}
          className="apple-press mt-4 px-6 py-2.5 bg-white/[0.08] hover:bg-white/[0.12] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
        >
          Logg ut
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="fixed bottom-4 right-4 z-50 hidden md:block">
        <button
          onClick={handleLogout}
          title="Logg ut"
          className="apple-press p-2.5 apple-chrome hover:bg-white/[0.08] text-zinc-400 hover:text-white rounded-full transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  );
}

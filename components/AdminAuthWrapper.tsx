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
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const supabase = createClient();

  const checkAuth = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        const headers: Record<string, string> = {};
        if (session.access_token) {
          headers['Authorization'] = `Bearer ${session.access_token}`;
        }
        const res = await fetch('/api/admin/me', { headers });
        if (res.ok) {
          const data = await res.json();
          setUser({ ...session.user, employeeProfile: data.user });
        } else if (res.status === 401) {
          // Token expired or unauthenticated server-side - clean logout to show login screen
          await supabase.auth.signOut();
          setUser(null);
        } else if (res.status === 403) {
          setUser({ ...session.user, accessDenied: true });
        } else {
          // Server glitch/transient 500: Fallback for primary admins
          const adminEmails = ['post@krsvr.no', 'mariusfjermedal@gmail.com'];
          if (adminEmails.includes(session.user.email?.toLowerCase() || '')) {
            setUser({ ...session.user, employeeProfile: { email: session.user.email, role: 'admin', isActive: true } });
          } else {
            setUser({ ...session.user, accessDenied: true });
          }
        }
      } else {
        setUser(null);
      }
    } catch (err) {
      console.error("Auth check failed:", err);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const adminEmails = ['post@krsvr.no', 'mariusfjermedal@gmail.com'];
        if (session?.user?.email && adminEmails.includes(session.user.email.toLowerCase())) {
          setUser({ ...session.user, employeeProfile: { email: session.user.email, role: 'admin', isActive: true } });
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      // Just check auth again when auth state changes (e.g. login/logout)
      checkAuth();
    });

    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase.auth]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const prefillEmail = params.get("email");
      const isRegister = params.get("register");
      
      if (prefillEmail) {
        setEmail(prefillEmail);
      }
      if (isRegister === "true") {
        setIsSignUp(true);
      }
    }
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setError("");
    setSuccessMsg("");
    
    try {
      if (isSignUp) {
        // Sjekk om ansatt-eposten finnes i databasen først
        const checkRes = await fetch('/api/admin/employees/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email })
        });
        
        if (checkRes.ok) {
          const { exists } = await checkRes.json();
          if (!exists) {
            setError("Denne e-posten er ikke registrert som ansatt. Eieren må legge deg inn først.");
            setIsLoggingIn(false);
            return;
          }
        }

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/admin`,
          }
        });

        if (error) {
          setError(error.message);
        } else {
          setSuccessMsg("Bruker opprettet! Du kan nå logge inn (hvis de ikke har skrudd på e-postbekreftelse).");
          setIsSignUp(false);
          setPassword("");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          setError(error.message === "Invalid login credentials" ? "Feil e-post eller passord." : error.message);
        } else {
          await checkAuth();
        }
      }
    } catch (err: any) {
      console.error(err);
      setError(isSignUp ? "Kunne ikke registrere bruker." : "Feil e-post eller passord.");
    } finally {
      setIsLoggingIn(false);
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

  // If user is not logged in, show login form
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
              {isSignUp ? "Registrer ny bruker" : "Logg inn for å få tilgang"}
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-black/60 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                placeholder="navn@krsvr.no"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400">Passord</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-black/60 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              disabled={isLoggingIn}
              className="apple-press w-full py-2.5 bg-white hover:bg-zinc-200 text-black text-sm font-semibold rounded-xl transition-colors flex items-center justify-center disabled:opacity-50"
            >
              {isLoggingIn ? <Loader2 className="w-5 h-5 animate-spin" /> : (isSignUp ? "Registrer deg" : "Logg inn")}
            </button>
            
            <div className="text-center pt-2">
              <button 
                type="button" 
                onClick={() => { setIsSignUp(!isSignUp); setError(""); setSuccessMsg(""); }}
                className="text-sm text-zinc-400 hover:text-white transition-colors"
              >
                {isSignUp ? "Har du allerede en bruker? Logg inn" : "Ny ansatt? Registrer deg her"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Strict check: Is this the authorized admin email?
  if (user.accessDenied) {
    return (
      <div className="admin-apple w-full max-w-full overflow-x-clip flex flex-col items-center justify-center min-h-[80vh] space-y-4 text-center px-4">
        <Lock className="w-12 h-12 text-red-400" />
        <h2 className="apple-display text-xl font-semibold text-white">Ingen tilgang</h2>
        <p className="text-zinc-400 text-sm">Kontoen din har ikke administratorrettigheter, eller er ikke aktivert.</p>
        <button 
          onClick={handleLogout}
          className="apple-press mt-4 px-6 py-2.5 bg-white/[0.08] hover:bg-white/[0.12] text-white text-sm font-medium rounded-xl transition-colors"
        >
          Logg ut
        </button>
      </div>
    );
  }

  return (
    <div className="admin-apple min-h-screen w-full max-w-full overflow-x-clip bg-black text-white">
      {children}
    </div>
  );
}

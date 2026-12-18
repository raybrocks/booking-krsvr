import React, { Suspense } from "react";
import type { Metadata } from "next";
import TournamentManageClient from "@/components/TournamentManageClient";

export const metadata: Metadata = {
  title: "Administrer lag | KRS VR Arena",
  description: "Oppdater lagnavn, spillernavn eller påmelding for laget ditt.",
  robots: { index: false, follow: false },
};

export default function TournamentManagePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
          <div className="max-w-2xl mx-auto rounded-3xl border border-white/10 bg-[#111114] p-8 text-center text-sm text-zinc-400">
            Laster lagside...
          </div>
        </main>
      }
    >
      <TournamentManageClient />
    </Suspense>
  );
}

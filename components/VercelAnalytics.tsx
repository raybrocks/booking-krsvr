"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/react";

const IGNORED_PATH_PREFIXES = ["/admin", "/auth", "/dev"] as const;

function shouldIgnoreAnalyticsPath(url: string): boolean {
  try {
    const base =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://www.krsvr.no";
    const { pathname } = new URL(url, base);

    return IGNORED_PATH_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  } catch {
    return IGNORED_PATH_PREFIXES.some(
      (prefix) => url === prefix || url.startsWith(`${prefix}/`),
    );
  }
}

export default function VercelAnalytics() {
  return (
    <Analytics
      beforeSend={(event: BeforeSendEvent) =>
        shouldIgnoreAnalyticsPath(event.url) ? null : event
      }
    />
  );
}

import { NextRequest, NextResponse } from "next/server";
import { isSupabaseAdminConfigured } from "@/lib/supabase";
import { resolveAppOrigin } from "@/lib/admin-auth";
import {
  GENERIC_RESET_RESPONSE_MESSAGE,
  requestPasswordResetFlow,
} from "@/lib/employee-invite";
import { getEmployeeInviteDeps } from "@/lib/employee-invite-server";

const ipWindows = new Map<string, { count: number; resetAt: number }>();
const emailCooldowns = new Map<string, number>();

const IP_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_REQUESTS = 10;
const EMAIL_COOLDOWN_MS = 60 * 1000;

function checkIpRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipWindows.get(ip);
  if (!entry || entry.resetAt <= now) {
    ipWindows.set(ip, { count: 1, resetAt: now + IP_WINDOW_MS });
    return true;
  }
  if (entry.count >= IP_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";

    if (!checkIpRateLimit(ip)) {
      return NextResponse.json(
        { error: "For mange forespørsler. Vent noen minutter før du prøver igjen." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!email || !isSupabaseAdminConfigured()) {
      return NextResponse.json({ ok: true, message: GENERIC_RESET_RESPONSE_MESSAGE });
    }

    const now = Date.now();
    const cooldownUntil = emailCooldowns.get(email) || 0;
    if (cooldownUntil > now) {
      // Silently return the generic response to prevent email enumeration
      return NextResponse.json({ ok: true, message: GENERIC_RESET_RESPONSE_MESSAGE });
    }
    emailCooldowns.set(email, now + EMAIL_COOLDOWN_MS);

    await requestPasswordResetFlow(getEmployeeInviteDeps(), {
      email,
      baseUrl: resolveAppOrigin(req),
    });

    return NextResponse.json({ ok: true, message: GENERIC_RESET_RESPONSE_MESSAGE });
  } catch (err: any) {
    console.error("Failed to process password reset request:", err?.message || "Unknown error");
    return NextResponse.json({ ok: true, message: GENERIC_RESET_RESPONSE_MESSAGE });
  }
}

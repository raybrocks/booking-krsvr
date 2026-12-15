import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import type { NextResponse } from "next/server";
import { isSupabaseAdminConfigured, supabaseAdmin } from "@/lib/supabase";
import {
  PW_SETUP_TTL_SECONDS,
  type PwSetupFlow,
  createSignedSetupToken,
  generateSetupNonce,
} from "@/lib/pw-setup-token";

export const PW_SETUP_COOKIE_NAME = "krsvr_pw_setup";

export interface PendingCookie {
  name: string;
  value: string;
  options?: Record<string, any>;
}

/**
 * Creates a route-handler Supabase SSR client that captures auth cookies to attach to a NextResponse.
 */
export async function createRouteSupabaseClient() {
  const cookieStore = await cookies();
  const pendingCookies: PendingCookie[] = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          for (const item of cookiesToSet) {
            pendingCookies.push(item);
          }
        },
      },
    }
  );

  return {
    supabase,
    cookieStore,
    applyCookies(res: NextResponse): NextResponse {
      for (const { name, value, options } of pendingCookies) {
        res.cookies.set(name, value, options);
      }
      return res;
    },
  };
}

export function setPasswordSetupCookie(res: NextResponse, signedToken: string): void {
  res.cookies.set(PW_SETUP_COOKIE_NAME, signedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PW_SETUP_TTL_SECONDS,
  });
}

export function clearPasswordSetupCookie(res: NextResponse): void {
  res.cookies.set(PW_SETUP_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Binds a single-use nonce, expiry, and flow in server-only app_metadata and attaches the signed cookie.
 */
export async function issuePasswordSetupSession(
  res: NextResponse,
  user: User,
  flow: PwSetupFlow
): Promise<{ ok: true } | { ok: false; error: string }> {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  if (!isSupabaseAdminConfigured() || !secret) {
    return { ok: false, error: "Supabase service-role-nøkkel mangler på serveren." };
  }

  const nonce = generateSetupNonce();
  const exp = Math.floor(Date.now() / 1000) + PW_SETUP_TTL_SECONDS;

  const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
    app_metadata: {
      ...(user.app_metadata || {}),
      pw_setup_nonce: nonce,
      pw_setup_exp: exp,
      pw_setup_flow: flow,
    },
  });

  if (error) {
    return { ok: false, error: "Kunne ikke klargjøre sikker passord-sesjon." };
  }

  const signedToken = createSignedSetupToken({
    uid: user.id,
    nonce,
    exp,
    flow,
    secret,
  });

  setPasswordSetupCookie(res, signedToken);
  return { ok: true };
}

/**
 * Invalidates the single-use setup nonce and flow in server-only app_metadata.
 */
export async function clearServerSetupNonce(user: User): Promise<void> {
  if (!isSupabaseAdminConfigured()) return;
  try {
    await supabaseAdmin.auth.admin.updateUserById(user.id, {
      app_metadata: {
        ...(user.app_metadata || {}),
        pw_setup_nonce: null,
        pw_setup_exp: null,
        pw_setup_flow: null,
      },
    });
  } catch (err) {
    console.error("Failed to clear server setup nonce:", err);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { evaluateStaffAccess } from "@/lib/admin-auth-core";
import { resolveAppOrigin } from "@/lib/admin-auth";
import { sanitizeOtpType } from "@/lib/employee-invite";
import {
  clearPasswordSetupCookie,
  createRouteSupabaseClient,
  issuePasswordSetupSession,
} from "@/lib/supabase-ssr";

/**
 * Handles fallback links from Supabase Auth redirects without pre-consuming token_hash on GET.
 */
export async function GET(req: NextRequest) {
  const baseUrl = resolveAppOrigin(req);
  const tokenHash = req.nextUrl.searchParams.get("token_hash")?.trim() || "";
  const otpType = sanitizeOtpType(req.nextUrl.searchParams.get("type"));
  const code = req.nextUrl.searchParams.get("code")?.trim() || "";

  if (tokenHash && otpType) {
    const dest = new URL("/admin/set-password", baseUrl);
    dest.searchParams.set("token_hash", tokenHash);
    dest.searchParams.set("type", otpType);
    return NextResponse.redirect(dest);
  }

  if (code) {
    const { supabase, applyCookies } = await createRouteSupabaseClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.user?.email) {
      const failRes = NextResponse.redirect(
        new URL("/admin/set-password?error=invalid_link", baseUrl)
      );
      clearPasswordSetupCookie(failRes);
      return failRes;
    }

    const employee = await prisma.employee.findUnique({
      where: { email: data.user.email.toLowerCase() },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
      },
    });

    const access = evaluateStaffAccess(data.user.email, employee);
    if (!access.ok) {
      await supabase.auth.signOut().catch(() => {});
      const deniedRes = NextResponse.redirect(
        new URL("/admin/set-password?error=access_denied", baseUrl)
      );
      applyCookies(deniedRes);
      clearPasswordSetupCookie(deniedRes);
      return deniedRes;
    }

    const okRes = NextResponse.redirect(
      new URL("/admin/set-password?verified=1", baseUrl)
    );
    applyCookies(okRes);

    const setupResult = await issuePasswordSetupSession(
      okRes,
      data.user,
      otpType || "recovery"
    );
    if (!setupResult.ok) {
      const errRes = NextResponse.redirect(
        new URL("/admin/set-password?error=invalid_link", baseUrl)
      );
      applyCookies(errRes);
      clearPasswordSetupCookie(errRes);
      return errRes;
    }

    return okRes;
  }

  return NextResponse.redirect(new URL("/admin/set-password?error=invalid_link", baseUrl));
}

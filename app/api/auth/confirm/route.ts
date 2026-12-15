import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { evaluateStaffAccess } from "@/lib/admin-auth-core";
import { sanitizeOtpType } from "@/lib/employee-invite";
import {
  clearPasswordSetupCookie,
  createRouteSupabaseClient,
  issuePasswordSetupSession,
} from "@/lib/supabase-ssr";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const tokenHash =
      typeof body?.tokenHash === "string" ? body.tokenHash.trim() : "";
    const otpType = sanitizeOtpType(body?.type);

    if (!tokenHash || !otpType) {
      return NextResponse.json(
        { error: "Ugyldig eller manglende invitasjonslenke." },
        { status: 400 }
      );
    }

    const { supabase, applyCookies } = await createRouteSupabaseClient();
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });

    if (error || !data.user?.email) {
      const res = NextResponse.json(
        {
          error:
            "Lenken er ugyldig, utløpt eller allerede brukt. Be administrator om en ny invitasjon eller bruk «Glemt passord?».",
        },
        { status: 400 }
      );
      clearPasswordSetupCookie(res);
      return res;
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
      const deniedRes = NextResponse.json(
        { error: "Kontoen din er deaktivert eller mangler ansatt-tilgang." },
        { status: access.status }
      );
      applyCookies(deniedRes);
      clearPasswordSetupCookie(deniedRes);
      return deniedRes;
    }

    const res = NextResponse.json({
      ok: true,
      email: data.user.email,
      type: otpType,
    });
    applyCookies(res);

    const setupResult = await issuePasswordSetupSession(res, data.user, otpType);
    if (!setupResult.ok) {
      const errRes = NextResponse.json(
        { error: setupResult.error },
        { status: 500 }
      );
      applyCookies(errRes);
      clearPasswordSetupCookie(errRes);
      return errRes;
    }

    return res;
  } catch (err: any) {
    console.error("Failed to verify auth invite/recovery token:", err?.message || "Unknown error");
    return NextResponse.json(
      { error: "Kunne ikke bekrefte lenken. Prøv igjen." },
      { status: 500 }
    );
  }
}

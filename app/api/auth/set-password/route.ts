import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { evaluateStaffAccess } from "@/lib/admin-auth-core";
import { validatePasswordStrength } from "@/lib/employee-invite";
import { isSupabaseAdminConfigured, supabaseAdmin } from "@/lib/supabase";
import {
  extractVerifiedSetupPayload,
  releaseNonceLock,
  tryAcquireNonceLock,
  verifySignedSetupToken,
} from "@/lib/pw-setup-token";
import {
  clearPasswordSetupCookie,
  clearServerSetupNonce,
  createRouteSupabaseClient,
  PW_SETUP_COOKIE_NAME,
} from "@/lib/supabase-ssr";

export async function POST(req: NextRequest) {
  let lockedNonce: string | null = null;

  try {
    const body = await req.json();
    const passwordCheck = validatePasswordStrength(body?.password);
    if (!passwordCheck.valid) {
      return NextResponse.json({ error: passwordCheck.error }, { status: 400 });
    }

    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
    const { supabase, cookieStore, applyCookies } = await createRouteSupabaseClient();
    const setupToken = cookieStore.get(PW_SETUP_COOKIE_NAME)?.value;

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.email) {
      const res = NextResponse.json(
        {
          error:
            "Mangler verifisert invitasjons- eller gjenopprettingssesjon. Åpne lenken fra e-posten på nytt.",
        },
        { status: 401 }
      );
      clearPasswordSetupCookie(res);
      return res;
    }

    const parsed = secret
      ? extractVerifiedSetupPayload(setupToken, secret)
      : { ok: false as const, reason: "invalid_signature" as const };

    if (!parsed.ok) {
      const res = NextResponse.json(
        {
          error:
            "Passord-sesjonen er ugyldig, utløpt eller allerede brukt. Bekreft invitasjons- eller gjenopprettingslenken på nytt.",
        },
        { status: 401 }
      );
      clearPasswordSetupCookie(res);
      return res;
    }

    // Prevent concurrent in-flight reuse of the same single-use nonce
    if (!tryAcquireNonceLock(parsed.payload.nonce)) {
      return NextResponse.json(
        { error: "Passordoppdatering pågår allerede. Vent et øyeblikk." },
        { status: 409 }
      );
    }
    lockedNonce = parsed.payload.nonce;

    // Fetch fresh server-side user metadata (avoid relying on potentially stale JWT claims)
    let freshUser = user;
    if (isSupabaseAdminConfigured()) {
      const { data: adminUserData, error: adminUserError } =
        await supabaseAdmin.auth.admin.getUserById(user.id);
      if (adminUserError || !adminUserData?.user) {
        const res = NextResponse.json(
          { error: "Kunne ikke bekrefte brukerkontoen." },
          { status: 401 }
        );
        clearPasswordSetupCookie(res);
        return res;
      }
      freshUser = adminUserData.user;
    }

    const tokenCheck = verifySignedSetupToken({
      token: setupToken,
      expectedUid: freshUser.id,
      expectedNonce: freshUser.app_metadata?.pw_setup_nonce,
      expectedFlow: freshUser.app_metadata?.pw_setup_flow,
      serverExp: freshUser.app_metadata?.pw_setup_exp,
      secret,
    });

    if (!tokenCheck.ok) {
      const res = NextResponse.json(
        {
          error:
            "Passord-sesjonen er ugyldig, utløpt eller allerede brukt. Bekreft invitasjons- eller gjenopprettingslenken på nytt.",
        },
        { status: 401 }
      );
      clearPasswordSetupCookie(res);
      return res;
    }

    const employee = await prisma.employee.findUnique({
      where: { email: (freshUser.email || user.email).toLowerCase() },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
      },
    });

    const access = evaluateStaffAccess(freshUser.email || user.email, employee);
    if (!access.ok) {
      await supabase.auth.signOut().catch(() => {});
      await clearServerSetupNonce(freshUser);
      const deniedRes = NextResponse.json(
        { error: access.error },
        { status: access.status }
      );
      applyCookies(deniedRes);
      clearPasswordSetupCookie(deniedRes);
      return deniedRes;
    }

    // Consume the single-use nonce server-side BEFORE updating password so concurrent retries fail
    await clearServerSetupNonce(freshUser);

    const { error } = await supabase.auth.updateUser({
      password: body.password,
    });

    if (error) {
      const errRes = NextResponse.json(
        { error: error.message || "Kunne ikke lagre nytt passord." },
        { status: 400 }
      );
      clearPasswordSetupCookie(errRes);
      return errRes;
    }

    const res = NextResponse.json({ ok: true });
    applyCookies(res);
    clearPasswordSetupCookie(res);
    return res;
  } catch (err: any) {
    console.error("Failed to set employee password:", err?.message || "Unknown error");
    return NextResponse.json(
      { error: "En feil oppstod ved lagring av passord." },
      { status: 500 }
    );
  } finally {
    if (lockedNonce) {
      releaseNonceLock(lockedNonce);
    }
  }
}

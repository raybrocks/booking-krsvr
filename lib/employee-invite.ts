import type { StaffEmployeeRecord, StaffRole } from "./admin-auth-core";

export type EmployeeAuthStatus = "active" | "pending_invite" | "missing_auth";
export type AuthOtpActionType = "invite" | "recovery";

export interface AuthUserSummary {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  invited_at?: string | null;
}

export interface GenerateLinkResult {
  properties?: {
    hashed_token?: string;
    action_link?: string;
  } | null;
  user?: AuthUserSummary | null;
}

export interface AuthAdminGateway {
  listUsers(params?: {
    page?: number;
    perPage?: number;
  }): Promise<{ data: { users: AuthUserSummary[] } | null; error: { message?: string } | null }>;
  generateLink(params: {
    type: "invite" | "recovery";
    email: string;
    options?: {
      data?: Record<string, unknown>;
      redirectTo?: string;
    };
  }): Promise<{ data: GenerateLinkResult | null; error: { message?: string } | null }>;
  deleteUser(id: string): Promise<{ error: { message?: string } | null }>;
}

export interface EmployeeRepoGateway {
  findByEmail(email: string): Promise<StaffEmployeeRecord | null>;
  create(data: {
    email: string;
    name: string;
    role: StaffRole;
    isActive: boolean;
    hourlyRate?: number | null;
    eveningSupplement?: number | null;
  }): Promise<StaffEmployeeRecord>;
  deleteById(id: string): Promise<void>;
}

export type SendEmployeeInviteFn = (
  to: string,
  name: string,
  inviteUrl: string,
  mode: AuthOtpActionType
) => Promise<{ ok: boolean; error?: string }>;

const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;

export function classifyEmployeeAuthStatus(
  authUser: AuthUserSummary | null | undefined
): EmployeeAuthStatus {
  if (!authUser) return "missing_auth";
  if (authUser.email_confirmed_at || authUser.last_sign_in_at) {
    return "active";
  }
  return "pending_invite";
}

export function sanitizeOtpType(raw: unknown): AuthOtpActionType | null {
  if (raw === "invite" || raw === "recovery") {
    return raw;
  }
  return null;
}

export function validatePasswordStrength(
  password: unknown
): { valid: true } | { valid: false; error: string } {
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH) {
    return {
      valid: false,
      error: `Passordet må være minst ${PASSWORD_MIN_LENGTH} tegn.`,
    };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return {
      valid: false,
      error: `Passordet kan ikke være lengre enn ${PASSWORD_MAX_LENGTH} tegn.`,
    };
  }
  return { valid: true };
}

export function buildSetPasswordUrl(
  baseUrl: string,
  tokenHash: string,
  type: AuthOtpActionType
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const params = new URLSearchParams({
    token_hash: tokenHash,
    type,
  });
  return `${cleanBase}/admin/set-password?${params.toString()}`;
}

export async function listAllAuthUsers(
  authAdmin: Pick<AuthAdminGateway, "listUsers">
): Promise<AuthUserSummary[]> {
  const users: AuthUserSummary[] = [];
  const perPage = 200;

  for (let page = 1; page <= 25; page += 1) {
    const { data, error } = await authAdmin.listUsers({ page, perPage });
    if (error) {
      throw new Error(error.message || "Kunne ikke hente brukere fra Supabase Auth.");
    }
    const batch = data?.users || [];
    users.push(...batch);
    if (batch.length < perPage) {
      break;
    }
  }

  return users;
}

export async function findAuthUserByEmail(
  authAdmin: Pick<AuthAdminGateway, "listUsers">,
  email: string
): Promise<AuthUserSummary | null> {
  const target = email.trim().toLowerCase();
  const perPage = 200;

  for (let page = 1; page <= 25; page += 1) {
    const { data, error } = await authAdmin.listUsers({ page, perPage });
    if (error) {
      throw new Error(error.message || "Kunne ikke slå opp bruker i Supabase Auth.");
    }
    const batch = data?.users || [];
    const match = batch.find((u) => (u.email || "").trim().toLowerCase() === target);
    if (match) {
      return match;
    }
    if (batch.length < perPage) {
      break;
    }
  }

  return null;
}

/**
 * Generates a fresh one-time invite or recovery link without exposing raw tokens in logs.
 */
export async function generateEmployeeActionLink(
  authAdmin: AuthAdminGateway,
  params: {
    email: string;
    name: string;
    role: StaffRole;
    baseUrl: string;
    mode: AuthOtpActionType;
  }
): Promise<{
  inviteUrl: string;
  linkType: AuthOtpActionType;
  existingAuthUser: boolean;
}> {
  const email = params.email.trim().toLowerCase();
  const redirectTo = `${params.baseUrl.replace(/\/+$/, "")}/auth/confirm`;

  if (params.mode === "recovery") {
    const { data, error } = await authAdmin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo },
    });
    const tokenHash = data?.properties?.hashed_token;
    if (error || !tokenHash) {
      throw new Error(error?.message || "Kunne ikke generere lenke for passordgjenoppretting.");
    }
    return {
      inviteUrl: buildSetPasswordUrl(params.baseUrl, tokenHash, "recovery"),
      linkType: "recovery",
      existingAuthUser: true,
    };
  }

  const existing = await findAuthUserByEmail(authAdmin, email);

  if (existing && classifyEmployeeAuthStatus(existing) === "active") {
    const { data, error } = await authAdmin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo },
    });
    const tokenHash = data?.properties?.hashed_token;
    if (error || !tokenHash) {
      throw new Error(
        error?.message || "Kunne ikke generere passordlenke for eksisterende bruker."
      );
    }
    return {
      inviteUrl: buildSetPasswordUrl(params.baseUrl, tokenHash, "recovery"),
      linkType: "recovery",
      existingAuthUser: true,
    };
  }

  // Replace stale/unaccepted unconfirmed Auth stub so generateLink('invite') can issue a fresh token
  if (existing && classifyEmployeeAuthStatus(existing) === "pending_invite") {
    const { error: deleteErr } = await authAdmin.deleteUser(existing.id);
    if (deleteErr) {
      throw new Error(
        deleteErr.message || "Kunne ikke nullstille utløpt invitasjon i Supabase Auth."
      );
    }
  }

  const { data, error } = await authAdmin.generateLink({
    type: "invite",
    email,
    options: {
      data: {
        name: params.name,
        role: params.role,
      },
      redirectTo,
    },
  });

  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) {
    throw new Error(error?.message || "Kunne ikke generere invitasjonslenke i Supabase Auth.");
  }

  return {
    inviteUrl: buildSetPasswordUrl(params.baseUrl, tokenHash, "invite"),
    linkType: "invite",
    existingAuthUser: false,
  };
}

export async function createEmployeeWithInviteFlow(
  deps: {
    repo: EmployeeRepoGateway;
    authAdmin: AuthAdminGateway;
    sendEmail: SendEmployeeInviteFn;
  },
  input: {
    email: string;
    name: string;
    role: StaffRole;
    baseUrl: string;
    hourlyRate?: number | null;
    eveningSupplement?: number | null;
  }
): Promise<
  | {
      ok: true;
      status: 201;
      employee: StaffEmployeeRecord;
      inviteStatus: "invite_sent" | "recovery_sent" | "email_failed";
      linkType: AuthOtpActionType;
      existingAuthUser: boolean;
      warning?: string;
    }
  | {
      ok: false;
      status: 400 | 409 | 502;
      error: string;
    }
> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!email || !name) {
    return { ok: false, status: 400, error: "Navn og e-post må fylles ut." };
  }

  const existing = await deps.repo.findByEmail(email);
  if (existing) {
    return {
      ok: false,
      status: 409,
      error: "En ansatt med denne e-postadressen finnes allerede.",
    };
  }

  const employee = await deps.repo.create({
    email,
    name,
    role: input.role,
    isActive: true,
    hourlyRate: input.hourlyRate ?? null,
    eveningSupplement: input.eveningSupplement ?? null,
  });

  let linkResult: {
    inviteUrl: string;
    linkType: AuthOtpActionType;
    existingAuthUser: boolean;
  };

  try {
    linkResult = await generateEmployeeActionLink(deps.authAdmin, {
      email,
      name,
      role: input.role,
      baseUrl: input.baseUrl,
      mode: "invite",
    });
  } catch (err) {
    // Roll back Employee record so partial state is avoided if Auth fails
    await deps.repo.deleteById(employee.id).catch(() => {});
    const message =
      err instanceof Error ? err.message : "Kunne ikke opprette bruker i Supabase Auth.";
    return {
      ok: false,
      status: 502,
      error: `Kunne ikke opprette invitasjon i Supabase Auth: ${message}`,
    };
  }

  const mailResult = await deps.sendEmail(
    email,
    name,
    linkResult.inviteUrl,
    linkResult.linkType
  );

  if (!mailResult.ok) {
    return {
      ok: true,
      status: 201,
      employee,
      inviteStatus: "email_failed",
      linkType: linkResult.linkType,
      existingAuthUser: linkResult.existingAuthUser,
      warning:
        "Ansatt og invitasjon ble klargjort, men e-posten kunne ikke sendes. Bruk «Send ny invitasjon» for å prøve på nytt.",
    };
  }

  return {
    ok: true,
    status: 201,
    employee,
    inviteStatus: linkResult.existingAuthUser ? "recovery_sent" : "invite_sent",
    linkType: linkResult.linkType,
    existingAuthUser: linkResult.existingAuthUser,
  };
}

export async function resendEmployeeInviteFlow(
  deps: {
    authAdmin: AuthAdminGateway;
    sendEmail: SendEmployeeInviteFn;
  },
  input: {
    employee: StaffEmployeeRecord;
    baseUrl: string;
  }
): Promise<
  | { ok: true; linkType: AuthOtpActionType; existingAuthUser: boolean }
  | { ok: false; status: 400 | 502; error: string }
> {
  if (!input.employee.isActive) {
    return {
      ok: false,
      status: 400,
      error: "Kan ikke sende invitasjon til en deaktivert ansatt. Aktiver kontoen først.",
    };
  }

  const role: StaffRole =
    input.employee.role.trim().toLowerCase() === "gamemaster" ? "gamemaster" : "admin";

  const linkResult = await generateEmployeeActionLink(deps.authAdmin, {
    email: input.employee.email,
    name: input.employee.name,
    role,
    baseUrl: input.baseUrl,
    mode: "invite",
  });

  const mailResult = await deps.sendEmail(
    input.employee.email,
    input.employee.name,
    linkResult.inviteUrl,
    linkResult.linkType
  );

  if (!mailResult.ok) {
    return {
      ok: false,
      status: 502,
      error:
        "Invitasjonslenke ble klargjort, men e-postutsending feilet. Prøv igjen om et øyeblikk.",
    };
  }

  return {
    ok: true,
    linkType: linkResult.linkType,
    existingAuthUser: linkResult.existingAuthUser,
  };
}

export const GENERIC_RESET_RESPONSE_MESSAGE =
  "Hvis e-postadressen tilhører en aktiv ansatt, har vi sendt en lenke for å tilbakestille passordet.";

export async function requestPasswordResetFlow(
  deps: {
    repo: Pick<EmployeeRepoGateway, "findByEmail">;
    authAdmin: AuthAdminGateway;
    sendEmail: SendEmployeeInviteFn;
  },
  input: {
    email: string;
    baseUrl: string;
  }
): Promise<{ ok: true; dispatched: boolean; message: string }> {
  const email = input.email.trim().toLowerCase();
  if (!email) {
    return { ok: true, dispatched: false, message: GENERIC_RESET_RESPONSE_MESSAGE };
  }

  const employee = await deps.repo.findByEmail(email);
  if (!employee || !employee.isActive) {
    return { ok: true, dispatched: false, message: GENERIC_RESET_RESPONSE_MESSAGE };
  }

  const existingAuth = await findAuthUserByEmail(deps.authAdmin, email);
  if (!existingAuth) {
    return { ok: true, dispatched: false, message: GENERIC_RESET_RESPONSE_MESSAGE };
  }

  const status = classifyEmployeeAuthStatus(existingAuth);
  const role: StaffRole =
    employee.role.trim().toLowerCase() === "gamemaster" ? "gamemaster" : "admin";

  const linkResult = await generateEmployeeActionLink(deps.authAdmin, {
    email,
    name: employee.name,
    role,
    baseUrl: input.baseUrl,
    mode: status === "pending_invite" ? "invite" : "recovery",
  });

  const mailResult = await deps.sendEmail(
    email,
    employee.name,
    linkResult.inviteUrl,
    linkResult.linkType
  );

  return {
    ok: true,
    dispatched: mailResult.ok,
    message: GENERIC_RESET_RESPONSE_MESSAGE,
  };
}

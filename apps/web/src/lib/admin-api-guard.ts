import { bearerToken, type AppRole, type SupabaseEnv, verifySupabaseRole } from "./asset-session";

export type AdminGuardDecision =
  | { allowed: true; via: "supabase"; role: AppRole }
  | { allowed: false; status: 401 | 403 | 503; reason: "no-credentials" | "bad-token" | "not-staff" | "not-configured" };

export type AdminGuardOptions = {
  env: SupabaseEnv;
  /** Defaults to all admin-capable roles except print_admin. */
  allowedRoles?: readonly AppRole[];
  fetchImpl?: typeof fetch;
};

const DEFAULT_ADMIN_ROLES: readonly AppRole[] = ["super_admin", "admin", "post_admin"];

/**
 * Authenticate with Supabase Auth and authorize only from server-side public.user_roles.
 * app_metadata, user_metadata, request bodies and browser-supplied role headers are ignored.
 */
export async function authorizeAdmin(request: Request, options: AdminGuardOptions): Promise<AdminGuardDecision> {
  if (!bearerToken(request)) return { allowed: false, status: 401, reason: "no-credentials" };
  if (!options.env.SUPABASE_URL || !options.env.SUPABASE_ANON_KEY || !options.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { allowed: false, status: 503, reason: "not-configured" };
  }
  const verified = await verifySupabaseRole(options.env, request, options.fetchImpl ?? fetch);
  if (!verified) return { allowed: false, status: 401, reason: "bad-token" };
  const allowedRoles = options.allowedRoles ?? DEFAULT_ADMIN_ROLES;
  if (verified.role && allowedRoles.includes(verified.role)) return { allowed: true, via: "supabase", role: verified.role };
  return { allowed: false, status: 403, reason: "not-staff" };
}

export function unauthorizedResponse(decision: Extract<AdminGuardDecision, { allowed: false }>): Response {
  return new Response(JSON.stringify({ error: "unauthorized", reason: decision.reason }), {
    status: decision.status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export function adminGuardOptionsFromProcess(): AdminGuardOptions {
  const env = typeof process !== "undefined" ? process.env : undefined;
  return {
    env: {
      SUPABASE_URL: env?.NEXT_PUBLIC_SUPABASE_URL,
      SUPABASE_ANON_KEY: env?.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: env?.SUPABASE_SERVICE_ROLE_KEY,
    },
  };
}

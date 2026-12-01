// Supabase access-token verification and server-side application-role lookup.
// Browser metadata is deliberately ignored; authorization comes from public.user_roles.
import type { AssetViewer } from "./asset-access";

export type AppRole = "super_admin" | "admin" | "post_admin" | "print_admin";
export type SupabaseEnv = {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

type SupabaseUser = { id?: string };
type RoleRow = { role?: AppRole };

function baseUrl(url: string) {
  return url.replace(/\/+$/, "");
}

export type VerifiedRole = { id: string; role: AppRole | null };

/** Verify the bearer with Auth and read the authoritative role from user_roles. */
export async function verifySupabaseRole(
  env: SupabaseEnv,
  request: Request,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedRole | null> {
  const token = bearerToken(request);
  if (!token || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const origin = baseUrl(env.SUPABASE_URL);
    const userResponse = await fetchImpl(`${origin}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
    });
    if (!userResponse.ok) return null;
    const user = (await userResponse.json()) as SupabaseUser;
    if (!user?.id) return null;

    const query = new URLSearchParams({ user_id: `eq.${user.id}`, select: "role", limit: "1" });
    const roleResponse = await fetchImpl(`${origin}/rest/v1/user_roles?${query.toString()}`, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    });
    if (!roleResponse.ok) return null;
    const rows = (await roleResponse.json()) as RoleRow[];
    return { id: user.id, role: rows[0]?.role ?? null };
  } catch {
    return null;
  }
}

/** Asset routes only need the broad admin/customer distinction. */
export async function verifySupabaseUser(
  env: SupabaseEnv,
  request: Request,
  fetchImpl: typeof fetch = fetch,
): Promise<AssetViewer> {
  const verified = await verifySupabaseRole(env, request, fetchImpl);
  if (!verified) return null;
  const admin = verified.role === "super_admin" || verified.role === "admin" || verified.role === "post_admin" || verified.role === "print_admin";
  return { id: verified.id, role: admin ? "admin" : "customer" };
}

export function supabaseEnvFromProcess(): SupabaseEnv {
  const env = typeof process !== "undefined" ? process.env : undefined;
  return {
    SUPABASE_URL: env?.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_ANON_KEY: env?.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: env?.SUPABASE_SERVICE_ROLE_KEY,
  };
}

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

import { problem, type ProblemDetails } from "./http.ts";

export interface SupabaseEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey: string;
}

export interface AuthContext {
  env: SupabaseEnv;
  authClient: SupabaseClient;
  serviceClient: SupabaseClient;
  userId: string;
  requestId: string;
}

export function readSupabaseEnv(requestId: string): SupabaseEnv | Response {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return problem({
      type: "https://threadcast.app/problems/server-config",
      title: "Missing server configuration",
      status: 500,
      detail:
        "Supabase environment variables are missing. Expected SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY (or SERVICE_ROLE_KEY).",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  return { supabaseUrl, supabaseAnonKey, serviceRoleKey };
}

export async function requireAuthContext(request: Request, requestId: string): Promise<AuthContext | Response> {
  const env = readSupabaseEnv(requestId);
  if (env instanceof Response) {
    return env;
  }

  const authorization = request.headers.get("authorization");
  if (!authorization) {
    return problem({
      type: "https://threadcast.app/problems/unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "Missing Authorization header.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const authClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: {
      headers: {
        Authorization: authorization,
      },
    },
  });

  const serviceClient = createClient(env.supabaseUrl, env.serviceRoleKey);

  const {
    data: { user },
    error,
  } = await authClient.auth.getUser();

  if (error || !user) {
    return problem({
      type: "https://threadcast.app/problems/unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "JWT validation failed.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  return {
    env,
    authClient,
    serviceClient,
    userId: user.id,
    requestId,
  };
}

export async function requireAdminContext(request: Request, requestId: string): Promise<AuthContext | Response> {
  const context = await requireAuthContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const { data: profile, error } = await context.serviceClient
    .from("profiles")
    .select("role")
    .eq("id", context.userId)
    .limit(1)
    .maybeSingle<{ role: "user" | "admin" | "owner" }>();

  if (error) {
    return problem({
      type: "https://threadcast.app/problems/profile-query",
      title: "Profile query failed",
      status: 500,
      detail: error.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const isAdmin = profile?.role === "admin" || profile?.role === "owner";
  if (!isAdmin) {
    return problem({
      type: "https://threadcast.app/problems/admin-forbidden",
      title: "Admin access required",
      status: 403,
      detail: "Only admin and owner roles can perform this operation.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  return context;
}

export async function requireOwnerContext(request: Request, requestId: string): Promise<AuthContext | Response> {
  const context = await requireAuthContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const { data: profile, error } = await context.serviceClient
    .from("profiles")
    .select("role")
    .eq("id", context.userId)
    .limit(1)
    .maybeSingle<{ role: "user" | "admin" | "owner" }>();

  if (error) {
    return problem({
      type: "https://threadcast.app/problems/profile-query",
      title: "Profile query failed",
      status: 500,
      detail: error.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  if (profile?.role !== "owner") {
    const payload: ProblemDetails = {
      type: "https://threadcast.app/problems/owner-action-required",
      title: "Owner role required",
      status: 403,
      detail: "This operation is restricted to owner role.",
      instance: `urn:threadcast:req:${requestId}`,
    };
    return problem(payload);
  }

  return context;
}

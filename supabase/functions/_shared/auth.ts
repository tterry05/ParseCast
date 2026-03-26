import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

import { problem, type ProblemDetails } from "./http.ts";
import { createRequestLogger } from "./log.ts";

const ANONYMOUS_DEVICE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  isAnonymous: boolean;
  anonymousDeviceId: string | null;
  requestId: string;
}

export function requireAnonymousDeviceId(authContext: AuthContext): string | Response {
  if (!authContext.isAnonymous) {
    return problem({
      type: "https://postcast.app/problems/anonymous-device-id-not-applicable",
      title: "Anonymous device identifier is not applicable",
      status: 400,
      detail: "Anonymous device identifiers are only valid for anonymous sessions.",
      instance: `urn:postcast:req:${authContext.requestId}`,
    });
  }

  if (!authContext.anonymousDeviceId) {
    return problem({
      type: "https://postcast.app/problems/anonymous-device-id-required",
      title: "Anonymous device identifier required",
      status: 400,
      detail: "Missing x-postcast-anonymous-device-id header for anonymous session.",
      instance: `urn:postcast:req:${authContext.requestId}`,
    });
  }

  if (!ANONYMOUS_DEVICE_ID_PATTERN.test(authContext.anonymousDeviceId)) {
    return problem({
      type: "https://postcast.app/problems/anonymous-device-id-invalid",
      title: "Invalid anonymous device identifier",
      status: 400,
      detail: "x-postcast-anonymous-device-id must be a valid UUID.",
      instance: `urn:postcast:req:${authContext.requestId}`,
    });
  }

  return authContext.anonymousDeviceId;
}

export function readSupabaseEnv(requestId: string): SupabaseEnv | Response {
  const logger = createRequestLogger("shared-auth", requestId);
  logger.debug("env-read-start");

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    logger.error("env-read-missing", {
      hasSupabaseUrl: Boolean(supabaseUrl),
      hasSupabaseAnonKey: Boolean(supabaseAnonKey),
      hasServiceRoleKey: Boolean(serviceRoleKey),
    });
    return problem({
      type: "https://postcast.app/problems/server-config",
      title: "Missing server configuration",
      status: 500,
      detail:
        "Supabase environment variables are missing. Expected SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY (or SERVICE_ROLE_KEY).",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  logger.debug("env-read-ok", {
    supabaseUrlHost: (() => {
      try {
        return new URL(supabaseUrl).host;
      } catch {
        return "invalid-url";
      }
    })(),
  });

  return { supabaseUrl, supabaseAnonKey, serviceRoleKey };
}

export async function requireAuthContext(request: Request, requestId: string): Promise<AuthContext | Response> {
  const logger = createRequestLogger("shared-auth", requestId);
  const anonymousDeviceIdHeader = request.headers.get("x-postcast-anonymous-device-id");
  const normalizedAnonymousDeviceId = anonymousDeviceIdHeader?.trim().toLowerCase() ?? null;
  const anonymousDeviceId =
    normalizedAnonymousDeviceId && normalizedAnonymousDeviceId.length > 0 ? normalizedAnonymousDeviceId : null;
  logger.info("auth-context-start", {
    method: request.method,
    pathname: (() => {
      try {
        return new URL(request.url).pathname;
      } catch {
        return "unknown";
      }
    })(),
    hasAuthorizationHeader: Boolean(request.headers.get("authorization")),
    hasAnonymousDeviceId: Boolean(anonymousDeviceId),
  });

  const env = readSupabaseEnv(requestId);
  if (env instanceof Response) {
    logger.error("auth-context-env-failed");
    return env;
  }

  const authorization = request.headers.get("authorization");
  if (!authorization) {
    logger.warn("auth-context-missing-authorization");
    return problem({
      type: "https://postcast.app/problems/unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "Missing Authorization header.",
      instance: `urn:postcast:req:${requestId}`,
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

  logger.debug("auth-context-get-user-start");
  const {
    data: { user },
    error,
  } = await authClient.auth.getUser();

  if (error || !user) {
    logger.warn("auth-context-get-user-failed", {
      hasUser: Boolean(user),
      errorMessage: error?.message ?? null,
      errorCode: error?.code ?? null,
    });
    return problem({
      type: "https://postcast.app/problems/unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "JWT validation failed.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  logger.info("auth-context-ready", {
    userId: user.id,
    isAnonymous: Boolean((user as { is_anonymous?: boolean }).is_anonymous),
    hasAnonymousDeviceId: Boolean(anonymousDeviceId),
  });

  return {
    env,
    authClient,
    serviceClient,
    userId: user.id,
    isAnonymous: Boolean((user as { is_anonymous?: boolean }).is_anonymous),
    anonymousDeviceId,
    requestId,
  };
}

export async function requireAdminContext(request: Request, requestId: string): Promise<AuthContext | Response> {
  const logger = createRequestLogger("shared-auth", requestId);
  logger.debug("admin-context-start");

  const context = await requireAuthContext(request, requestId);
  if (context instanceof Response) {
    logger.warn("admin-context-auth-failed");
    return context;
  }

  logger.debug("admin-context-profile-lookup-start", {
    userId: context.userId,
  });
  const { data: profile, error } = await context.serviceClient
    .from("profiles")
    .select("role")
    .eq("id", context.userId)
    .limit(1)
    .maybeSingle<{ role: "user" | "admin" | "owner" }>();

  if (error) {
    logger.error("admin-context-profile-lookup-failed", {
      userId: context.userId,
      errorMessage: error.message,
      errorCode: error.code ?? null,
      errorDetails: error.details ?? null,
      errorHint: error.hint ?? null,
    });
    return problem({
      type: "https://postcast.app/problems/profile-query",
      title: "Profile query failed",
      status: 500,
      detail: error.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const isAdmin = profile?.role === "admin" || profile?.role === "owner";
  if (!isAdmin) {
    logger.warn("admin-context-forbidden", {
      userId: context.userId,
      resolvedRole: profile?.role ?? null,
    });
    return problem({
      type: "https://postcast.app/problems/admin-forbidden",
      title: "Admin access required",
      status: 403,
      detail: "Only admin and owner roles can perform this operation.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  logger.info("admin-context-ready", {
    userId: context.userId,
    role: profile?.role ?? null,
  });
  return context;
}

export async function requireOwnerContext(request: Request, requestId: string): Promise<AuthContext | Response> {
  const logger = createRequestLogger("shared-auth", requestId);
  logger.debug("owner-context-start");

  const context = await requireAuthContext(request, requestId);
  if (context instanceof Response) {
    logger.warn("owner-context-auth-failed");
    return context;
  }

  logger.debug("owner-context-profile-lookup-start", {
    userId: context.userId,
  });
  const { data: profile, error } = await context.serviceClient
    .from("profiles")
    .select("role")
    .eq("id", context.userId)
    .limit(1)
    .maybeSingle<{ role: "user" | "admin" | "owner" }>();

  if (error) {
    logger.error("owner-context-profile-lookup-failed", {
      userId: context.userId,
      errorMessage: error.message,
      errorCode: error.code ?? null,
      errorDetails: error.details ?? null,
      errorHint: error.hint ?? null,
    });
    return problem({
      type: "https://postcast.app/problems/profile-query",
      title: "Profile query failed",
      status: 500,
      detail: error.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  if (profile?.role !== "owner") {
    logger.warn("owner-context-forbidden", {
      userId: context.userId,
      resolvedRole: profile?.role ?? null,
    });
    const payload: ProblemDetails = {
      type: "https://postcast.app/problems/owner-action-required",
      title: "Owner role required",
      status: 403,
      detail: "This operation is restricted to owner role.",
      instance: `urn:postcast:req:${requestId}`,
    };
    return problem(payload);
  }

  logger.info("owner-context-ready", {
    userId: context.userId,
    role: profile.role,
  });
  return context;
}

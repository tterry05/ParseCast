export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  retryAfterSeconds?: number;
  code?: string;
  limitKind?: "quota" | "abuse";
  resetAt?: string;
  blockedUntil?: string;
}

export const corsHeaders: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers":
    "authorization, x-client-info, apikey, content-type, x-parsecast-anonymous-device-id",
};

export function handleCors(request: Request): Response | null {
  if (request.method !== "OPTIONS") {
    return null;
  }

  return new Response("ok", {
    headers: corsHeaders,
  });
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "content-type": "application/json",
      ...headers,
    },
  });
}

export function problem(payload: ProblemDetails): Response {
  const headers: Record<string, string> = {
    ...corsHeaders,
    "content-type": "application/problem+json",
  };

  if (typeof payload.retryAfterSeconds === "number") {
    headers["retry-after"] = payload.retryAfterSeconds.toString();
  }

  return new Response(JSON.stringify(payload), {
    status: payload.status,
    headers,
  });
}

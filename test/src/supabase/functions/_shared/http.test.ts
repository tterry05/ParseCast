import {
  buildCorsHeaders,
  corsHeaders,
  handleCors,
  json,
  problem,
  type ProblemDetails,
} from "../../../../../supabase/functions/_shared/http";

function parseHeaderValues(value: string | null): string[] {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

describe("supabase/functions/_shared/http helpers", () => {
  describe("handleCors", () => {
    it("returns a no-content response with wildcard CORS headers when no origin is provided", async () => {
      const response = handleCors(new Request("https://example.com", { method: "OPTIONS" }));

      expect(response).not.toBeNull();
      expect(response?.status).toBe(204);
      expect(await response?.text()).toBe("");
      expect(response?.headers.get("access-control-allow-origin")).toBe("*");
      expect(response?.headers.get("access-control-allow-credentials")).toBeNull();
      expect(response?.headers.get("access-control-allow-methods")).toBe("GET,POST,OPTIONS");
      expect(response?.headers.get("access-control-max-age")).toBe("86400");
      expect(response?.headers.get("access-control-expose-headers")).toBe("x-parsecast-request-id");
      expect(parseHeaderValues(response?.headers.get("vary") ?? null)).toEqual(
        expect.arrayContaining(["origin", "access-control-request-headers"])
      );
    });

    it("echoes allowed parsecast origin and credentials for browser preflight", () => {
      const response = handleCors(
        new Request("https://example.com", {
          method: "OPTIONS",
          headers: {
            origin: "https://www.parsecast.app",
            "access-control-request-headers": "authorization, x-admin-panel-header",
          },
        })
      );

      expect(response).not.toBeNull();
      expect(response?.status).toBe(204);
      expect(response?.headers.get("access-control-allow-origin")).toBe("https://www.parsecast.app");
      expect(response?.headers.get("access-control-allow-credentials")).toBe("true");

      const allowedHeaders = parseHeaderValues(response?.headers.get("access-control-allow-headers") ?? null);
      expect(allowedHeaders).toEqual(
        expect.arrayContaining(["authorization", "content-type", "x-admin-panel-header"])
      );
    });

    it("returns null for non-OPTIONS requests", () => {
      const response = handleCors(new Request("https://example.com", { method: "POST" }));

      expect(response).toBeNull();
    });
  });

  describe("json", () => {
    it("returns JSON with request-aware CORS and custom headers and respects status", async () => {
      const payload = { ok: true, count: 2 };
      const request = new Request("https://example.com", {
        headers: {
          origin: "https://www.parsecast.app",
        },
      });
      const response = json(payload, 201, { "x-parsecast-test": "yes" }, request);

      expect(response.status).toBe(201);
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(response.headers.get("x-parsecast-test")).toBe("yes");
      expect(response.headers.get("access-control-allow-origin")).toBe("https://www.parsecast.app");
      expect(response.headers.get("access-control-allow-credentials")).toBe("true");
      expect(await response.json()).toEqual(payload);
    });

    it("falls back to default shared CORS headers when no request is provided", () => {
      const response = json({ ok: true });
      Object.entries(corsHeaders).forEach(([header, value]) => {
        expect(response.headers.get(header)).toBe(value);
      });
    });
  });

  describe("problem", () => {
    it("returns RFC 7807 payload with retry-after while enforcing origin allow-list", async () => {
      const payload: ProblemDetails = {
        type: "https://parsecast.dev/problems/rate-limit",
        title: "Too Many Requests",
        status: 429,
        detail: "Daily free quota exceeded.",
        retryAfterSeconds: 60,
      };

      const response = problem(
        payload,
        new Request("https://example.com", {
          headers: {
            origin: "https://malicious.example",
          },
        })
      );

      expect(response.status).toBe(429);
      expect(response.headers.get("content-type")).toBe("application/problem+json");
      expect(response.headers.get("retry-after")).toBe("60");
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
      expect(response.headers.get("access-control-allow-credentials")).toBeNull();
      expect(await response.json()).toEqual(payload);
    });
  });

  describe("buildCorsHeaders", () => {
    it("allows localhost origins to keep local admin tools working", () => {
      const headers = buildCorsHeaders(
        new Request("https://example.com", {
          headers: {
            origin: "http://localhost:3000",
          },
        })
      );

      expect(headers["access-control-allow-origin"]).toBe("http://localhost:3000");
      expect(headers["access-control-allow-credentials"]).toBe("true");
    });
  });
});

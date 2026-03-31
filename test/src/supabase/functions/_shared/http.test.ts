import { corsHeaders, handleCors, json, problem, type ProblemDetails } from "../../../../../supabase/functions/_shared/http";

function expectCorsHeaders(response: Response): void {
  Object.entries(corsHeaders).forEach(([header, value]) => {
    expect(response.headers.get(header)).toBe(value);
  });
}

describe("supabase/functions/_shared/http helpers", () => {
  describe("handleCors", () => {
    it("returns an ok response with CORS headers for OPTIONS requests", async () => {
      const response = handleCors(new Request("https://example.com", { method: "OPTIONS" }));

      expect(response).not.toBeNull();
      expect(response?.status).toBe(200);
      expect(await response?.text()).toBe("ok");
      expectCorsHeaders(response as Response);
    });

    it("returns null for non-OPTIONS requests", () => {
      const response = handleCors(new Request("https://example.com", { method: "POST" }));

      expect(response).toBeNull();
    });
  });

  describe("json", () => {
    it("returns JSON with CORS and custom headers and respects status", async () => {
      const payload = { ok: true, count: 2 };
      const response = json(payload, 201, { "x-parsecast-test": "yes" });

      expect(response.status).toBe(201);
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(response.headers.get("x-parsecast-test")).toBe("yes");
      expectCorsHeaders(response);
      expect(await response.json()).toEqual(payload);
    });
  });

  describe("problem", () => {
    it("returns RFC 7807 payload with retry-after and preserved CORS headers", async () => {
      const payload: ProblemDetails = {
        type: "https://parsecast.dev/problems/rate-limit",
        title: "Too Many Requests",
        status: 429,
        detail: "Daily free quota exceeded.",
        retryAfterSeconds: 60,
      };

      const response = problem(payload);

      expect(response.status).toBe(429);
      expect(response.headers.get("content-type")).toBe("application/problem+json");
      expect(response.headers.get("retry-after")).toBe("60");
      expectCorsHeaders(response);
      expect(await response.json()).toEqual(payload);
    });
  });
});

import { ScreenState } from "@/src/components/ScreenState";
import { hashRedditCanonicalUrl } from "@/src/utils/hash";
import { normalizeRedditUrl } from "@/src/utils/reddit-url";
import { render, screen } from "@testing-library/react-native";
import React from "react";

describe("test harness smoke", () => {
  it("resolves alias imports and renders a component", () => {
    render(
      <ScreenState title="Harness ready" subtitle="Smoke">
        <></>
      </ScreenState>
    );

    expect(screen.getByText("Harness ready")).toBeTruthy();
  });

  it("uses expo-crypto mock for url hashing", async () => {
    const result = await hashRedditCanonicalUrl("https://www.reddit.com/comments/abc123/");

    expect(result.algorithm).toBe("SHA-256");
    expect(result.value).toContain("SHA-256:https://www.reddit.com/comments/abc123/");
  });

  it("parses reddit urls deterministically", () => {
    const parsed = normalizeRedditUrl("https://www.reddit.com/r/reactnative/comments/abc123/test/");

    expect(parsed.subreddit).toBe("r/reactnative");
    expect(parsed.postId).toBe("abc123");
  });
});

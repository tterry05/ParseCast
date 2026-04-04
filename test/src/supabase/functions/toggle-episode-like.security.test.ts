import fs from "node:fs";
import path from "node:path";

function readToggleEpisodeLikeSource(): string {
  const modulePath = path.resolve(__dirname, "../../../../supabase/functions/toggle-episode-like/index.ts");
  return fs.readFileSync(modulePath, "utf8");
}

describe("supabase/functions/toggle-episode-like safeguards", () => {
  it("requires authenticated non-anonymous sessions", () => {
    const source = readToggleEpisodeLikeSource();

    expect(source).toContain("if (authContext.isAnonymous)");
    expect(source).toContain("Sign in to like episodes.");
  });

  it("updates episode_likes and keeps episodes.like_count synchronized", () => {
    const source = readToggleEpisodeLikeSource();

    expect(source).toContain(".from(\"episode_likes\")");
    expect(source).toContain(".from(\"episodes\")");
    expect(source).toContain("like_count: normalizedLikeCount");
  });
});

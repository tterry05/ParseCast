import { supabase } from "@/src/services/supabase";
import { mapEpisodeRow } from "@/src/services/audio.service";
import type { Episode, EpisodeRow, UserLibraryRow } from "@/src/types";

function toEpisodeRow(value: unknown): EpisodeRow | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<EpisodeRow>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.reddit_url !== "string" ||
    typeof candidate.reddit_url_hash !== "string" ||
    typeof candidate.subreddit !== "string" ||
    typeof candidate.title !== "string" ||
    typeof candidate.audio_url !== "string" ||
    typeof candidate.audio_mime_type !== "string" ||
    typeof candidate.voice_id !== "string" ||
    typeof candidate.generation_model !== "string" ||
    typeof candidate.generation_prompt_version !== "string" ||
    typeof candidate.created_at !== "string"
  ) {
    return null;
  }

  return candidate as EpisodeRow;
}

export class LibraryService {
  async listSavedEpisodes(userId: string): Promise<Episode[]> {
    const { data, error } = await supabase
      .from("user_library")
      .select("saved_at, episodes(*)")
      .eq("user_id", userId)
      .order("saved_at", { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    if (!data) {
      return [];
    }

    const episodes: Episode[] = [];
    for (const row of data) {
      const nestedEpisode = Array.isArray(row.episodes) ? row.episodes[0] : row.episodes;
      const episode = toEpisodeRow(nestedEpisode);
      if (episode) {
        episodes.push(mapEpisodeRow(episode));
      }
    }

    return episodes;
  }

  async saveEpisode(userId: string, episodeId: string): Promise<void> {
    const { data: existingRecord, error: existingLookupError } = await supabase
      .from("user_library")
      .select("episode_id")
      .eq("user_id", userId)
      .eq("episode_id", episodeId)
      .limit(1)
      .maybeSingle<Pick<UserLibraryRow, "episode_id">>();

    if (existingLookupError) {
      throw new Error(existingLookupError.message);
    }

    if (existingRecord) {
      return;
    }

    // Check if user can add to library (enforces free tier limit)
    const { data: canAdd, error: checkError } = await supabase.rpc("can_add_to_library", {
      p_user_id: userId,
    });

    if (checkError) {
      throw new Error("Failed to check library limits");
    }

    if (!canAdd) {
      throw new Error("Library limit reached. Upgrade to Pro for unlimited saves.");
    }

    const { error } = await supabase.from("user_library").upsert(
      {
        user_id: userId,
        episode_id: episodeId,
      },
      {
        onConflict: "user_id,episode_id",
      }
    );

    if (error) {
      throw new Error(error.message);
    }
  }

  async removeEpisode(userId: string, episodeId: string): Promise<void> {
    const { error } = await supabase
      .from("user_library")
      .delete()
      .eq("user_id", userId)
      .eq("episode_id", episodeId);

    if (error) {
      throw new Error(error.message);
    }
  }
}

export const libraryService = new LibraryService();

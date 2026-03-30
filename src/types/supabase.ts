export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface ProfileRow {
  id: string;
  role: "user" | "admin" | "owner";
  plan_tier: "free" | "pro";
  daily_count: number;
  daily_limit: number;
  daily_chars_used: number;
  daily_char_limit: number;
  ad_reward_chars: number;
  ad_reward_counter: number;
  last_reset_at: string;
  ads_impression_count: number;
  interstitial_counter: number;
  library_item_count: number;
  total_downloads_bytes: number;
  preferred_voice: string | null;
  preferred_playback_speed: number | null;
  preferred_audio_quality: "standard" | "high" | "premium" | null;
  download_quota_bytes: number;
  created_at: string;
  updated_at: string;
}

export interface EpisodeRow {
  id: string;
  reddit_url: string;
  reddit_url_hash: string;
  subreddit: string;
  title: string;
  source_post_id: string | null;
  source_author: string | null;
  audio_url: string;
  audio_mime_type: string;
  duration_seconds: number | null;
  voice_id: string;
  generation_model: string;
  generation_prompt_version: string;
  content_fingerprint: string | null;
  cache_hit_count: number;
  created_at: string;
}

export interface UserLibraryRow {
  user_id: string;
  episode_id: string;
  saved_at: string;
}

export interface GenerationEventRow {
  id: string;
  user_id: string;
  reddit_url_hash: string;
  cache_result: "hit" | "miss";
  http_status: number;
  latency_ms: number;
  model_used: string | null;
  created_at: string;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Partial<ProfileRow> & Pick<ProfileRow, "id">;
        Update: Partial<ProfileRow>;
      };
      episodes: {
        Row: EpisodeRow;
        Insert: Omit<EpisodeRow, "id" | "created_at" | "cache_hit_count"> & Partial<Pick<EpisodeRow, "id" | "created_at" | "cache_hit_count">>;
        Update: Partial<EpisodeRow>;
      };
      user_library: {
        Row: UserLibraryRow;
        Insert: UserLibraryRow;
        Update: Partial<UserLibraryRow>;
      };
      generation_events: {
        Row: GenerationEventRow;
        Insert: Omit<GenerationEventRow, "id" | "created_at"> & Partial<Pick<GenerationEventRow, "id" | "created_at">>;
        Update: Partial<GenerationEventRow>;
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}


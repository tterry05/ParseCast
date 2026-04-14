export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface ProfileRow {
  id: string;
  role: string;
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
  preferred_voice: string | null;
  preferred_playback_speed: number | null;
  preferred_audio_quality: "standard" | "high" | "premium" | null;
  trial_generations_remaining: number;
  subscription_credits: number;
  credit_balance: number;
  is_premium: boolean;
  premium_expires_at: string | null;
  rewarded_grant_count: number;
  created_at: string;
  updated_at: string;
}

export interface UserQuotaRow {
  user_id: string;
  daily_chars_used: number;
  daily_char_limit: number;
  ad_reward_chars: number;
  ad_reward_counter: number;
  last_reset_at: string;
  trial_generations_remaining: number;
  subscription_credits: number;
  pro_generations_used: number;
  credit_balance: number;
  rewarded_grant_count: number;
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
  generation_mode: "narration" | "podcast";
  podcast_host_voice_id: string | null;
  podcast_guest_voice_id: string | null;
  generation_model: string;
  generation_prompt_version: string;
  content_fingerprint: string | null;
  contains_swearing: boolean;
  contains_nsfw: boolean;
  cache_hit_count: number;
  created_at: string;
}

export interface GenerationJobRow {
  id: string;
  actor_type: "user" | "anonymous";
  actor_key: string;
  user_id: string | null;
  anonymous_device_id: string | null;
  request_id: string;
  canonical_url: string;
  reddit_url_hash: string;
  requested_voice_id: string;
  generation_mode: "narration" | "podcast";
  podcast_host_voice_id: string | null;
  podcast_guest_voice_id: string | null;
  trigger_source: "home" | "search";
  status: "pending" | "in_progress" | "succeeded" | "failed";
  episode_id: string | null;
  error_message: string | null;
  retryable: boolean;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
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
      user_quotas: {
        Row: UserQuotaRow;
        Insert: Partial<UserQuotaRow> & Pick<UserQuotaRow, "user_id">;
        Update: Partial<UserQuotaRow>;
      };
      episodes: {
        Row: EpisodeRow;
        Insert: Omit<
          EpisodeRow,
          "id" | "created_at" | "cache_hit_count" | "generation_mode" | "podcast_host_voice_id" | "podcast_guest_voice_id"
        > &
          Partial<
            Pick<
              EpisodeRow,
              "id" | "created_at" | "cache_hit_count" | "generation_mode" | "podcast_host_voice_id" | "podcast_guest_voice_id"
            >
          >;
        Update: Partial<EpisodeRow>;
      };
      generation_jobs: {
        Row: GenerationJobRow;
        Insert: Omit<GenerationJobRow, "id" | "created_at" | "updated_at"> &
          Partial<Pick<GenerationJobRow, "id" | "created_at" | "updated_at">>;
        Update: Partial<GenerationJobRow>;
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


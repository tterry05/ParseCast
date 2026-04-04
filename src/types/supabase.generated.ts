export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      ad_reward_events: {
        Row: {
          actor_key: string
          actor_type: string
          ad_network: string | null
          ad_unit_id: string | null
          anonymous_device_id: string | null
          created_at: string
          id: string
          placement: string | null
          request_id: string
          reward_chars: number
          user_id: string | null
        }
        Insert: {
          actor_key: string
          actor_type: string
          ad_network?: string | null
          ad_unit_id?: string | null
          anonymous_device_id?: string | null
          created_at?: string
          id?: string
          placement?: string | null
          request_id: string
          reward_chars: number
          user_id?: string | null
        }
        Update: {
          actor_key?: string
          actor_type?: string
          ad_network?: string | null
          ad_unit_id?: string | null
          anonymous_device_id?: string | null
          created_at?: string
          id?: string
          placement?: string | null
          request_id?: string
          reward_chars?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ad_reward_events_anonymous_device_id_fkey"
            columns: ["anonymous_device_id"]
            isOneToOne: false
            referencedRelation: "anonymous_usage_counters"
            referencedColumns: ["device_id"]
          },
          {
            foreignKeyName: "ad_reward_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_allowlist: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          role: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          role: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_allowlist_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_allowlist_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_audit_log: {
        Row: {
          action: string
          actor_user_id: string
          created_at: string
          details: Json
          id: string
          target: string
        }
        Insert: {
          action: string
          actor_user_id: string
          created_at?: string
          details?: Json
          id?: string
          target: string
        }
        Update: {
          action?: string
          actor_user_id?: string
          created_at?: string
          details?: Json
          id?: string
          target?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_lockdown: {
        Row: {
          id: number
          is_enabled: boolean
          reason: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          is_enabled?: boolean
          reason?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          is_enabled?: boolean
          reason?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_lockdown_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      anonymous_character_usage_ledger: {
        Row: {
          ad_reward_chars: number
          allowed: boolean
          char_limit: number
          chars_used_today: number
          counted_as_usage: boolean
          created_at: string
          denial_reason: string | null
          device_id: string
          id: string
          input_chars: number
          is_cache_hit: boolean
          reddit_url_hash: string
          remaining: number
          request_id: string
          total_budget: number
        }
        Insert: {
          ad_reward_chars: number
          allowed: boolean
          char_limit: number
          chars_used_today: number
          counted_as_usage?: boolean
          created_at?: string
          denial_reason?: string | null
          device_id: string
          id?: string
          input_chars: number
          is_cache_hit?: boolean
          reddit_url_hash: string
          remaining: number
          request_id: string
          total_budget: number
        }
        Update: {
          ad_reward_chars?: number
          allowed?: boolean
          char_limit?: number
          chars_used_today?: number
          counted_as_usage?: boolean
          created_at?: string
          denial_reason?: string | null
          device_id?: string
          id?: string
          input_chars?: number
          is_cache_hit?: boolean
          reddit_url_hash?: string
          remaining?: number
          request_id?: string
          total_budget?: number
        }
        Relationships: [
          {
            foreignKeyName: "anonymous_character_usage_ledger_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "anonymous_usage_counters"
            referencedColumns: ["device_id"]
          },
        ]
      }
      anonymous_generation_events: {
        Row: {
          cache_provenance: string
          cache_result: string
          created_at: string
          device_id: string
          http_status: number
          id: string
          latency_ms: number
          model_used: string | null
          reddit_url_hash: string
          request_id: string | null
          storage_tier: string
        }
        Insert: {
          cache_provenance?: string
          cache_result: string
          created_at?: string
          device_id: string
          http_status: number
          id?: string
          latency_ms: number
          model_used?: string | null
          reddit_url_hash: string
          request_id?: string | null
          storage_tier?: string
        }
        Update: {
          cache_provenance?: string
          cache_result?: string
          created_at?: string
          device_id?: string
          http_status?: number
          id?: string
          latency_ms?: number
          model_used?: string | null
          reddit_url_hash?: string
          request_id?: string | null
          storage_tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "anonymous_generation_events_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "anonymous_usage_counters"
            referencedColumns: ["device_id"]
          },
        ]
      }
      anonymous_generation_usage_ledger: {
        Row: {
          allowed: boolean
          counted_as_usage: boolean
          created_at: string
          daily_limit: number
          denial_reason: string | null
          device_id: string
          id: string
          is_cache_hit: boolean
          reddit_url_hash: string
          remaining: number
          request_id: string
          used_today: number
        }
        Insert: {
          allowed: boolean
          counted_as_usage?: boolean
          created_at?: string
          daily_limit: number
          denial_reason?: string | null
          device_id: string
          id?: string
          is_cache_hit?: boolean
          reddit_url_hash: string
          remaining: number
          request_id: string
          used_today: number
        }
        Update: {
          allowed?: boolean
          counted_as_usage?: boolean
          created_at?: string
          daily_limit?: number
          denial_reason?: string | null
          device_id?: string
          id?: string
          is_cache_hit?: boolean
          reddit_url_hash?: string
          remaining?: number
          request_id?: string
          used_today?: number
        }
        Relationships: [
          {
            foreignKeyName: "anonymous_generation_usage_ledger_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "anonymous_usage_counters"
            referencedColumns: ["device_id"]
          },
        ]
      }
      anonymous_usage_counters: {
        Row: {
          ad_reward_chars: number
          ad_reward_counter: number
          created_at: string
          daily_char_limit: number
          daily_chars_used: number
          daily_count: number
          daily_limit: number
          device_id: string
          last_reset_at: string
          updated_at: string
        }
        Insert: {
          ad_reward_chars?: number
          ad_reward_counter?: number
          created_at?: string
          daily_char_limit?: number
          daily_chars_used?: number
          daily_count?: number
          daily_limit?: number
          device_id: string
          last_reset_at?: string
          updated_at?: string
        }
        Update: {
          ad_reward_chars?: number
          ad_reward_counter?: number
          created_at?: string
          daily_char_limit?: number
          daily_chars_used?: number
          daily_count?: number
          daily_limit?: number
          device_id?: string
          last_reset_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      curation_candidates: {
        Row: {
          created_at: string
          id: string
          reason: string | null
          reddit_url: string
          reddit_url_hash: string
          run_id: string
          score: number | null
          selected: boolean
          source_post_id: string | null
          subreddit: string | null
          title: string
        }
        Insert: {
          created_at?: string
          id?: string
          reason?: string | null
          reddit_url: string
          reddit_url_hash: string
          run_id: string
          score?: number | null
          selected?: boolean
          source_post_id?: string | null
          subreddit?: string | null
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string | null
          reddit_url?: string
          reddit_url_hash?: string
          run_id?: string
          score?: number | null
          selected?: boolean
          source_post_id?: string | null
          subreddit?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "curation_candidates_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "curation_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      curation_runs: {
        Row: {
          created_at: string
          diagnostics: Json
          dry_run: boolean
          failure_category: string | null
          finished_at: string | null
          id: string
          retry_count: number
          started_at: string
          status: string
          trigger_source: string
          triggered_by: string | null
        }
        Insert: {
          created_at?: string
          diagnostics?: Json
          dry_run?: boolean
          failure_category?: string | null
          finished_at?: string | null
          id?: string
          retry_count?: number
          started_at?: string
          status: string
          trigger_source?: string
          triggered_by?: string | null
        }
        Update: {
          created_at?: string
          diagnostics?: Json
          dry_run?: boolean
          failure_category?: string | null
          finished_at?: string | null
          id?: string
          retry_count?: number
          started_at?: string
          status?: string
          trigger_source?: string
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "curation_runs_triggered_by_fkey"
            columns: ["triggered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      curation_sources: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          source_type: string
          source_value: string
          updated_at: string
          weight: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          source_type: string
          source_value: string
          updated_at?: string
          weight?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          source_type?: string
          source_value?: string
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "curation_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      device_trials: {
        Row: {
          created_at: string
          device_id: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          device_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          device_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "device_trials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      downloaded_episodes: {
        Row: {
          downloaded_at: string
          episode_id: string
          file_size_bytes: number
          id: string
          last_accessed_at: string
          local_file_uri: string
          user_id: string
        }
        Insert: {
          downloaded_at?: string
          episode_id: string
          file_size_bytes: number
          id?: string
          last_accessed_at?: string
          local_file_uri: string
          user_id: string
        }
        Update: {
          downloaded_at?: string
          episode_id?: string
          file_size_bytes?: number
          id?: string
          last_accessed_at?: string
          local_file_uri?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "downloaded_episodes_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "downloaded_episodes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      episodes: {
        Row: {
          audio_mime_type: string
          audio_url: string
          cache_hit_count: number
          cache_provenance: string
          content_fingerprint: string | null
          created_at: string
          duration_seconds: number | null
          generation_mode: string
          generation_model: string
          generation_prompt_version: string
          id: string
          is_public: boolean
          last_accessed_at: string
          last_cache_hit_at: string | null
          like_count: number
          play_count: number
          podcast_guest_voice_id: string | null
          podcast_host_voice_id: string | null
          reddit_url: string
          reddit_url_hash: string
          source_author: string | null
          source_post_id: string | null
          storage_bucket: string
          storage_path: string | null
          storage_tier: string
          subreddit: string
          title: string
          user_id: string | null
          variant_generation_reason: string | null
          voice_id: string
        }
        Insert: {
          audio_mime_type?: string
          audio_url: string
          cache_hit_count?: number
          cache_provenance?: string
          content_fingerprint?: string | null
          created_at?: string
          duration_seconds?: number | null
          generation_mode?: string
          generation_model: string
          generation_prompt_version?: string
          id?: string
          is_public?: boolean
          last_accessed_at?: string
          last_cache_hit_at?: string | null
          like_count?: number
          play_count?: number
          podcast_guest_voice_id?: string | null
          podcast_host_voice_id?: string | null
          reddit_url: string
          reddit_url_hash: string
          source_author?: string | null
          source_post_id?: string | null
          storage_bucket?: string
          storage_path?: string | null
          storage_tier?: string
          subreddit: string
          title: string
          user_id?: string | null
          variant_generation_reason?: string | null
          voice_id?: string
        }
        Update: {
          audio_mime_type?: string
          audio_url?: string
          cache_hit_count?: number
          cache_provenance?: string
          content_fingerprint?: string | null
          created_at?: string
          duration_seconds?: number | null
          generation_mode?: string
          generation_model?: string
          generation_prompt_version?: string
          id?: string
          is_public?: boolean
          last_accessed_at?: string
          last_cache_hit_at?: string | null
          like_count?: number
          play_count?: number
          podcast_guest_voice_id?: string | null
          podcast_host_voice_id?: string | null
          reddit_url?: string
          reddit_url_hash?: string
          source_author?: string | null
          source_post_id?: string | null
          storage_bucket?: string
          storage_path?: string | null
          storage_tier?: string
          subreddit?: string
          title?: string
          user_id?: string | null
          variant_generation_reason?: string | null
          voice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "episodes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_character_usage_ledger: {
        Row: {
          ad_reward_chars: number
          allowed: boolean
          char_limit: number
          chars_used_today: number
          counted_as_usage: boolean
          created_at: string
          denial_reason: string | null
          id: string
          input_chars: number
          is_cache_hit: boolean
          reddit_url_hash: string
          remaining: number
          request_id: string
          total_budget: number
          user_id: string
        }
        Insert: {
          ad_reward_chars: number
          allowed: boolean
          char_limit: number
          chars_used_today: number
          counted_as_usage?: boolean
          created_at?: string
          denial_reason?: string | null
          id?: string
          input_chars: number
          is_cache_hit?: boolean
          reddit_url_hash: string
          remaining: number
          request_id: string
          total_budget: number
          user_id: string
        }
        Update: {
          ad_reward_chars?: number
          allowed?: boolean
          char_limit?: number
          chars_used_today?: number
          counted_as_usage?: boolean
          created_at?: string
          denial_reason?: string | null
          id?: string
          input_chars?: number
          is_cache_hit?: boolean
          reddit_url_hash?: string
          remaining?: number
          request_id?: string
          total_budget?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "generation_character_usage_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_events: {
        Row: {
          cache_provenance: string
          cache_result: string
          created_at: string
          credits_consumed: number
          episode_id: string | null
          estimated_cost_usd: number | null
          generation_type: string | null
          http_status: number
          id: string
          is_podcast_mode: boolean
          latency_ms: number
          model_used: string | null
          reddit_url_hash: string
          request_id: string | null
          storage_tier: string
          user_id: string
        }
        Insert: {
          cache_provenance?: string
          cache_result: string
          created_at?: string
          credits_consumed?: number
          episode_id?: string | null
          estimated_cost_usd?: number | null
          generation_type?: string | null
          http_status: number
          id?: string
          is_podcast_mode?: boolean
          latency_ms: number
          model_used?: string | null
          reddit_url_hash: string
          request_id?: string | null
          storage_tier?: string
          user_id: string
        }
        Update: {
          cache_provenance?: string
          cache_result?: string
          created_at?: string
          credits_consumed?: number
          episode_id?: string | null
          estimated_cost_usd?: number | null
          generation_type?: string | null
          http_status?: number
          id?: string
          is_podcast_mode?: boolean
          latency_ms?: number
          model_used?: string | null
          reddit_url_hash?: string
          request_id?: string | null
          storage_tier?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "generation_events_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generation_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_jobs: {
        Row: {
          actor_key: string
          actor_type: string
          anonymous_device_id: string | null
          canonical_url: string
          completed_at: string | null
          created_at: string
          episode_id: string | null
          error_message: string | null
          generation_mode: string
          id: string
          podcast_guest_voice_id: string | null
          podcast_host_voice_id: string | null
          reddit_url_hash: string
          request_id: string
          requested_voice_id: string
          retryable: boolean
          started_at: string | null
          status: string
          trigger_source: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          actor_key: string
          actor_type?: string
          anonymous_device_id?: string | null
          canonical_url: string
          completed_at?: string | null
          created_at?: string
          episode_id?: string | null
          error_message?: string | null
          generation_mode?: string
          id?: string
          podcast_guest_voice_id?: string | null
          podcast_host_voice_id?: string | null
          reddit_url_hash: string
          request_id: string
          requested_voice_id: string
          retryable?: boolean
          started_at?: string | null
          status?: string
          trigger_source?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          actor_key?: string
          actor_type?: string
          anonymous_device_id?: string | null
          canonical_url?: string
          completed_at?: string | null
          created_at?: string
          episode_id?: string | null
          error_message?: string | null
          generation_mode?: string
          id?: string
          podcast_guest_voice_id?: string | null
          podcast_host_voice_id?: string | null
          reddit_url_hash?: string
          request_id?: string
          requested_voice_id?: string
          retryable?: boolean
          started_at?: string | null
          status?: string
          trigger_source?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "generation_jobs_anonymous_device_id_fkey"
            columns: ["anonymous_device_id"]
            isOneToOne: false
            referencedRelation: "anonymous_usage_counters"
            referencedColumns: ["device_id"]
          },
          {
            foreignKeyName: "generation_jobs_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generation_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_usage_ledger: {
        Row: {
          allowed: boolean
          counted_as_usage: boolean
          created_at: string
          daily_limit: number
          denial_reason: string | null
          id: string
          is_cache_hit: boolean
          reddit_url_hash: string
          remaining: number
          request_id: string
          used_today: number
          user_id: string
        }
        Insert: {
          allowed: boolean
          counted_as_usage?: boolean
          created_at?: string
          daily_limit: number
          denial_reason?: string | null
          id?: string
          is_cache_hit?: boolean
          reddit_url_hash: string
          remaining: number
          request_id: string
          used_today: number
          user_id: string
        }
        Update: {
          allowed?: boolean
          counted_as_usage?: boolean
          created_at?: string
          daily_limit?: number
          denial_reason?: string | null
          id?: string
          is_cache_hit?: boolean
          reddit_url_hash?: string
          remaining?: number
          request_id?: string
          used_today?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "generation_usage_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hot_story_refresh_events: {
        Row: {
          created_at: string
          event_name: string
          id: string
          payload: Json
          run_id: string | null
        }
        Insert: {
          created_at?: string
          event_name: string
          id?: string
          payload?: Json
          run_id?: string | null
        }
        Update: {
          created_at?: string
          event_name?: string
          id?: string
          payload?: Json
          run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hot_story_refresh_events_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "curation_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      hot_story_refresh_state: {
        Row: {
          active_run_id: string | null
          created_at: string
          failure_streak: number
          fallback_collection_id: string | null
          id: number
          in_progress: boolean
          last_attempted_run_at: string | null
          last_successful_run_at: string | null
          lock_expires_at: string | null
          mode: string
          mode_updated_at: string
          reason_code: string | null
          reason_detail: string | null
          success_streak: number
          updated_at: string
        }
        Insert: {
          active_run_id?: string | null
          created_at?: string
          failure_streak?: number
          fallback_collection_id?: string | null
          id?: number
          in_progress?: boolean
          last_attempted_run_at?: string | null
          last_successful_run_at?: string | null
          lock_expires_at?: string | null
          mode?: string
          mode_updated_at?: string
          reason_code?: string | null
          reason_detail?: string | null
          success_streak?: number
          updated_at?: string
        }
        Update: {
          active_run_id?: string | null
          created_at?: string
          failure_streak?: number
          fallback_collection_id?: string | null
          id?: number
          in_progress?: boolean
          last_attempted_run_at?: string | null
          last_successful_run_at?: string | null
          lock_expires_at?: string | null
          mode?: string
          mode_updated_at?: string
          reason_code?: string | null
          reason_detail?: string | null
          success_streak?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hot_story_refresh_state_active_run_id_fkey"
            columns: ["active_run_id"]
            isOneToOne: false
            referencedRelation: "curation_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hot_story_refresh_state_fallback_collection_id_fkey"
            columns: ["fallback_collection_id"]
            isOneToOne: false
            referencedRelation: "weekly_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hot_story_refresh_state_fallback_collection_id_fkey"
            columns: ["fallback_collection_id"]
            isOneToOne: false
            referencedRelation: "weekly_hot_stories_current"
            referencedColumns: ["collection_id"]
          },
        ]
      }
      hot_story_refresh_transitions: {
        Row: {
          created_at: string
          id: string
          next_mode: string
          previous_mode: string
          reason_code: string | null
          reason_detail: string | null
          run_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          next_mode: string
          previous_mode: string
          reason_code?: string | null
          reason_detail?: string | null
          run_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          next_mode?: string
          previous_mode?: string
          reason_code?: string | null
          reason_detail?: string | null
          run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hot_story_refresh_transitions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "curation_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      listening_sessions: {
        Row: {
          completed: boolean
          duration_seconds: number
          episode_id: string
          id: string
          listened_at: string
          user_id: string
        }
        Insert: {
          completed?: boolean
          duration_seconds: number
          episode_id: string
          id?: string
          listened_at?: string
          user_id: string
        }
        Update: {
          completed?: boolean
          duration_seconds?: number
          episode_id?: string
          id?: string
          listened_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listening_sessions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listening_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      playback_ad_events: {
        Row: {
          actor_key: string
          actor_type: string
          ad_id: string | null
          anonymous_device_id: string | null
          created_at: string
          elapsed_ms: number | null
          episode_id: string | null
          event_name: string
          id: string
          reason: string | null
          request_id: string
          user_id: string | null
        }
        Insert: {
          actor_key: string
          actor_type: string
          ad_id?: string | null
          anonymous_device_id?: string | null
          created_at?: string
          elapsed_ms?: number | null
          episode_id?: string | null
          event_name: string
          id?: string
          reason?: string | null
          request_id: string
          user_id?: string | null
        }
        Update: {
          actor_key?: string
          actor_type?: string
          ad_id?: string | null
          anonymous_device_id?: string | null
          created_at?: string
          elapsed_ms?: number | null
          episode_id?: string | null
          event_name?: string
          id?: string
          reason?: string | null
          request_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "playback_ad_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      playlist_items: {
        Row: {
          added_at: string
          episode_id: string
          playlist_id: string
          position: number
        }
        Insert: {
          added_at?: string
          episode_id: string
          playlist_id: string
          position: number
        }
        Update: {
          added_at?: string
          episode_id?: string
          playlist_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "playlist_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_items_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      playlists: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "playlists_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          ad_reward_chars: number
          ad_reward_counter: number
          ads_impression_count: number
          created_at: string
          credit_balance: number
          daily_char_limit: number
          daily_chars_used: number
          daily_count: number
          daily_limit: number
          download_quota_bytes: number
          id: string
          interstitial_counter: number
          is_premium: boolean
          last_reset_at: string
          library_item_count: number
          plan_tier: string
          preferred_audio_quality: string | null
          preferred_playback_speed: number | null
          preferred_voice: string | null
          premium_expires_at: string | null
          role: string
          subscription_credits: number
          total_downloads_bytes: number
          trial_generations_remaining: number
          updated_at: string
        }
        Insert: {
          ad_reward_chars?: number
          ad_reward_counter?: number
          ads_impression_count?: number
          created_at?: string
          credit_balance?: number
          daily_char_limit?: number
          daily_chars_used?: number
          daily_count?: number
          daily_limit?: number
          download_quota_bytes?: number
          id: string
          interstitial_counter?: number
          is_premium?: boolean
          last_reset_at?: string
          library_item_count?: number
          plan_tier?: string
          preferred_audio_quality?: string | null
          preferred_playback_speed?: number | null
          preferred_voice?: string | null
          premium_expires_at?: string | null
          role?: string
          subscription_credits?: number
          total_downloads_bytes?: number
          trial_generations_remaining?: number
          updated_at?: string
        }
        Update: {
          ad_reward_chars?: number
          ad_reward_counter?: number
          ads_impression_count?: number
          created_at?: string
          credit_balance?: number
          daily_char_limit?: number
          daily_chars_used?: number
          daily_count?: number
          daily_limit?: number
          download_quota_bytes?: number
          id?: string
          interstitial_counter?: number
          is_premium?: boolean
          last_reset_at?: string
          library_item_count?: number
          plan_tier?: string
          preferred_audio_quality?: string | null
          preferred_playback_speed?: number | null
          preferred_voice?: string | null
          premium_expires_at?: string | null
          role?: string
          subscription_credits?: number
          total_downloads_bytes?: number
          trial_generations_remaining?: number
          updated_at?: string
        }
        Relationships: []
      }
      remote_config: {
        Row: {
          changed_by: string | null
          created_at: string
          description: string | null
          effective_at: string
          is_public: boolean
          key: string
          rollback_to: number | null
          updated_at: string
          value: Json
          version: number
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          description?: string | null
          effective_at?: string
          is_public?: boolean
          key: string
          rollback_to?: number | null
          updated_at?: string
          value: Json
          version?: number
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          description?: string | null
          effective_at?: string
          is_public?: boolean
          key?: string
          rollback_to?: number | null
          updated_at?: string
          value?: Json
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "remote_config_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rewarded_ad_grants: {
        Row: {
          ad_impression_id: string
          consumed: boolean
          granted_at: string
          id: string
          user_id: string
        }
        Insert: {
          ad_impression_id: string
          consumed?: boolean
          granted_at?: string
          id?: string
          user_id: string
        }
        Update: {
          ad_impression_id?: string
          consumed?: boolean
          granted_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rewarded_ad_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      search_abuse_blocks: {
        Row: {
          actor_key: string
          actor_type: string
          blocked_until: string
          created_at: string
          last_observed_count: number
          reason: string
          threshold: number
          updated_at: string
          window_seconds: number
        }
        Insert: {
          actor_key: string
          actor_type: string
          blocked_until: string
          created_at?: string
          last_observed_count?: number
          reason?: string
          threshold?: number
          updated_at?: string
          window_seconds?: number
        }
        Update: {
          actor_key?: string
          actor_type?: string
          blocked_until?: string
          created_at?: string
          last_observed_count?: number
          reason?: string
          threshold?: number
          updated_at?: string
          window_seconds?: number
        }
        Relationships: []
      }
      search_abuse_events: {
        Row: {
          actor_key: string
          actor_type: string
          blocked_until: string
          created_at: string
          id: string
          observed_count: number
          reason: string
          request_id: string | null
          threshold: number
          window_seconds: number
        }
        Insert: {
          actor_key: string
          actor_type: string
          blocked_until: string
          created_at?: string
          id?: string
          observed_count: number
          reason: string
          request_id?: string | null
          threshold: number
          window_seconds: number
        }
        Update: {
          actor_key?: string
          actor_type?: string
          blocked_until?: string
          created_at?: string
          id?: string
          observed_count?: number
          reason?: string
          request_id?: string | null
          threshold?: number
          window_seconds?: number
        }
        Relationships: []
      }
      search_request_events: {
        Row: {
          actor_key: string
          actor_type: string
          created_at: string
          id: string
          request_id: string
        }
        Insert: {
          actor_key: string
          actor_type: string
          created_at?: string
          id?: string
          request_id: string
        }
        Update: {
          actor_key?: string
          actor_type?: string
          created_at?: string
          id?: string
          request_id?: string
        }
        Relationships: []
      }
      search_usage_counters: {
        Row: {
          actor_key: string
          actor_type: string
          created_at: string
          daily_count: number
          daily_limit: number
          last_reset_at: string
          updated_at: string
        }
        Insert: {
          actor_key: string
          actor_type: string
          created_at?: string
          daily_count?: number
          daily_limit?: number
          last_reset_at?: string
          updated_at?: string
        }
        Update: {
          actor_key?: string
          actor_type?: string
          created_at?: string
          daily_count?: number
          daily_limit?: number
          last_reset_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      search_usage_ledger: {
        Row: {
          actor_key: string
          actor_type: string
          allowed: boolean
          created_at: string
          daily_limit: number
          denial_reason: string | null
          id: string
          query_hash: string
          remaining: number
          request_id: string
          sort_mode: string
          subreddit: string | null
          used_today: number
        }
        Insert: {
          actor_key: string
          actor_type: string
          allowed: boolean
          created_at?: string
          daily_limit: number
          denial_reason?: string | null
          id?: string
          query_hash: string
          remaining: number
          request_id: string
          sort_mode: string
          subreddit?: string | null
          used_today: number
        }
        Update: {
          actor_key?: string
          actor_type?: string
          allowed?: boolean
          created_at?: string
          daily_limit?: number
          denial_reason?: string | null
          id?: string
          query_hash?: string
          remaining?: number
          request_id?: string
          sort_mode?: string
          subreddit?: string | null
          used_today?: number
        }
        Relationships: []
      }
      story_intake_requests: {
        Row: {
          created_at: string
          id: string
          input_text: string
          input_type: string
          resolution_notes: string | null
          resolved_reddit_url: string | null
          resolved_reddit_url_hash: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          input_text: string
          input_type: string
          resolution_notes?: string | null
          resolved_reddit_url?: string | null
          resolved_reddit_url_hash?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          input_text?: string
          input_type?: string
          resolution_notes?: string | null
          resolved_reddit_url?: string | null
          resolved_reddit_url_hash?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_intake_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_library: {
        Row: {
          episode_id: string
          saved_at: string
          user_id: string
        }
        Insert: {
          episode_id: string
          saved_at?: string
          user_id: string
        }
        Update: {
          episode_id?: string
          saved_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_library_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_library_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_collection_picks: {
        Row: {
          candidate_id: string | null
          collection_id: string
          created_at: string
          episode_id: string | null
          rank: number
          reason: string
          subreddit: string
          title: string
        }
        Insert: {
          candidate_id?: string | null
          collection_id: string
          created_at?: string
          episode_id?: string | null
          rank: number
          reason: string
          subreddit: string
          title: string
        }
        Update: {
          candidate_id?: string | null
          collection_id?: string
          created_at?: string
          episode_id?: string | null
          rank?: number
          reason?: string
          subreddit?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_collection_picks_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "curation_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_collection_picks_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "weekly_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_collection_picks_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "weekly_hot_stories_current"
            referencedColumns: ["collection_id"]
          },
          {
            foreignKeyName: "weekly_collection_picks_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_collections: {
        Row: {
          created_at: string
          created_by: string | null
          generated_at: string
          id: string
          publish_mode: string
          published_at: string | null
          source_run_id: string | null
          status: string
          updated_at: string
          week_start_date: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          generated_at?: string
          id?: string
          publish_mode?: string
          published_at?: string | null
          source_run_id?: string | null
          status: string
          updated_at?: string
          week_start_date: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          generated_at?: string
          id?: string
          publish_mode?: string
          published_at?: string | null
          source_run_id?: string | null
          status?: string
          updated_at?: string
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_collections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_collections_source_run_id_fkey"
            columns: ["source_run_id"]
            isOneToOne: false
            referencedRelation: "curation_runs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      weekly_hot_stories_current: {
        Row: {
          audio_url: string | null
          collection_id: string | null
          duration_seconds: number | null
          generated_at: string | null
          item_id: string | null
          published_at: string | null
          rank: number | null
          reason: string | null
          reddit_url: string | null
          subreddit: string | null
          title: string | null
          voice_id: string | null
          week_start_date: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _configured_generation_char_limit: {
        Args: { p_plan_tier: string }
        Returns: number
      }
      can_add_to_library: { Args: { p_user_id: string }; Returns: boolean }
      can_download_episode: {
        Args: { p_file_size_bytes: number; p_user_id: string }
        Returns: boolean
      }
      check_search_abuse: {
        Args: {
          p_actor_key: string
          p_actor_type: string
          p_request_id: string
        }
        Returns: {
          allowed: boolean
          blocked_until: string
          denial_reason: string
          observed_count: number
          threshold: number
          window_seconds: number
        }[]
      }
      get_anonymous_generation_char_quota: {
        Args: { p_device_id: string }
        Returns: {
          ad_reward_chars: number
          char_limit: number
          chars_used_today: number
          remaining: number
          reset_at: string
          total_budget: number
        }[]
      }
      get_anonymous_generation_quota: {
        Args: { p_device_id: string }
        Returns: {
          daily_limit: number
          remaining: number
          reset_at: string
          used_today: number
        }[]
      }
      get_generation_char_quota: {
        Args: { p_user_id: string }
        Returns: {
          ad_reward_chars: number
          char_limit: number
          chars_used_today: number
          remaining: number
          reset_at: string
          total_budget: number
        }[]
      }
      get_listening_stats: {
        Args: { p_days?: number; p_user_id: string }
        Returns: {
          avg_duration_minutes: number
          completed_episodes: number
          total_episodes: number
          total_minutes: number
        }[]
      }
      get_search_quota: {
        Args: {
          p_actor_key: string
          p_actor_type: string
          p_plan_tier?: string
        }
        Returns: {
          daily_limit: number
          remaining: number
          reset_at: string
          used_today: number
        }[]
      }
      hot_stories_refresh_run: {
        Args: {
          p_dry_run?: boolean
          p_force?: boolean
          p_requested_by?: string
          p_trigger_source?: string
        }
        Returns: {
          last_successful_run_at: string
          mode: string
          picks_published: number
          reason: string
          run_id: string
          skipped: boolean
          status: string
        }[]
      }
      hot_stories_scheduler_tick: { Args: never; Returns: undefined }
      is_admin_user: { Args: never; Returns: boolean }
      is_owner_user: { Args: never; Returns: boolean }
      reserve_anonymous_generation_char_quota: {
        Args: {
          p_device_id: string
          p_input_chars: number
          p_is_cache_hit: boolean
          p_reddit_url_hash: string
          p_request_id: string
        }
        Returns: {
          ad_reward_chars: number
          allowed: boolean
          char_limit: number
          chars_used_today: number
          counted_as_usage: boolean
          denial_reason: string
          remaining: number
          reset_at: string
          total_budget: number
        }[]
      }
      reserve_anonymous_generation_quota: {
        Args: {
          p_device_id: string
          p_is_cache_hit: boolean
          p_reddit_url_hash: string
          p_request_id: string
        }
        Returns: {
          allowed: boolean
          counted_as_usage: boolean
          daily_limit: number
          denial_reason: string
          remaining: number
          reset_at: string
          used_today: number
        }[]
      }
      reserve_generation_char_quota: {
        Args: {
          p_input_chars: number
          p_is_cache_hit: boolean
          p_reddit_url_hash: string
          p_request_id: string
          p_user_id: string
        }
        Returns: {
          ad_reward_chars: number
          allowed: boolean
          char_limit: number
          chars_used_today: number
          counted_as_usage: boolean
          denial_reason: string
          remaining: number
          reset_at: string
          total_budget: number
        }[]
      }
      reserve_generation_quota: {
        Args: {
          p_is_cache_hit: boolean
          p_reddit_url_hash: string
          p_request_id: string
          p_user_id: string
        }
        Returns: {
          allowed: boolean
          counted_as_usage: boolean
          daily_limit: number
          denial_reason: string
          remaining: number
          reset_at: string
          used_today: number
        }[]
      }
      reserve_search_quota: {
        Args: {
          p_actor_key: string
          p_actor_type: string
          p_plan_tier: string
          p_query_hash: string
          p_request_id: string
          p_sort_mode: string
          p_subreddit: string
        }
        Returns: {
          allowed: boolean
          daily_limit: number
          denial_reason: string
          remaining: number
          reset_at: string
          used_today: number
        }[]
      }
      resolve_search_daily_limit: {
        Args: { p_plan_tier: string }
        Returns: number
      }
      reward_generation_char_quota: {
        Args: {
          p_actor_type: string
          p_ad_network?: string
          p_ad_unit_id?: string
          p_device_id: string
          p_placement?: string
          p_request_id: string
          p_reward_chars: number
          p_user_id: string
        }
        Returns: {
          ad_reward_chars: number
          char_limit: number
          chars_used_today: number
          remaining: number
          reset_at: string
          reward_applied: boolean
          total_budget: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  storage: {
    Tables: {
      buckets: {
        Row: {
          allowed_mime_types: string[] | null
          avif_autodetection: boolean | null
          created_at: string | null
          file_size_limit: number | null
          id: string
          name: string
          owner: string | null
          owner_id: string | null
          public: boolean | null
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string | null
        }
        Insert: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id: string
          name: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
        }
        Update: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id?: string
          name?: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
        }
        Relationships: []
      }
      buckets_analytics: {
        Row: {
          created_at: string
          deleted_at: string | null
          format: string
          id: string
          name: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      buckets_vectors: {
        Row: {
          created_at: string
          id: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      migrations: {
        Row: {
          executed_at: string | null
          hash: string
          id: number
          name: string
        }
        Insert: {
          executed_at?: string | null
          hash: string
          id: number
          name: string
        }
        Update: {
          executed_at?: string | null
          hash?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      objects: {
        Row: {
          bucket_id: string | null
          created_at: string | null
          id: string
          last_accessed_at: string | null
          metadata: Json | null
          name: string | null
          owner: string | null
          owner_id: string | null
          path_tokens: string[] | null
          updated_at: string | null
          user_metadata: Json | null
          version: string | null
        }
        Insert: {
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Update: {
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "objects_bucketId_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads: {
        Row: {
          bucket_id: string
          created_at: string
          id: string
          in_progress_size: number
          key: string
          owner_id: string | null
          upload_signature: string
          user_metadata: Json | null
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          id: string
          in_progress_size?: number
          key: string
          owner_id?: string | null
          upload_signature: string
          user_metadata?: Json | null
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          id?: string
          in_progress_size?: number
          key?: string
          owner_id?: string | null
          upload_signature?: string
          user_metadata?: Json | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads_parts: {
        Row: {
          bucket_id: string
          created_at: string
          etag: string
          id: string
          key: string
          owner_id: string | null
          part_number: number
          size: number
          upload_id: string
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          etag: string
          id?: string
          key: string
          owner_id?: string | null
          part_number: number
          size?: number
          upload_id: string
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          etag?: string
          id?: string
          key?: string
          owner_id?: string | null
          part_number?: number
          size?: number
          upload_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_parts_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "s3_multipart_uploads_parts_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "s3_multipart_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      vector_indexes: {
        Row: {
          bucket_id: string
          created_at: string
          data_type: string
          dimension: number
          distance_metric: string
          id: string
          metadata_configuration: Json | null
          name: string
          updated_at: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          data_type: string
          dimension: number
          distance_metric: string
          id?: string
          metadata_configuration?: Json | null
          name: string
          updated_at?: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          data_type?: string
          dimension?: number
          distance_metric?: string
          id?: string
          metadata_configuration?: Json | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vector_indexes_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets_vectors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_insert_object: {
        Args: { bucketid: string; metadata: Json; name: string; owner: string }
        Returns: undefined
      }
      extension: { Args: { name: string }; Returns: string }
      filename: { Args: { name: string }; Returns: string }
      foldername: { Args: { name: string }; Returns: string[] }
      get_common_prefix: {
        Args: { p_delimiter: string; p_key: string; p_prefix: string }
        Returns: string
      }
      get_size_by_bucket: {
        Args: never
        Returns: {
          bucket_id: string
          size: number
        }[]
      }
      list_multipart_uploads_with_delimiter: {
        Args: {
          bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_key_token?: string
          next_upload_token?: string
          prefix_param: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
        }[]
      }
      list_objects_with_delimiter: {
        Args: {
          _bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_token?: string
          prefix_param: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          created_at: string
          id: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      operation: { Args: never; Returns: string }
      search: {
        Args: {
          bucketname: string
          levels?: number
          limits?: number
          offsets?: number
          prefix: string
          search?: string
          sortcolumn?: string
          sortorder?: string
        }
        Returns: {
          created_at: string
          id: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      search_by_timestamp: {
        Args: {
          p_bucket_id: string
          p_level: number
          p_limit: number
          p_prefix: string
          p_sort_column: string
          p_sort_column_after: string
          p_sort_order: string
          p_start_after: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      search_v2: {
        Args: {
          bucket_name: string
          levels?: number
          limits?: number
          prefix: string
          sort_column?: string
          sort_column_after?: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
    }
    Enums: {
      buckettype: "STANDARD" | "ANALYTICS" | "VECTOR"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
  storage: {
    Enums: {
      buckettype: ["STANDARD", "ANALYTICS", "VECTOR"],
    },
  },
} as const

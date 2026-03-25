export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4";
  };
  public: {
    Tables: {
      admin_allowlist: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          role: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          role: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          role?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_allowlist_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "admin_allowlist_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_audit_log: {
        Row: {
          action: string;
          actor_user_id: string;
          created_at: string;
          details: Json;
          id: string;
          target: string;
        };
        Insert: {
          action: string;
          actor_user_id: string;
          created_at?: string;
          details?: Json;
          id?: string;
          target: string;
        };
        Update: {
          action?: string;
          actor_user_id?: string;
          created_at?: string;
          details?: Json;
          id?: string;
          target?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_actor_user_id_fkey";
            columns: ["actor_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_lockdown: {
        Row: {
          id: number;
          is_enabled: boolean;
          reason: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: number;
          is_enabled?: boolean;
          reason?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: number;
          is_enabled?: boolean;
          reason?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "admin_lockdown_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      curation_candidates: {
        Row: {
          created_at: string;
          id: string;
          reason: string | null;
          reddit_url: string;
          reddit_url_hash: string;
          run_id: string;
          score: number | null;
          selected: boolean;
          source_post_id: string | null;
          subreddit: string | null;
          title: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          reason?: string | null;
          reddit_url: string;
          reddit_url_hash: string;
          run_id: string;
          score?: number | null;
          selected?: boolean;
          source_post_id?: string | null;
          subreddit?: string | null;
          title: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          reason?: string | null;
          reddit_url?: string;
          reddit_url_hash?: string;
          run_id?: string;
          score?: number | null;
          selected?: boolean;
          source_post_id?: string | null;
          subreddit?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "curation_candidates_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "curation_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      curation_runs: {
        Row: {
          created_at: string;
          diagnostics: Json;
          dry_run: boolean;
          finished_at: string | null;
          id: string;
          started_at: string;
          status: string;
          triggered_by: string | null;
        };
        Insert: {
          created_at?: string;
          diagnostics?: Json;
          dry_run?: boolean;
          finished_at?: string | null;
          id?: string;
          started_at?: string;
          status: string;
          triggered_by?: string | null;
        };
        Update: {
          created_at?: string;
          diagnostics?: Json;
          dry_run?: boolean;
          finished_at?: string | null;
          id?: string;
          started_at?: string;
          status?: string;
          triggered_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "curation_runs_triggered_by_fkey";
            columns: ["triggered_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      curation_sources: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          source_type: string;
          source_value: string;
          updated_at: string;
          weight: number;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          source_type: string;
          source_value: string;
          updated_at?: string;
          weight?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          source_type?: string;
          source_value?: string;
          updated_at?: string;
          weight?: number;
        };
        Relationships: [
          {
            foreignKeyName: "curation_sources_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      downloaded_episodes: {
        Row: {
          downloaded_at: string;
          episode_id: string;
          file_size_bytes: number;
          id: string;
          last_accessed_at: string;
          local_file_uri: string;
          user_id: string;
        };
        Insert: {
          downloaded_at?: string;
          episode_id: string;
          file_size_bytes: number;
          id?: string;
          last_accessed_at?: string;
          local_file_uri: string;
          user_id: string;
        };
        Update: {
          downloaded_at?: string;
          episode_id?: string;
          file_size_bytes?: number;
          id?: string;
          last_accessed_at?: string;
          local_file_uri?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "downloaded_episodes_episode_id_fkey";
            columns: ["episode_id"];
            isOneToOne: false;
            referencedRelation: "episodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "downloaded_episodes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      episodes: {
        Row: {
          audio_mime_type: string;
          audio_url: string;
          cache_hit_count: number;
          content_fingerprint: string | null;
          created_at: string;
          duration_seconds: number | null;
          generation_model: string;
          generation_prompt_version: string;
          id: string;
          reddit_url: string;
          reddit_url_hash: string;
          source_author: string | null;
          source_post_id: string | null;
          subreddit: string;
          title: string;
          voice_id: string;
        };
        Insert: {
          audio_mime_type?: string;
          audio_url: string;
          cache_hit_count?: number;
          content_fingerprint?: string | null;
          created_at?: string;
          duration_seconds?: number | null;
          generation_model: string;
          generation_prompt_version?: string;
          id?: string;
          reddit_url: string;
          reddit_url_hash: string;
          source_author?: string | null;
          source_post_id?: string | null;
          subreddit: string;
          title: string;
          voice_id?: string;
        };
        Update: {
          audio_mime_type?: string;
          audio_url?: string;
          cache_hit_count?: number;
          content_fingerprint?: string | null;
          created_at?: string;
          duration_seconds?: number | null;
          generation_model?: string;
          generation_prompt_version?: string;
          id?: string;
          reddit_url?: string;
          reddit_url_hash?: string;
          source_author?: string | null;
          source_post_id?: string | null;
          subreddit?: string;
          title?: string;
          voice_id?: string;
        };
        Relationships: [];
      };
      feature_flags: {
        Row: {
          changed_by: string | null;
          created_at: string;
          description: string | null;
          enabled: boolean;
          is_public: boolean;
          key: string;
          updated_at: string;
        };
        Insert: {
          changed_by?: string | null;
          created_at?: string;
          description?: string | null;
          enabled?: boolean;
          is_public?: boolean;
          key: string;
          updated_at?: string;
        };
        Update: {
          changed_by?: string | null;
          created_at?: string;
          description?: string | null;
          enabled?: boolean;
          is_public?: boolean;
          key?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feature_flags_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      generation_events: {
        Row: {
          cache_result: string;
          created_at: string;
          http_status: number;
          id: string;
          latency_ms: number;
          model_used: string | null;
          reddit_url_hash: string;
          request_id: string | null;
          user_id: string;
        };
        Insert: {
          cache_result: string;
          created_at?: string;
          http_status: number;
          id?: string;
          latency_ms: number;
          model_used?: string | null;
          reddit_url_hash: string;
          request_id?: string | null;
          user_id: string;
        };
        Update: {
          cache_result?: string;
          created_at?: string;
          http_status?: number;
          id?: string;
          latency_ms?: number;
          model_used?: string | null;
          reddit_url_hash?: string;
          request_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "generation_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      generation_usage_ledger: {
        Row: {
          allowed: boolean;
          counted_as_usage: boolean;
          created_at: string;
          daily_limit: number;
          denial_reason: string | null;
          id: string;
          is_cache_hit: boolean;
          reddit_url_hash: string;
          remaining: number;
          request_id: string;
          used_today: number;
          user_id: string;
        };
        Insert: {
          allowed: boolean;
          counted_as_usage?: boolean;
          created_at?: string;
          daily_limit: number;
          denial_reason?: string | null;
          id?: string;
          is_cache_hit?: boolean;
          reddit_url_hash: string;
          remaining: number;
          request_id: string;
          used_today: number;
          user_id: string;
        };
        Update: {
          allowed?: boolean;
          counted_as_usage?: boolean;
          created_at?: string;
          daily_limit?: number;
          denial_reason?: string | null;
          id?: string;
          is_cache_hit?: boolean;
          reddit_url_hash?: string;
          remaining?: number;
          request_id?: string;
          used_today?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "generation_usage_ledger_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      listening_sessions: {
        Row: {
          completed: boolean;
          duration_seconds: number;
          episode_id: string;
          id: string;
          listened_at: string;
          user_id: string;
        };
        Insert: {
          completed?: boolean;
          duration_seconds: number;
          episode_id: string;
          id?: string;
          listened_at?: string;
          user_id: string;
        };
        Update: {
          completed?: boolean;
          duration_seconds?: number;
          episode_id?: string;
          id?: string;
          listened_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "listening_sessions_episode_id_fkey";
            columns: ["episode_id"];
            isOneToOne: false;
            referencedRelation: "episodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "listening_sessions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      playlist_items: {
        Row: {
          added_at: string;
          episode_id: string;
          playlist_id: string;
          position: number;
        };
        Insert: {
          added_at?: string;
          episode_id: string;
          playlist_id: string;
          position: number;
        };
        Update: {
          added_at?: string;
          episode_id?: string;
          playlist_id?: string;
          position?: number;
        };
        Relationships: [
          {
            foreignKeyName: "playlist_items_episode_id_fkey";
            columns: ["episode_id"];
            isOneToOne: false;
            referencedRelation: "episodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "playlist_items_playlist_id_fkey";
            columns: ["playlist_id"];
            isOneToOne: false;
            referencedRelation: "playlists";
            referencedColumns: ["id"];
          },
        ];
      };
      playlists: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_system: boolean;
          name: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_system?: boolean;
          name: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_system?: boolean;
          name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "playlists_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          ads_impression_count: number;
          created_at: string;
          daily_count: number;
          daily_limit: number;
          download_quota_bytes: number;
          id: string;
          interstitial_counter: number;
          last_reset_at: string;
          library_item_count: number;
          plan_tier: string;
          preferred_audio_quality: string | null;
          preferred_playback_speed: number | null;
          preferred_voice: string | null;
          role: string;
          total_downloads_bytes: number;
          updated_at: string;
        };
        Insert: {
          ads_impression_count?: number;
          created_at?: string;
          daily_count?: number;
          daily_limit?: number;
          download_quota_bytes?: number;
          id: string;
          interstitial_counter?: number;
          last_reset_at?: string;
          library_item_count?: number;
          plan_tier?: string;
          preferred_audio_quality?: string | null;
          preferred_playback_speed?: number | null;
          preferred_voice?: string | null;
          role?: string;
          total_downloads_bytes?: number;
          updated_at?: string;
        };
        Update: {
          ads_impression_count?: number;
          created_at?: string;
          daily_count?: number;
          daily_limit?: number;
          download_quota_bytes?: number;
          id?: string;
          interstitial_counter?: number;
          last_reset_at?: string;
          library_item_count?: number;
          plan_tier?: string;
          preferred_audio_quality?: string | null;
          preferred_playback_speed?: number | null;
          preferred_voice?: string | null;
          role?: string;
          total_downloads_bytes?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      remote_config: {
        Row: {
          changed_by: string | null;
          created_at: string;
          description: string | null;
          effective_at: string;
          is_public: boolean;
          key: string;
          rollback_to: number | null;
          updated_at: string;
          value: Json;
          version: number;
        };
        Insert: {
          changed_by?: string | null;
          created_at?: string;
          description?: string | null;
          effective_at?: string;
          is_public?: boolean;
          key: string;
          rollback_to?: number | null;
          updated_at?: string;
          value: Json;
          version?: number;
        };
        Update: {
          changed_by?: string | null;
          created_at?: string;
          description?: string | null;
          effective_at?: string;
          is_public?: boolean;
          key?: string;
          rollback_to?: number | null;
          updated_at?: string;
          value?: Json;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "remote_config_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      story_intake_requests: {
        Row: {
          created_at: string;
          id: string;
          input_text: string;
          input_type: string;
          resolution_notes: string | null;
          resolved_reddit_url: string | null;
          resolved_reddit_url_hash: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          input_text: string;
          input_type: string;
          resolution_notes?: string | null;
          resolved_reddit_url?: string | null;
          resolved_reddit_url_hash?: string | null;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          input_text?: string;
          input_type?: string;
          resolution_notes?: string | null;
          resolved_reddit_url?: string | null;
          resolved_reddit_url_hash?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "story_intake_requests_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_library: {
        Row: {
          episode_id: string;
          saved_at: string;
          user_id: string;
        };
        Insert: {
          episode_id: string;
          saved_at?: string;
          user_id: string;
        };
        Update: {
          episode_id?: string;
          saved_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_library_episode_id_fkey";
            columns: ["episode_id"];
            isOneToOne: false;
            referencedRelation: "episodes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_library_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      weekly_collection_picks: {
        Row: {
          candidate_id: string | null;
          collection_id: string;
          created_at: string;
          episode_id: string | null;
          rank: number;
          reason: string;
          subreddit: string;
          title: string;
        };
        Insert: {
          candidate_id?: string | null;
          collection_id: string;
          created_at?: string;
          episode_id?: string | null;
          rank: number;
          reason: string;
          subreddit: string;
          title: string;
        };
        Update: {
          candidate_id?: string | null;
          collection_id?: string;
          created_at?: string;
          episode_id?: string | null;
          rank?: number;
          reason?: string;
          subreddit?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "weekly_collection_picks_candidate_id_fkey";
            columns: ["candidate_id"];
            isOneToOne: false;
            referencedRelation: "curation_candidates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "weekly_collection_picks_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "weekly_collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "weekly_collection_picks_episode_id_fkey";
            columns: ["episode_id"];
            isOneToOne: false;
            referencedRelation: "episodes";
            referencedColumns: ["id"];
          },
        ];
      };
      weekly_collections: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          published_at: string | null;
          status: string;
          updated_at: string;
          week_start_date: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          status: string;
          updated_at?: string;
          week_start_date: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          status?: string;
          updated_at?: string;
          week_start_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: "weekly_collections_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      weekly_hot_stories_current: {
        Row: {
          audio_url: string | null;
          duration_seconds: number | null;
          item_id: string | null;
          rank: number | null;
          reason: string | null;
          subreddit: string | null;
          title: string | null;
          voice_id: string | null;
          week_start_date: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      can_add_to_library: { Args: { p_user_id: string }; Returns: boolean };
      can_download_episode: {
        Args: { p_file_size_bytes: number; p_user_id: string };
        Returns: boolean;
      };
      get_listening_stats: {
        Args: { p_days?: number; p_user_id: string };
        Returns: {
          avg_duration_minutes: number;
          completed_episodes: number;
          total_episodes: number;
          total_minutes: number;
        }[];
      };
      is_admin_user: { Args: never; Returns: boolean };
      is_owner_user: { Args: never; Returns: boolean };
      reserve_generation_quota: {
        Args: {
          p_is_cache_hit: boolean;
          p_reddit_url_hash: string;
          p_request_id: string;
          p_user_id: string;
        };
        Returns: {
          allowed: boolean;
          counted_as_usage: boolean;
          daily_limit: number;
          denial_reason: string;
          remaining: number;
          reset_at: string;
          used_today: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;

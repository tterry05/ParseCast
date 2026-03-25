# ThreadCast Premium Features Implementation Guide

## Overview
This document describes the premium features available to Pro tier subscribers, including downloads, playlists, advanced audio features, and library management enhancements.

## Free vs Pro Tier Comparison

### Free Tier
- **Daily Quota**: 50 podcast generations per day
- **Library**: Maximum 10 saved episodes
- **Ads**: Interstitial ads every 3rd generation
- **Voices**: Standard voice only (Puck)
- **Downloads**: Not available
- **Playlists**: Not available
- **Content Length**: Up to 10,000 characters
- **Features**: Basic playback, streaming only

### Pro Tier (`pro_access` entitlement)
- **Daily Quota**: Unlimited podcast generations
- **Library**: Unlimited saved episodes
- **Ads**: Ad-free experience
- **Voices**: Access to 5+ premium voices (Puck, Charon, Kore, Fenrir, Aoede)
- **Downloads**: Offline playback with 5GB storage quota
- **Playlists**: Create custom playlists and collections
- **Content Length**: Up to 50,000 characters
- **Features**: Priority generation queue, advanced audio controls, listening analytics

## Premium Features Detailed

### 1. Offline Downloads & Playback

**Purpose**: Allow Pro users to download episodes for offline listening.

**Implementation**:
- Service: `src/services/downloads/download.service.ts`
- Storage: Local device storage via `expo-file-system`
- Database: `downloaded_episodes` table tracks download state
- Quota: 5GB default (configurable via `pro_download_quota_gb` in remote_config)

**Key Functions**:
```typescript
downloadService.downloadEpisode(episode: Episode): Promise<void>
downloadService.deleteDownload(episodeId: string): Promise<void>
downloadService.isDownloaded(episodeId: string): boolean
downloadService.getStorageQuota(): Promise<StorageQuota>
downloadService.cleanupOldDownloads(targetBytes: number): Promise<number>
```

**Entitlement Check**:
- Downloads require `plan_tier = 'pro'` in profiles table
- Function `can_download_episode(user_id, file_size)` validates eligibility
- Client checks via `downloadService.canDownload()`

**Storage Management**:
- Automatic triggers maintain `total_downloads_bytes` in profiles table
- LRU cleanup available via `cleanupOldDownloads()` to free space
- Files stored in `${FileSystem.documentDirectory}downloads/`

### 2. Custom Playlists

**Purpose**: Pro users can organize episodes into custom collections.

**Implementation**:
- Service: `src/services/downloads/playlist.service.ts`
- Database: `playlists` and `playlist_items` tables
- RLS: Users can only access their own playlists

**Key Functions**:
```typescript
playlistService.createPlaylist(name, description): Promise<Playlist>
playlistService.addToPlaylist(playlistId, episodeId): Promise<void>
playlistService.removeFromPlaylist(playlistId, episodeId): Promise<void>
playlistService.getPlaylistWithItems(playlistId): Promise<PlaylistWithItems>
playlistService.deletePlaylist(playlistId): Promise<void>
```

**Features**:
- Ordered items with position tracking
- Automatic `updated_at` timestamp maintenance
- System playlists (e.g., "Favorites") via `is_system` flag

### 3. Library Limits & Enforcement

**Free Tier Limit**: 10 saved episodes (configurable via `free_library_max_items`)
**Pro Tier Limit**: Unlimited (`-1` in config)

**Implementation**:
- Automatic counter in `profiles.library_item_count`
- Triggers maintain count on insert/delete to `user_library`
- Function `can_add_to_library(user_id)` validates before save
- Enforced in `LibraryService.saveEpisode()`

**Configuration**:
```sql
remote_config.key = 'free_library_max_items', value = 10
remote_config.key = 'pro_library_max_items', value = -1
```

### 4. Premium Voices

**Free Tier**: 1 voice (Puck)
**Pro Tier**: 5+ voices (Puck, Charon, Kore, Fenrir, Aoede)

**Configuration**:
```sql
remote_config.key = 'available_voices_free', value = '["Puck"]'
remote_config.key = 'available_voices_pro', value = '["Puck", "Charon", "Kore", "Fenrir", "Aoede"]'
```

**Enforcement**:
- Voice selection UI filters by plan tier
- Edge function validates voice access before generation
- Profile preference stored in `profiles.preferred_voice`

### 5. User Preferences (Pro)

**Storage**: `profiles` table columns
- `preferred_voice`: User's default voice choice
- `preferred_playback_speed`: Default speed (0.5x to 3.0x)
- `preferred_audio_quality`: 'standard' | 'high' | 'premium'

**Available Playback Speeds**:
Configured via `remote_config.playback_speed_options`:
`[0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0]`

### 6. Listening Analytics (Pro Feature - Future)

**Database**: `listening_sessions` table tracks:
- Episodes listened
- Duration and completion status
- Timestamp for historical analysis

**Analytics Function**:
```sql
SELECT * FROM get_listening_stats(user_id, days);
```

Returns:
- Total episodes listened
- Total listening time (minutes)
- Completed episodes count
- Average duration

## Database Schema

### New Tables

```sql
-- Downloaded episodes (Pro only)
CREATE TABLE downloaded_episodes (
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES profiles(id),
  episode_id uuid REFERENCES episodes(id),
  local_file_uri text NOT NULL,
  file_size_bytes bigint NOT NULL,
  downloaded_at timestamptz DEFAULT now(),
  last_accessed_at timestamptz DEFAULT now(),
  UNIQUE(user_id, episode_id)
);

-- Playlists (Pro only)
CREATE TABLE playlists (
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES profiles(id),
  name text NOT NULL,
  description text,
  is_system boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Playlist items
CREATE TABLE playlist_items (
  playlist_id uuid REFERENCES playlists(id) ON DELETE CASCADE,
  episode_id uuid REFERENCES episodes(id) ON DELETE CASCADE,
  position integer NOT NULL,
  added_at timestamptz DEFAULT now(),
  PRIMARY KEY (playlist_id, episode_id)
);

-- Listening analytics (Pro only)
CREATE TABLE listening_sessions (
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES profiles(id),
  episode_id uuid REFERENCES episodes(id),
  duration_seconds integer NOT NULL,
  completed boolean DEFAULT false,
  listened_at timestamptz DEFAULT now()
);
```

### Profile Extensions

```sql
ALTER TABLE profiles ADD COLUMN library_item_count integer DEFAULT 0;
ALTER TABLE profiles ADD COLUMN total_downloads_bytes bigint DEFAULT 0;
ALTER TABLE profiles ADD COLUMN preferred_voice text;
ALTER TABLE profiles ADD COLUMN preferred_playback_speed real DEFAULT 1.0;
ALTER TABLE profiles ADD COLUMN preferred_audio_quality text DEFAULT 'standard';
ALTER TABLE profiles ADD COLUMN download_quota_bytes bigint DEFAULT 0;
```

## Remote Config Keys

```json
{
  "free_library_max_items": 10,
  "pro_library_max_items": -1,
  "free_max_content_chars": 10000,
  "pro_max_content_chars": 50000,
  "pro_download_quota_gb": 5,
  "available_voices_free": ["Puck"],
  "available_voices_pro": ["Puck", "Charon", "Kore", "Fenrir", "Aoede"],
  "enable_downloads": true,
  "enable_playlists": true,
  "enable_analytics": true,
  "playback_speed_options": [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0]
}
```

## TypeScript Types

### Downloads
```typescript
// src/types/downloads.ts
interface DownloadedEpisode {
  id: string;
  userId: string;
  episodeId: string;
  localFileUri: string;
  fileSizeBytes: number;
  downloadedAt: string;
  lastAccessedAt: string;
}

interface DownloadProgress {
  episodeId: string;
  progress: number; // 0-1
  bytesDownloaded: number;
  totalBytes: number;
  status: 'queued' | 'downloading' | 'completed' | 'failed';
  error?: string;
}

interface StorageQuota {
  usedBytes: number;
  quotaBytes: number; // 0 = unlimited
  remainingBytes: number;
  percentage: number;
}
```

### Monetization
```typescript
// src/types/monetization.ts
interface PremiumFeatureFlags {
  downloads: boolean;
  playlists: boolean;
  analytics: boolean;
  premiumVoices: boolean;
  unlimitedLibrary: boolean;
  priorityQueue: boolean;
  exportEpisodes: boolean;
}

interface LibraryLimits {
  maxItems: number; // -1 = unlimited
  currentCount: number;
  canAddMore: boolean;
}

interface DownloadLimits {
  quotaBytes: number; // 0 = unlimited
  usedBytes: number;
  remainingBytes: number;
  canDownload: boolean;
}
```

## Security & RLS Policies

All premium feature tables have RLS enabled with user-scoped policies:

```sql
-- Users can only access their own downloads
CREATE POLICY "downloaded_episodes_select_own"
  ON downloaded_episodes FOR SELECT
  USING (auth.uid() = user_id);

-- Users can only access their own playlists
CREATE POLICY "playlists_select_own"
  ON playlists FOR SELECT
  USING (auth.uid() = user_id);

-- Users can only access playlist items from their playlists
CREATE POLICY "playlist_items_select_own"
  ON playlist_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM playlists
      WHERE id = playlist_id AND user_id = auth.uid()
    )
  );
```

## Implementation Checklist

- [x] Database migration for premium features
- [x] TypeScript types for downloads and playlists
- [x] Download service with progress tracking
- [x] Playlist service with CRUD operations
- [x] Library limit enforcement
- [x] Remote config entries
- [ ] UI components for download button
- [ ] UI for playlist management
- [ ] Settings screen for preferences
- [ ] Analytics dashboard (future)
- [ ] Voice selection UI with tier filtering
- [ ] Paywall and upgrade prompts

## Pricing Recommendations

**Pro Monthly**: $4.99/month
- Unlimited generations
- 5GB download storage
- Unlimited library
- Premium voices
- Ad-free

**Pro Annual**: $39.99/year (33% savings)
- All Pro Monthly features
- Best value messaging

## Migration Path

1. Apply database migration: `20260325160000_premium_features.sql`
2. Deploy edge function updates (if voice/quota logic changes)
3. Update client app with new services and types
4. Configure RevenueCat products and entitlements
5. Update remote_config with premium feature flags
6. Deploy UI components and paywall screens
7. Test entitlement flow end-to-end
8. Monitor analytics and conversion metrics

## Future Premium Features (Roadmap)

- Export episodes as MP3/M4A files
- Shareable episode links (24hr expiry)
- RSS feed generation for podcast apps
- CarPlay / Android Auto integration
- Multi-voice narration (different voices for quotes)
- Sleep timer with fade-out
- Smart recommendations
- Listening insights and weekly stats
- Priority generation queue
- Extended content support (50k+ chars)

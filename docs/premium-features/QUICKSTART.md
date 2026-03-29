# Premium Features Quick Start Guide

Get ThreadCast premium features up and running in 10 minutes.

## Prerequisites

- Supabase project configured
- Expo development environment set up
- RevenueCat account (for subscriptions)
- Node.js and npm installed

## Step 1: Install Dependencies (2 minutes)

```bash
cd /path/to/ParseCast
npm install
```

This will install the newly added `expo-file-system` package needed for downloads.

## Step 2: Apply Database Migration (3 minutes)

### Option A: Using Supabase CLI (Recommended)

```bash
# From project root
npx supabase db push

# Or apply specific migration
npx supabase db push --include-all
```

### Option B: Manual via Supabase Dashboard

1. Go to your Supabase project dashboard
2. Navigate to SQL Editor
3. Copy contents of `supabase/migrations/20260325160000_premium_features.sql`
4. Paste and execute

### Verify Migration

Run this query in SQL Editor to verify:

```sql
-- Should return 4 new tables
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
  AND table_name IN ('downloaded_episodes', 'playlists', 'playlist_items', 'listening_sessions');

-- Should show new profile columns
SELECT column_name 
FROM information_schema.columns 
WHERE table_name = 'profiles' 
  AND column_name IN ('library_item_count', 'total_downloads_bytes', 'preferred_voice');
```

## Step 3: Configure Remote Config (2 minutes)

The migration automatically adds premium feature config entries. Verify they exist:

```sql
SELECT key, value 
FROM remote_config 
WHERE key IN (
  'free_library_max_items',
  'pro_library_max_items', 
  'pro_download_quota_gb',
  'available_voices_free',
  'available_voices_pro'
);
```

**Expected output**:
- `free_library_max_items`: 10
- `pro_library_max_items`: -1 (unlimited)
- `pro_download_quota_gb`: 5
- `available_voices_free`: ["Puck"]
- `available_voices_pro`: ["Puck", "Charon", "Kore", "Fenrir", "Aoede"]

## Step 4: Set Up RevenueCat (3 minutes)

### Create Products

1. Go to RevenueCat dashboard
2. Create new App if needed
3. Add Products:
   - **Product ID**: `pro_monthly`
   - **Name**: Pro Monthly
   - **Price**: $4.99/month
   
   - **Product ID**: `pro_annual`  
   - **Name**: Pro Annual
   - **Price**: $39.99/year

### Create Entitlement

1. Go to Entitlements
2. Create new entitlement: `pro_access`
3. Attach products:
   - `pro_monthly` → `pro_access`
   - `pro_annual` → `pro_access`

## Usage Examples

### Download an Episode

```typescript
import { downloadService } from '@/src/services/downloads';

// Check if user can download
const { allowed, reason } = await downloadService.canDownload(10485760);
if (!allowed) {
  console.error(reason); // "Pro subscription required" or "Storage quota exceeded"
  return;
}

// Download episode
await downloadService.downloadEpisode(episode);

// Check if downloaded
if (downloadService.isDownloaded(episode.id)) {
  console.log('Episode available offline!');
}
```

### Create a Playlist

```typescript
import { playlistService } from '@/src/services/downloads';

// Create playlist
const playlist = await playlistService.createPlaylist(
  'My Favorites',
  'Best episodes to listen to again'
);

// Add episodes
await playlistService.addToPlaylist(playlist.id, episode1.id);
await playlistService.addToPlaylist(playlist.id, episode2.id);
```

## Deployment Checklist

Before going to production:

- [ ] Database migration applied and verified
- [ ] Remote config values reviewed and confirmed
- [ ] RevenueCat products created and tested
- [ ] Type checking passes: `npm run typecheck`
- [ ] Test free tier library limit (10 items)
- [ ] Test Pro tier unlimited library
- [ ] Test download flow end-to-end
- [ ] Verify RLS policies work

## Next Steps

1. **Build UI Components**: Download buttons, playlist manager, settings
2. **Integrate Paywall**: Show upgrade prompts when limits hit
3. **Add Analytics**: Track which features drive conversions

## Support & Documentation

- **Full Technical Guide**: See [IMPLEMENTATION_GUIDE.md](./IMPLEMENTATION_GUIDE.md)
- **Implementation Summary**: See [IMPLEMENTATION_SUMMARY.md](./IMPLEMENTATION_SUMMARY.md)

You're ready to go! 🚀

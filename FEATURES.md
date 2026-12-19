# FramePlay feature catalogue

Earlier FramePlay web layout restored. Newer settings, watchlist, appearance and subtitle controls retained. Native player source remains intact.

The catalogue contains scope-labelled entries, not a count of verified native features.

Web player means implemented browser capability, subject to browser and source support. Native source means retained code requiring device verification. Apple setup and Service setup require FramePlay registrations, configuration and testing. iCloud is disabled in the unsigned build. Media files and downloads are not synced by iCloud. Live TV is experimental.

## Web playback

Status: Web player.

- HTTPS video links
- Open a device video file
- HLS adaptive streaming
- Compatible MP4 playback
- Automatic source capability checks
- Compatible-version fallback
- 4K sample master playlist
- Play and pause
- Configurable rewind interval
- Configurable fast-forward interval
- Timeline seeking
- Seek preview thumbnails for supported samples
- Resume saved playback position
- Playback speed selection
- Available audio-track selection
- Volume control
- Mute and unmute
- Browser fullscreen with window-fill fallback
- Picture in Picture when the browser permits it
- Double-tap to skip
- Swipe to scrub
- Keyboard playback shortcuts

## New playback tools

Status: Web player.

- Session playback queue
- Add titles to Up Next
- Reorder queued titles
- Remove queued titles
- Automatically play the next queued title
- Play next immediately
- Sleep timer with countdown
- A–B scene repeat
- Fit picture to screen
- Fill picture with cropping
- Stretch picture to screen
- System media-session controls where supported

## Web library

Status: Web player.

- Movies and TV episode libraries
- Series, season and episode fields
- Poster and backdrop artwork URLs
- Title details and descriptions
- Continue Watching
- Recently Added
- Title and series search
- Sort by title, year or date added
- Filter unwatched and in-progress titles
- Watchlist bookmarks
- HTTPS JSON catalogue connections
- Refresh or remove a catalogue
- Edit and remove saved titles
- Export library data
- Import saved media links
- Dark, true-black and light themes
- Choose poster-grid columns
- Show or hide title metadata
- Per-device settings and progress

## Web subtitles

Status: Web player.

- Load SRT subtitle files
- Load WebVTT subtitle files
- Load a remote subtitle URL
- Choose available subtitle tracks
- Disable subtitles
- Text-size preference
- Subtitle text colours
- Subtitle text background
- Live subtitle-style preview

## Native direct sources

Status: Native source.

- Local file playback
- SMB shares and Windows folders
- WebDAV shares
- NFS shares
- SFTP shares
- FTP and FTPS shares
- Network discovery
- Folder browsing
- On-device catalogue and watch state
- Use own artwork and metadata files

## Native media services

Status: Native source.

- Jellyfin libraries
- Plex libraries
- Emby libraries
- Silo libraries
- Unified browsing across providers
- Browse each source separately
- Provider-specific access controls
- Navidrome music in development/TestFlight
- Subsonic and OpenSubsonic music in development/TestFlight

## Native playback and output

Status: Native source.

- Native on-device playback engine
- Upstream video containers and codecs
- MKV playback paths
- Decrypted DVD and Blu-ray ISO paths
- Blu-ray folder playback paths
- HDR10, HDR10+ and HLG paths
- Supported Dolby Vision profile paths
- Surround-audio decoding paths
- Choose versions and editions
- Mobile streaming-quality selection
- Chapter navigation where available
- Manual intro and credit skipping
- Automatic intro and credit skipping
- Next-episode playback preferences
- Native Picture in Picture
- AirPlay video routing
- AirPlay audio handling
- External-player selection

## Native subtitles

Status: Native source.

- Two subtitle tracks at once
- Subtitle font selection
- Subtitle size, colour and background
- Subtitle position adjustment
- Server-supported subtitle search
- Native embedded subtitle handling

## Native downloads and library

Status: Native source.

- Movie downloads on iPhone and iPad
- Episode downloads on iPhone and iPad
- Download-quality selection
- Offline artwork and title details
- Offline library browsing
- Cast browsing
- Ratings from available providers
- Collections
- Extras
- Trailers
- Watchlists across connected services
- Mark episodes watched
- Mark seasons watched
- Supported server watch-history sync

## Native Live TV

Status: Native source.

- M3U playlists
- Xtream accounts
- XMLTV programme guides
- Authorized Plex channels
- Authorized Jellyfin channels
- Authorized Emby channels
- Channel search
- Favourite channels
- Up to four-channel Multiview
- Scheduled channels from your library

## Native music

Status: Native source.

- Albums
- Artists
- Songs
- Playlists
- Music mini-player
- Playback queue
- Shuffle
- Repeat
- Background music playback

## Native profiles and appearance

Status: Native source.

- Multiple profiles
- Per-profile library choices
- Per-profile playback preferences
- Per-profile subtitle settings
- Kids profiles
- Parental PINs
- Profile locks
- Spoiler protection
- Light, dark and Pure Black themes
- Artwork and poster-density preferences
- Arrange native navigation
- Circadian dimming
- Circadian warming
- Sunset-to-sunrise scheduling
- Custom circadian schedule
- Apple TV focus navigation
- Apple TV system-user boundaries

## Apple capabilities

Status: Apple setup.

- iCloud profile sync
- iCloud settings sync
- iCloud connection-descriptor sync
- iCloud watchlist sync
- Supported Live TV setup sync
- Nearby-device setup
- QR setup
- Pairing-code setup
- CloudKit change notifications
- FramePlay universal links
- Apple TV shared Top Shelf
- Continue Watching on Top Shelf
- Recently Added on Top Shelf

## Optional service integrations

Status: Service setup.

- TMDB artwork and metadata
- TheTVDB metadata
- OMDb ratings enrichment
- Trakt tracking and watchlists
- Simkl tracking
- WeTrakr tracking
- AniList anime tracking
- MyAnimeList anime tracking
- Last.fm music scrobbling
- Seerr movie requests
- Seerr show and season requests
- Optional opt-in crash diagnostics

## Verification

Browser checks covered HLS and MP4 playback, queue reordering and automatic advancement, A–B boundary setup, picture sizing, timer countdown, feature search and the restored layout. Timer expiry and repeat-boundary handlers were also checked with a controlled clock and media fixture. Native features remain subject to the limitations in FEATURE_PARITY.md. No signed install or cross-device iCloud test has been completed.

## Web build 11 additions

- Cinema home with featured artwork, rails, in-progress and recently watched sections.
- Real user media shelves, genre and watch-status filters, title/year/cast search, poster grid and list layouts.
- TV-series grouping, season chooser, individual episode details, optional automatic episode continuation.
- Watchlist, persistent custom collections, manual watched/unwatched, history, resume and restart.
- MDBList personal-key setup, title search and user-confirmed metadata matching (provider availability and CORS apply); artwork, plot, runtime, rating/source, genre and cast fields.
- Session-only bulk video/folder import, filename recognition and direct HTTPS catalogue support; source refresh dates.
- Chapter navigation for catalogues containing chapter timestamps; browser AirPlay picker when supported.
- Library export and merge of media, watchlist, collections and watch progress. Network source reconnection remains manual.
- Existing 4K-first playback, adaptive HLS, video stats, subtitles, queue, gestures, fullscreen, PiP, repeat and sleep timer retained.

## FramePlay media services (web build 12)

- Hold for 2× playback; left/right brightness and volume gestures (browser limits apply).
- Direct HTTPS stream selection and user-configured add-on manifests.
- IntroDB intro/recap prompts when matching timings are available; SubDL with personal API key.
- TMDB catalogue, cast, episode and related-title metadata with personal key.
- Offline direct-video downloads, browser storage permitting; HLS downloads are not included.
- Open compatible links in VLC or Infuse; choose a preferred player.

These new service adapters are web-only; native service equivalents are documented separately. Live integrations require provider keys, supported media and device testing.

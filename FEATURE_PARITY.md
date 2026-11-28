# FramePlay native feature baseline

## Scope

FramePlay retains the complete Plozz native app at upstream revision 5e7e0a4625135851eeb4d034988886dd1fe2dbb2. The PWA is a separate browser adaptation. A redesign must preserve native feature entry points, provider boundaries, settings, profiles and authorization checks. Browser controls do not establish native feature parity.

## Verification status

The FramePlay layout and online-metadata native iOS compile, packaging and focused simulator checks all succeeded in Actions run [46111569160](https://github.com/waqaarhussain/ios-media-player/actions/runs/46111569160), after correcting URL-path normalization in two request assertions. Those checks cover phone/tablet layout geometry and nonblank rendering, sleep/repeat state, the feature catalogue, MDBList matching/auth/rate-limit fixtures and rating scales. This is compilation, packaging and focused fixture coverage only. Device playback, live API accounts, real-library matching, AirPlay, PiP, offline operation, provider interoperability and cross-device sync remain unverified.

The current unsigned self-build deliberately has empty capability entitlements. iCloud sync, push, associated domains and shared Apple TV Top Shelf are not enabled in that artifact. Their source is retained. A signed FramePlay build needs its own Apple registrations and runtime identifiers. The original maintainer's CloudKit container and App Group cannot be reused as FramePlay infrastructure.

## Native feature inventory

This inventory follows the imported Plozz README and source. Every row is retained-source scope, not a claim of verified runtime support. The imported README and feature modules remain authoritative for detailed limits and future additions.

| Area | Features to preserve |
| --- | --- |
| Direct media | Local files; SMB; WebDAV; NFS; SFTP; FTP/FTPS; folder browsing; local catalogue and watch state; own artwork and metadata files |
| Media providers | Unified and per-source browsing across Jellyfin, Plex, Emby and Silo; provider-specific permissions and capability differences |
| Music | Albums, artists, songs, playlists, mini-player, queues, shuffle, repeat, background listening; Plex/Jellyfin/Emby; development-channel Navidrome/Subsonic/OpenSubsonic |
| Live TV | M3U, Xtream, XMLTV guides, authorized provider channels, search, favourites, up to four-channel Multiview, scheduled library channels; upstream marks Live TV experimental |
| Video playback | Audio tracks, speed, resume, chapters, manual/automatic intro and credit skips, next-episode behavior, versions/editions and mobile streaming quality |
| Native formats | All upstream containers, codecs, decrypted disc paths, HDR and Dolby Vision paths, with upstream device, profile, processing and audio-output limits |
| External output | AirPlay, PiP and existing external-player integrations; preserve playback-path limitations and subtitle behavior |
| Subtitles | Dual tracks; font, size, colour, background, position; supported server subtitle search |
| Offline | iPhone/iPad movie and episode downloads; download quality; saved artwork/details; offline library browsing |
| Library | Cast, ratings, collections, extras, trailers, unified search and artwork where the selected source provides them |
| Watch state | Watchlists across connected services; watched episodes/seasons; optional supported server history synchronization |
| Profiles | Per-profile sources, library choices, preferences and subtitle settings; source access boundaries |
| Viewing controls | Kids profiles, parental PINs, profile locks and spoiler protection |
| Appearance | Light, dark, Pure Black; poster/artwork density; navigation arrangement |
| Circadian mode | Scheduled or sunset-to-sunrise dimming and warming, including playback |
| Sync and setup | iCloud profiles/settings/connections/watchlists/supported Live TV configuration; nearby-device, QR and pairing-code setup; upstream does not sync media files or downloads |
| Trackers | Trakt, Simkl, WeTrakr, AniList, MyAnimeList and Last.fm, with per-profile authorization and service-specific limits |
| Requests | Seerr movie/show/season requests |
| Apple TV | Native focus/navigation, system-user boundaries and Top Shelf Continue Watching/Recently Added |
| Diagnostics | Optional, opt-in upstream diagnostic controls and secret-safe reporting; FramePlay has no configured reporting endpoint |

## Configuration required before parity can be claimed

- Apple Developer signing, FramePlay App IDs, iCloud container, push, App Group and any required domain association.
- Replace original maintainer service identifiers consistently in native runtime configuration and signed entitlements.
- FramePlay's own metadata and optional service/OAuth registrations. Missing registrations must remain visible as unavailable integrations, without substituting original maintainer keys.
- Authorized real media, reachable source endpoints and test accounts for each relevant provider.
- Physical-device verification of playback, background behavior, AirPlay, PiP, offline downloads and cross-device sync.
- A redesign review against this inventory and the complete imported feature/settings modules. Keep source and rollback snapshots.

## Design decision

The next native presentation change can use the earlier FramePlay layout as its visual reference or a new layout. Preserve the complete native feature implementation in either case. Do not replace native feature screens with the PWA's smaller controls, and do not label source presence or a successful compile as a tested feature.

## FramePlay online metadata adaptation

MDBList is an optional direct HTTPS provider for posters, backdrops, title descriptions and ratings using the user's own Keychain-stored key. Settings → Metadata Providers exposes save, verify and removal controls. Exact external IDs precede conservative title/year matching. Cast/crew rows, character names, actor pages and existing TMDB enrichment remain in place; movie cast requires an appropriate configured source or TMDB token. Share artwork/NFO reads are off by default, with an optional switch retaining upstream sidecar support. See [the native setup guide](FRAMEPLAY_IOS.md).

# FramePlay iPhone and iPad build

FramePlay uses the full native Swift player implementation. The hosted PWA is a separate browser build; it is not embedded in this IPA. Native Home styling uses FramePlay's charcoal surfaces, mint/teal accents, contained hero card, header and full-width phone navigation. Native providers, source management, profiles, settings and title-detail navigation remain in place.

## Online movie artwork and details

1. Open **Settings → Metadata Providers → MDBList**.
2. Enter your own MDBList API key, choose **Verify Key**, then **Save Key**.
3. Refresh/rescan your media source. Known IMDb/TMDb/TVDB IDs are used before title search. A filename match must be unambiguous; a known release year must match exactly.
4. For movie cast, character names, actor portraits and actor-detail enrichment, enter your own **TMDB v4 API Read Access Token** in the existing TMDB section. MDBList's documented title response supplies artwork, descriptions and ratings, but does not document a cast response. Server-provided cast remains supported for connected media services.

**Use artwork and NFO files from shares** is off by default. The share supplies the media files; online services supply posters and backdrops. Local-artwork resolution and sidecar reads are disabled until this optional switch is enabled. Existing sidecar support is retained, rather than removed from the player.

MDBList ratings retain their original scales, including IMDb out of ten and Letterboxd out of five. Null/invalid scores are omitted. Read-only lookup respects rate-limit responses and uses caches; no changes are made to your MDBList account or lists. Artwork availability and matching remain provider-dependent.

Keys are stored in the device Keychain, not in this repository, app bundle, settings exports or logs. No FramePlay media server is required. Online matching sends title/year or known media identifiers to the selected provider; it does not upload your video files.

## Build and installation boundaries

The Actions artifact named **FramePlay-iOS-unsigned** contains the IPA and build receipt. Extract the downloaded ZIP before using the IPA. It must be signed for your own device before it can be installed. The unsigned build does not itself install anything or create a TestFlight release.

The free-sideload build keeps capability entitlements empty. iCloud sync, push and Apple account-dependent integrations are retained in source but are not enabled by this artifact. Playback, AirPlay, PiP, network sources and metadata matching still need physical-device/provider verification. A simulator compilation or fixture test is not proof of those capabilities.

## Added native playback controls

The player options sheet adds a sleep timer and A–B scene repeat. Existing native playback tracks, subtitles, queue, chapter, AirPlay and PiP controls are preserved. The searchable feature catalogue distinguishes browser features, native source, Apple setup and optional service setup.

## Verification

The build run linked at handoff is the authority for this artifact. Focused simulator tests cover phone/tablet header-card-tab geometry, nonblank rendered screenshots, sleep/repeat state, feature catalogue scope, MDBList exact-ID lookup, remake ambiguity, year matching, invalid keys, rate limits, absent-key network suppression and rating scales. API responses in these tests are fixtures. They do not spend your API quota or establish live-account success.

## Rollback

The pre-migration native/PWA state and the earlier UI snapshot remain on their existing rollback branches. Presentation and metadata adaptations are applied as separate, idempotent overlays over the pinned upstream source, with the original licensing and credits retained.

## Verified build handoff

Open the [FramePlay native build workflow](https://github.com/waqaarhussain/frameplay/actions/workflows/frameplay-native.yml), select a successful run, and download **FramePlay-iOS-unsigned** from its Artifacts section. GitHub requires repository access. Extract the ZIP to obtain the IPA and receipt. Artifacts expire after seven days; use **Run workflow** on `main` when a fresh build is needed.

The previous verified run [46111569160](https://github.com/waqaarhussain/frameplay/actions/runs/46111569160) passed native packaging and all ten focused simulator cases. Its artifact expired on 5 December 2026. Live-account and physical-device checks remain outstanding.

For Windows signing/installation, see [Sideloadly](https://sideloadly.io/) and its [official FAQ](https://sideloadly.io/faq). Use your own Apple ID in that application. The app is not signed by this build service.

## Branding and service update

The app uses FramePlay throughout its user-facing identity. Mandatory open-source copyright, licences and credits remain in the source and About links. Native source and playback features remain intact. The web build includes additional browser adapters for IntroDB, SubDL and HTTPS add-ons; these are not native integrations in this build.

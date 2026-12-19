# FramePlay

[Native iOS setup and builds](FRAMEPLAY_IOS.md) · [Feature inventory](FEATURES.md) · [Build workflow](https://github.com/waqaarhussain/frameplay/actions/workflows/frameplay-native.yml) · [Hosted web player](https://ios-media-player.waqaar06.chatgpt.site)

The repository is now `waqaarhussain/frameplay`. The hosted web address stays the same so installed copies and browser-local libraries keep their existing origin. Both rollback branches below remain available.

The native iPhone, iPad and Apple TV player uses the complete native Swift player with FramePlay branding. See [native setup, licences and build status](NATIVE.md). The native app connects directly to network shares and local files.

FramePlay is an iPhone-first media player. This repository contains its installable web playback test. Open the hosted app in Safari, then use Share → Add to Home Screen.

## Playback

Both Apple showcase entries use the full adaptive master. The browser chooses a compatible video and audio rendition, and adjusts quality for the connection. HLS.js uses Media Capabilities checks where available. The player reports the current video resolution in the playback status. A 4K rendition is available when supported, without a cap based on the player window size.

Video bitstream, HDR rendering and Atmos output are separate checks. The player displays browser-reported video dimensions. Verify HDR and Atmos with the device and playback chain. Sample video and preview frames are sourced from [Apple's developer playback example](https://developer.apple.com/streaming/examples/advanced-stream-dv-atmos.html).

The player has a seek bar and timestamp previews, subtitle and available audio track selection, SRT and WebVTT file support, fullscreen and selectable speed. Double-tap either half of the picture to skip back or forward. Swipe across the picture to scrub. Settings adjust skip intervals and enable or disable gestures, seek previews and resume. Apple's sample has frame thumbnails. Personal media shows supplied artwork and the target timestamp.

**Dolby Vision + Atmos test:** a 30-second HLS excerpt from [Dolby’s original developer demo](https://media.developer.dolby.com/DolbyVision_Atmos/profile5_HLS/master.m3u8), with 3840 × 2160 and 1920 × 1080 Dolby Vision Profile 5 renditions at 59.94 fps and Dolby Digital Plus Atmos (16/JOC). The local test playlists reference the first 15 original CDN segments; no video or audio is re-encoded. This test requires internet access and compatible Dolby decoding; use the existing Apple or H.264 samples for unsupported devices. Dolby output must still be confirmed on the physical device.

**Playback information (web build 10):** tap the information icon during playback or open Playback options → Playback information & quality. View browser-reported resolution, quality mode, advertised video codec, HDR format, audio format, frame rate and stream bitrate. Auto is the default. The Dolby demo and Apple trailer provide fixed 4K UHD and 1080p Dolby Vision/Atmos choices; HLS.js can also select available adaptive levels, and separately supplied versions can be selected. A manual quality change attempts to retain the playhead and paused state; unsupported manual choices report an error rather than silently switching to Auto. Native Safari selects the quality of ordinary adaptive masters automatically unless separate versions are supplied. The built-in Dolby samples use a highest-first startup. Metadata is not proof that the device is rendering Dolby Vision or delivering Atmos. When a source cannot reveal these details, they are marked as not reported.

**Highest-first Auto quality (web build 10):** Native HLS uses the fixed 4K master of the built-in Dolby samples first unless the device reports a slow or data-saving connection. The player switches once to the adaptive master if loading or decoding fails, or buffering persists during active playback. HLS.js starts with its highest permitted rendition subject to available network hints, then allows adaptive bitrate selection for later fragments. It can retry with ordinary adaptive startup on a fatal error. Separate supplied versions remain available for fallback. Ordinary native HLS masters still leave quality selection to the browser. Manual quality is never automatically changed. A fallback preserves the playhead where possible but may briefly interrupt playback.

## Connect a library

Use **Add media** for an HTTPS HLS/MP4 URL or a device file. Device files are available until the page is closed. The browser saves links, posters, catalogue records, settings and progress in local storage. Imported artwork is supplied by the catalogue. Media files are streamed by the device from the origin.

For a VPS behind FRP, use an HTTPS endpoint reachable by your iPhone. Expose only the intended paths using your existing access controls or signed URLs. For MP4 seeking, the endpoint should support HTTP byte ranges. HLS variants, segments and subtitle playlists must be reachable too. Verify the source supports the browser access you choose before connecting it.

For batch import, host a JSON catalogue and add its direct HTTPS URL in **Sources**. Cross-origin catalogue JSON and remote subtitle files require CORS for the PWA origin. URLs in a catalogue can be relative to the catalogue file. Use explicit stable IDs if your video URLs are signed or rotate.

~~~json
{
  "name": "VPS library",
  "items": [
    {
      "id": "my-film",
      "title": "My film",
      "kind": "movie",
      "year": 2026,
      "url": "video/my-film.mp4",
      "poster": "art/my-film.jpg",
      "backdrop": "art/my-film-wide.jpg",
      "subtitle": "video/my-film.en.vtt",
      "description": "Optional description"
    },
    {
      "id": "example-s01e01",
      "title": "Pilot",
      "kind": "episode",
      "series": "My show",
      "season": 1,
      "episode": 1,
      "url": "video/pilot.m3u8"
    }
  ]
}
~~~

## Scope

The web player relies on Safari's media playback support. Raw FTP, SFTP and SMB, broad MKV support, automated folder scanning and metadata lookup, and support for a specific Dolby Vision profile or Atmos audio format in a native engine require separate implementation and physical device testing. TestFlight distribution is a later stage.

For local development, serve the static files from the repository with any static server. On localhost, use the samples over their supplied HTTPS URLs and HTTPS library sources.

## Windows web playback

HLS.js 1.7.4 supplies HLS playback through Media Source Extensions when native HLS is unavailable. Its bundled MIT licence is in dist/vendor/hls-LICENSE.txt. The adaptive Apple cinema trailer can select compatible renditions. Fixed Dolby Vision and Atmos decoding depend on the operating system, browser, installed decoders and hardware.

The fullscreen button expands the inner player with its custom controls. Escape exits fullscreen. When focus is on the player background, F toggles fullscreen, Space toggles playback and the left/right arrows skip. Controls retain their normal keyboard behaviour.

## Automatic quality and alternate versions

HLS master playlists should include all available video and audio renditions. Safari and other native HLS players manage adaptation directly. The HLS.js path uses automatic bitrate selection and capability checks.

A catalogue item can optionally include a sources array for separate versions of the same video. Adaptive masters are preferred. For progressive versions with complete video and optional audio metadata, Media Capabilities checks exclude reported unsupported versions and prefer smooth playback, then higher resolution. If capability checks are unavailable or inconclusive, playback is attempted. A failed version advances to the next candidate at the current playback position. Checks from a closed or replaced player cannot start a stale video.

~~~json
"sources": [
  {
    "url": "movie-4k.mp4",
    "video": {
      "contentType": "video/mp4; codecs=\"hvc1.2.4.L150.B0\"",
      "width": 3840,
      "height": 2160,
      "bitrate": 18000000,
      "framerate": 24
    },
    "audio": {
      "contentType": "audio/mp4; codecs=\"mp4a.40.2\"",
      "channels": "2",
      "bitrate": 160000,
      "samplerate": 48000
    }
  },
  {
    "url": "movie-1080p.mp4",
    "video": {
      "contentType": "video/mp4; codecs=\"avc1.640028\"",
      "width": 1920,
      "height": 1080,
      "bitrate": 6000000,
      "framerate": 24
    }
  }
]
~~~

A single fixed file supplies one version. Automatic quality does not create new encodes or transcode unsupported files in the browser. Supply alternate versions or an adaptive stream from the media server.

## UI snapshot

The complete version before the reference-inspired layout rebuild is preserved on branch snapshot/ui-before-reference-redesign-2026-11-28, at commit 913bf72c46dc5b9044af808b6660bc541cf0207c. Check out that branch to inspect or restore the previous design together with its matching player code.

The current UI uses charcoal and teal, a split continue-watching view, artwork-led title details, a full-window player with central transport controls, an audio/subtitle side sheet, volume control and picture-in-picture where the browser supports it.


## FramePlay layout restored, web build 7

The earlier charcoal-and-teal web layout is restored while keeping the newer settings, watchlist, appearance and subtitle controls. New controls include a session queue, automatic queue advance, queue reordering, sleep timer, A–B repeat, picture sizing and optional browser Media Session controls. The searchable Settings → Features catalogue has scope-labelled entries. See [the full feature list](FEATURES.md) and [native setup and verification limits](FEATURE_PARITY.md). All existing native source remains intact.

### Web build 11: Cinema library

A film-first PWA with responsive showcase artwork, horizontal shelves, continue watching, completed history, poster/list browsing, genre and watch-status filters, grouped TV seasons/episodes, collections, local multi-file/folder import, metadata editing and user-confirmed MDBList title matching. The existing highest-quality-first adaptive playback path is retained. The Dolby demo cover is original generated illustrative artwork, not a frame extracted from the stream. The 30-second Dolby stream is unchanged.

In Settings > Library, enter your personal MDBList key. It remains in local browser storage and is not exported; title searches and IMDb matches are requested directly from MDBList using its legacy API. Check browser CORS and your key/limits. Returned metadata is attributed; cached responses are not refreshed for 48 hours. Cast is displayed if supplied by source metadata, a provider response or manual entry; this build does not promise that MDBList returns cast or photos for all titles. Source catalogues may include genres, cast (name, role, HTTPS photo), runtime, certification, rating, chapter timestamps (seconds), year, and HTTPS artwork. External provider lookup must be confirmed before applying.

Local video imports are session-only. Remote media uses HTTPS CORS-enabled streams/catalogues. AirPlay is exposed when the browser offers a native playback picker. Native FTP, SMB, SFTP, iCloud and device verification remain separate from the PWA. Nothing requires a media server on the hosting service. You can roll back the web source using the GitHub branch `rollback-web-build-10`; the last published site was version 11 before this update.

## Web build 12: FramePlay media services

The original FramePlay interface and highest-first playback remain intact. Settings add gestures, TMDB, SubDL, IntroDB, configurable HTTPS add-on manifests, offline direct-video downloads and external player selection. The web integrations require provider keys, supported media and CORS. Offline downloads are limited to direct files up to 512 MiB per download, subject to available browser storage. These provider-specific browser adapters are not implemented in the native build. Native playback and existing settings remain intact.

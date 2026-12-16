# FramePlay native player

The complete native app is imported into `native/Plozz` from [Plozz](https://github.com/brandomoore/Plozz) revision `5e7e0a4625135851eeb4d034988886dd1fe2dbb2`. The source import workflow copies the entire pinned tree, including features, tests, artwork, build tools and licensing. `tools/brand-plozz.py` applies FramePlay branding and isolated build configuration. Separate overlays adapt the Home layout, add sleep/A–B playback controls and integrate optional MDBList metadata. The original native playback engine, network transports, providers and settings remain in place. See [current iOS setup and verification](FRAMEPLAY_IOS.md).

Plozz is copyright Brandon Moore and contributors. Its GPLv3 licence and App Store Exception, NOTICE and contributor credits remain in the native source. FramePlay modifications use the same terms. Distributed builds must provide complete corresponding source, including the pinned engine and dependency source required by their licences. See `native/Plozz/NOTICE.md` and `native/Plozz/LICENSE-EXCEPTION.md`.

## Standalone operation

Add local files or direct SMB, WebDAV, NFS, SFTP and FTP/FTPS sources. The native app maintains its local catalogue and watch state. Optional Plex/Jellyfin/Emby connections remain available. A new media server is not required. Network-share operation depends on the device reaching the source. FRP must expose the appropriate service securely.

## Build

Use macOS with Xcode 27+ and XcodeGen. The GitHub Actions workflow imports the source and builds an unsigned iOS IPA. That artifact is not installable until it and its embedded frameworks are signed. No signing keys or Apple developer account are required for compilation.

For the native Xcode project, from `native/Plozz` run `tools/generate-project.sh`, open `Plozz.xcodeproj`, and select `PlozziOS` for iPhone/iPad or `Plozz` for Apple TV. Internal scheme/module names stay unchanged. FramePlay uses its own bundle identity and the upstream isolated entitlements. iCloud, push, associated domains and shared Top Shelf registration need FramePlay's own provisioning before use. No original maintainer signing team or private API keys are included. Metadata lookup and optional integrations need your own registrations in the ignored `Config/Secrets.local.xcconfig`.

The `dist` folder remains the PWA browser playback test. Swift code cannot run in a PWA. Native codec, Dolby Vision and audio output support require physical-device testing with the actual files and output chain. An unsigned build is compile evidence only. TestFlight signing and distribution are a later stage.

## Rollback

The browser UI and player before this migration remain on `rollback/frameplay-before-upstream-migration-2026-11-28` at `d02ce0654c6a7bb1d3dcdbd66a936b56415e8eb1`. The earlier UI snapshot is `snapshot/ui-before-reference-redesign-2026-11-28` at `913bf72c46dc5b9044af808b6660bc541cf0207c`.

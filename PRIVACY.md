# FramePlay development build data notes

FramePlay is a standalone media client derived from Plozz. It connects to the files, shares and optional services you select. Those endpoints receive the requests needed for browsing, artwork, authentication and playback. Their operators control the data they receive.

The app inherits Plozz's on-device catalogue, profile and watch-state stores and Keychain credential handling. This FramePlay build uses isolated entitlements. Its iCloud, push notifications and associated domains are not provisioned. No FramePlay crash-reporting endpoint or original maintainer private integration keys are configured by the build.

Metadata providers, trackers, remote media services and subtitle services are optional integrations. Enabling one sends relevant searches or account requests to that service. Review its terms and privacy policy before connecting it. Do not submit credentials or credentialed media URLs in bug reports.

The separately hosted PWA stores its library links, settings and progress in the browser. Browser playback requests go to the selected media origin. The hosting platform applies its own service policies.

These notes describe the current development configuration. Device behaviour and each optional integration must be verified before a distributed release.

#if os(iOS)
import SwiftUI

struct FramePlayFeatureGroup: Identifiable {
    let title: String
    let scope: String
    let features: [String]
    var id: String { title }
}

struct FramePlayFeatureCatalogue: View {
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    static let groups: [FramePlayFeatureGroup] = [
        FramePlayFeatureGroup(title: "Web playback", scope: "Web player", features: ["HTTPS video links", "Open a device video file", "HLS adaptive streaming", "Compatible MP4 playback", "Automatic source capability checks", "Compatible-version fallback", "4K sample master playlist", "Play and pause", "Configurable rewind interval", "Configurable fast-forward interval", "Timeline seeking", "Seek preview thumbnails for supported samples", "Resume saved playback position", "Playback speed selection", "Available audio-track selection", "Volume control", "Mute and unmute", "Browser fullscreen with window-fill fallback", "Picture in Picture when the browser permits it", "Double-tap to skip", "Swipe to scrub", "Keyboard playback shortcuts"]),
        FramePlayFeatureGroup(title: "New playback tools", scope: "Web player", features: ["Session playback queue", "Add titles to Up Next", "Reorder queued titles", "Remove queued titles", "Automatically play the next queued title", "Play next immediately", "Sleep timer with countdown", "A–B scene repeat", "Fit picture to screen", "Fill picture with cropping", "Stretch picture to screen", "System media-session controls where supported"]),
        FramePlayFeatureGroup(title: "Web library", scope: "Web player", features: ["Movies and TV episode libraries", "Series, season and episode fields", "Poster and backdrop artwork URLs", "Title details and descriptions", "Continue Watching", "Recently Added", "Title and series search", "Sort by title, year or date added", "Filter unwatched and in-progress titles", "Watchlist bookmarks", "HTTPS JSON catalogue connections", "Refresh or remove a catalogue", "Edit and remove saved titles", "Export library data", "Import saved media links", "Dark, true-black and light themes", "Choose poster-grid columns", "Show or hide title metadata", "Per-device settings and progress"]),
        FramePlayFeatureGroup(title: "Web subtitles", scope: "Web player", features: ["Load SRT subtitle files", "Load WebVTT subtitle files", "Load a remote subtitle URL", "Choose available subtitle tracks", "Disable subtitles", "Text-size preference", "Subtitle text colours", "Subtitle text background", "Live subtitle-style preview"]),
        FramePlayFeatureGroup(title: "Native direct sources", scope: "Native source", features: ["Local file playback", "SMB shares and Windows folders", "WebDAV shares", "NFS shares", "SFTP shares", "FTP and FTPS shares", "Network discovery", "Folder browsing", "On-device catalogue and watch state", "Use own artwork and metadata files"]),
        FramePlayFeatureGroup(title: "Native media services", scope: "Native source", features: ["Jellyfin libraries", "Plex libraries", "Emby libraries", "Silo libraries", "Unified browsing across providers", "Browse each source separately", "Provider-specific access controls", "Navidrome music in development/TestFlight", "Subsonic and OpenSubsonic music in development/TestFlight"]),
        FramePlayFeatureGroup(title: "Native playback and output", scope: "Native source", features: ["Native on-device playback engine", "Upstream video containers and codecs", "MKV playback paths", "Decrypted DVD and Blu-ray ISO paths", "Blu-ray folder playback paths", "HDR10, HDR10+ and HLG paths", "Supported Dolby Vision profile paths", "Surround-audio decoding paths", "Choose versions and editions", "Mobile streaming-quality selection", "Chapter navigation where available", "Manual intro and credit skipping", "Automatic intro and credit skipping", "Next-episode playback preferences", "Native Picture in Picture", "AirPlay video routing", "AirPlay audio handling", "External-player selection"]),
        FramePlayFeatureGroup(title: "Native subtitles", scope: "Native source", features: ["Two subtitle tracks at once", "Subtitle font selection", "Subtitle size, colour and background", "Subtitle position adjustment", "Server-supported subtitle search", "Native embedded subtitle handling"]),
        FramePlayFeatureGroup(title: "Native downloads and library", scope: "Native source", features: ["Movie downloads on iPhone and iPad", "Episode downloads on iPhone and iPad", "Download-quality selection", "Offline artwork and title details", "Offline library browsing", "Cast browsing", "Ratings from available providers", "Collections", "Extras", "Trailers", "Watchlists across connected services", "Mark episodes watched", "Mark seasons watched", "Supported server watch-history sync"]),
        FramePlayFeatureGroup(title: "Native Live TV", scope: "Native source", features: ["M3U playlists", "Xtream accounts", "XMLTV programme guides", "Authorized Plex channels", "Authorized Jellyfin channels", "Authorized Emby channels", "Channel search", "Favourite channels", "Up to four-channel Multiview", "Scheduled channels from your library"]),
        FramePlayFeatureGroup(title: "Native music", scope: "Native source", features: ["Albums", "Artists", "Songs", "Playlists", "Music mini-player", "Playback queue", "Shuffle", "Repeat", "Background music playback"]),
        FramePlayFeatureGroup(title: "Native profiles and appearance", scope: "Native source", features: ["Multiple profiles", "Per-profile library choices", "Per-profile playback preferences", "Per-profile subtitle settings", "Kids profiles", "Parental PINs", "Profile locks", "Spoiler protection", "Light, dark and Pure Black themes", "Artwork and poster-density preferences", "Arrange native navigation", "Circadian dimming", "Circadian warming", "Sunset-to-sunrise scheduling", "Custom circadian schedule", "Apple TV focus navigation", "Apple TV system-user boundaries"]),
        FramePlayFeatureGroup(title: "Apple capabilities", scope: "Apple setup", features: ["iCloud profile sync", "iCloud settings sync", "iCloud connection-descriptor sync", "iCloud watchlist sync", "Supported Live TV setup sync", "Nearby-device setup", "QR setup", "Pairing-code setup", "CloudKit change notifications", "FramePlay universal links", "Apple TV shared Top Shelf", "Continue Watching on Top Shelf", "Recently Added on Top Shelf"]),
        FramePlayFeatureGroup(title: "Optional service integrations", scope: "Service setup", features: ["TMDB artwork and metadata", "TheTVDB metadata", "OMDb ratings enrichment", "Trakt tracking and watchlists", "Simkl tracking", "WeTrakr tracking", "AniList anime tracking", "MyAnimeList anime tracking", "Last.fm music scrobbling", "Seerr movie requests", "Seerr show and season requests", "Optional opt-in crash diagnostics"])
    ]
    private var filtered: [FramePlayFeatureGroup] {
        Self.groups.compactMap { group in
            let features = group.features.filter {
                query.isEmpty || (group.title + " " + group.scope + " " + $0)
                    .localizedCaseInsensitiveContains(query)
            }
            return features.isEmpty ? nil : FramePlayFeatureGroup(title: group.title, scope: group.scope, features: features)
        }
    }
    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("Web player entries describe the separate browser version. Native source entries are retained implementations, not completed device tests. Apple setup and Service setup need FramePlay registrations. iCloud is disabled in the free-signing build.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                ForEach(filtered) { group in
                    Section {
                        ForEach(group.features, id: \.self) { feature in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(verbatim: feature)
                                Text(verbatim: group.scope).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    } header: { Text(verbatim: group.title) }
                }
            }
            .navigationTitle("Features")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query, prompt: "Find a feature")
            .tint(FramePlayChrome.accent)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
    }
}
#endif

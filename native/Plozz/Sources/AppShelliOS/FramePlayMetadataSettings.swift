#if os(iOS)
import CoreModels
import CoreSecureStore
import CoreUI
import Foundation
import MetadataKit
import SwiftUI

/// User credentials stay in Keychain, independently of exported player settings.
struct FramePlayMetadataSettings: View {
    @State private var key = ""
    @State private var configured = false
    @State private var status = ""
    @State private var verifying = false
    @State private var useShareArtwork = FramePlayMetadataPreferences.usesShareArtwork
    private var store: MDBListKeyStore { .init(secureStore: KeychainStore(service: "com.frameplay.metadata")) }

    var body: some View {
        SettingsSectionGroup("MDBList") {
            if configured { Label("An MDBList key is saved on this device.", systemImage: "checkmark.shield") }
            SecureField("MDBList API key", text: $key)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .accessibilityIdentifier("frameplay-mdblist-key")
            Button("Save Key") {
                do { try store.save(key); key = ""; configured = store.load() != nil; status = "Saved. Refresh your library to fetch metadata." }
                catch { status = "Could not save the key securely. Please try again." }
            }.disabled(key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            Button(verifying ? "Verifying…" : "Verify Key") { Task { await verify() } }
                .disabled(verifying || (key.isEmpty && !configured))
            if configured {
                Button("Remove Key", role: .destructive) {
                    do { try store.save(""); configured = false; key = ""; status = "Key removed." }
                    catch { status = "Could not remove the saved key." }
                }
            }
            if !status.isEmpty { Text(verbatim: status).font(.footnote).foregroundStyle(.secondary) }
            Toggle("Use artwork and NFO files from shares", isOn: $useShareArtwork)
                .onChange(of: useShareArtwork) { _, value in FramePlayMetadataPreferences.usesShareArtwork = value }
            Link("MDBList API preferences", destination: URL(string: "https://mdblist.com/preferences/#api")!)
        } footer: {
            Text("Online metadata is used by default. FTP/SMB supplies the video files. MDBList supplies posters, backdrops, descriptions and scores. Add a TMDB read token below for movie cast and actor details. Keys stay on this device and are excluded from settings exports.")
        }
        .onAppear { configured = store.load() != nil }
    }

    @MainActor private func verify() async {
        let candidate = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let token = candidate.isEmpty ? store.load() : candidate else { return }
        verifying = true
        defer { verifying = false }
        var url = URLComponents(string: "https://api.mdblist.com/user")!
        url.queryItems = [.init(name: "apikey", value: token)]
        var request = URLRequest(url: url.url!)
        request.timeoutInterval = 12
        do {
            let (_, response) = try await MDBListEnrichmentProvider.fetch(request)
            switch response.statusCode {
            case 200: status = "Key accepted by MDBList."
            case 401, 403: status = "MDBList rejected this key. Check your API preferences."
            case 429: status = "MDBList request limit reached. Try again after the limit resets."
            default: status = "MDBList is unavailable. Try again later."
            }
        } catch { status = "Could not reach MDBList. Check your connection." }
    }
}
#endif

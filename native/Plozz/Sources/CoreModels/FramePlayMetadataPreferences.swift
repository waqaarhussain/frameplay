import Foundation

/// Media stays on the share; online services supply the title presentation.
public enum FramePlayMetadataPreferences {
    public static let shareArtworkKey = "frameplay.metadata.useShareArtwork"
    public static var usesShareArtwork: Bool {
        get { UserDefaults.standard.bool(forKey: shareArtworkKey) }
        set {
            UserDefaults.standard.set(newValue, forKey: shareArtworkKey)
            NotificationCenter.default.post(name: .metadataProviderSettingsDidChange, object: nil)
        }
    }
}

public struct MDBListKeyStore: Sendable {
    private let secureStore: any SecureStoring
    public init(secureStore: any SecureStoring) { self.secureStore = secureStore }
    public func load() -> String? {
        let value = secureStore.string(for: "frameplay.metadata.mdblist")?.trimmingCharacters(in: .whitespacesAndNewlines)
        return value?.isEmpty == false ? value : nil
    }
    public func save(_ key: String) throws {
        let value = key.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.isEmpty { try secureStore.removeValue(for: "frameplay.metadata.mdblist") }
        else { try secureStore.setString(value, for: "frameplay.metadata.mdblist") }
        NotificationCenter.default.post(name: .metadataProviderSettingsDidChange, object: nil)
    }
}

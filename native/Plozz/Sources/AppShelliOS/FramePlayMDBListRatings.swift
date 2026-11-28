#if os(iOS)
import CoreModels
import CoreSecureStore
import CryptoKit
import Foundation
import MetadataKit
import RatingsService

/// Adds direct MDBList ratings without removing existing provider ratings or the
/// cache-only Home path. Keys are loaded at use time so Settings changes apply.
actor FramePlayMDBListRatings: CachedExternalRatingsProviding {
    private let base: any ExternalRatingsProviding
    private var cache: [String: (Date, [ExternalRating])] = [:]
    private var cooldown: Date = .distantPast
    private var cooldownCredential: String?
    init(base: any ExternalRatingsProviding) { self.base = base }

    func cachedRatings(for item: MediaItem) async -> [ExternalRating]? {
        let existing = await (base as? any CachedExternalRatingsProviding)?.cachedRatings(for: item)
        guard let (identity, _) = credentialAndRoute(item), let entry = cache[identity], entry.0 > .now else { return existing }
        return (existing ?? []).mergedWithAuthoritative(entry.1)
    }

    func ratings(for item: MediaItem) async -> [ExternalRating] {
        let existing = await base.ratings(for: item)
        guard let (identity, url) = credentialAndRoute(item), !Task.isCancelled else { return existing }
        if let entry = cache[identity], entry.0 > .now { return existing.mergedWithAuthoritative(entry.1) }
        let credential = identity.components(separatedBy: ":").first ?? identity
        guard cooldownCredential != credential || cooldown <= .now else { return existing }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        do {
            let (data, response) = try await MDBListEnrichmentProvider.fetch(request)
            if response.statusCode == 429 || response.statusCode == 401 || response.statusCode == 403 {
                cooldownCredential = credential
                cooldown = Date.now.addingTimeInterval(response.value(forHTTPHeaderField: "Retry-After").flatMap(Double.init) ?? 300)
                return existing
            }
            guard response.statusCode == 200, !Task.isCancelled else { return existing }
            let values = try Self.decode(data)
            if !values.isEmpty {
                if cache.count >= 500 { cache.removeAll(keepingCapacity: true) }
                cache[identity] = (.now.addingTimeInterval(86400), values)
            }
            return existing.mergedWithAuthoritative(values)
        } catch { return existing } // Never print credential-bearing request errors.
    }

    private func credentialAndRoute(_ item: MediaItem) -> (String, URL)? {
        guard item.kind == .movie || item.kind == .series,
              let key = MDBListKeyStore(secureStore: KeychainStore(service: "com.frameplay.metadata")).load() else { return nil }
        let fingerprint = SHA256.hash(data: Data(key.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
        for namespace in ["imdb", "tmdb", "tvdb"] {
            guard let id = item.providerIDs.first(where: { $0.key.lowercased() == namespace })?.value,
                  !id.isEmpty, id.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }) else { continue }
            let route = "\(namespace)/\(item.kind == .movie ? "movie" : "show")/\(id)/"
            var url = URLComponents(string: "https://api.mdblist.com/" + route)!
            url.queryItems = [.init(name: "apikey", value: key)]
            return (fingerprint + ":" + route, url.url!)
        }
        return nil
    }

    static func decode(_ data: Data) throws -> [ExternalRating] {
        struct Entry: Decodable { let source: String; let value: Double?; let votes: Int? }
        struct Response: Decodable { let score: Double?; let ratings: [Entry]? }
        let response = try JSONDecoder().decode(Response.self, from: data)
        var ratings: [ExternalRating] = []
        for entry in response.ratings ?? [] {
            guard let value = entry.value, value >= 0 else { continue }
            let source: RatingSource
            let scale: RatingScale
            switch entry.source.lowercased() {
            case "imdb": source = .imdb; scale = .outOfTen
            case "tmdb": source = .tmdb; scale = .outOfTen
            case "letterboxd": source = .letterboxd; scale = .outOfFive
            case "metacritic": source = .metacritic; scale = .outOfHundred
            case "tomatoes", "rottentomatoes": source = .rottenTomatoes; scale = .percent
            case "tomatoesaudience", "rottentomatoesaudience": source = .rottenTomatoesAudience; scale = .percent
            default: continue
            }
            guard value <= scale.maximum else { continue }
            ratings.append(.init(source: source, value: value, scale: scale, ratingCount: entry.votes))
        }
        if let score = response.score, (0...100).contains(score) {
            ratings.append(.init(source: .provider, value: score, scale: .outOfHundred,
                providerDisplay: .init(sourceID: "mdblist", name: "MDBList", value: "\(Int(score.rounded()))/100", order: 0)))
        }
        return ratings
    }
}
#endif

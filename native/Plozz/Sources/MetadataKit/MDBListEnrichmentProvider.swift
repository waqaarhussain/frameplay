import CoreModels
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Direct, read-only MDBList integration. No server or bundled user credential.
public struct MDBListEnrichmentProvider: MetadataEnrichmentProvider {
    public let id = MetadataSource.mdblist
    public let capabilities: Set<MetadataCapability> = [.externalIDs, .canonicalText, .poster, .backdrop, .score]
    public let policy = ProviderPolicy(requestsPerSecond: 1, burst: 1, positiveTTL: 86400, negativeTTL: 3600)
    private let key: String?
    private let transport: @Sendable (URLRequest) async throws -> (Data, HTTPURLResponse)

    public init(key: String?, transport: @escaping @Sendable (URLRequest) async throws -> (Data, HTTPURLResponse) = Self.fetch) {
        self.key = key?.trimmingCharacters(in: .whitespacesAndNewlines)
        self.transport = transport
    }

    public static func fetch(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil
        let session = URLSession(configuration: configuration)
        defer { session.invalidateAndCancel() }
        let (data, response) = try await session.data(for: request)
        guard let response = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, response)
    }

    public func enrich(_ query: MetadataQuery, missing: Set<MetadataField>) async -> MetadataEnrichment {
        await enrichReporting(query, missing: missing).enrichment
    }

    public func enrichReporting(_ query: MetadataQuery, missing: Set<MetadataField>) async -> ProviderResponse {
        guard let key, !key.isEmpty, !missing.isEmpty,
              [MediaItemKind.movie, .series, .season, .episode].contains(query.kind), !Task.isCancelled else {
            return .init(enrichment: .init(), health: .empty)
        }
        let type = query.kind == .movie ? "movie" : "show"
        do {
            let identifiers = query.kind == .episode || query.kind == .season ? query.seriesScoped.providerIDs : query.providerIDs
            var route: String?
            for (namespace, remote) in [("Imdb", "imdb"), ("Tmdb", "tmdb"), ("Tvdb", "tvdb")] {
                if let value = identifiers.first(where: { $0.key.caseInsensitiveCompare(namespace) == .orderedSame })?.value,
                   !value.isEmpty, value.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }) {
                    route = "\(remote)/\(type)/\(value)/"
                    break
                }
            }
            if route == nil {
                guard !query.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return .init(enrichment: .init(), health: .empty) }
                var items = [URLQueryItem(name: "query", value: query.title), URLQueryItem(name: "limit", value: "10")]
                if let year = query.year { items.append(.init(name: "year", value: String(year))) }
                let data = try await request("search/\(type)", key: key, query: items)
                let search = try JSONDecoder().decode(Search.self, from: data)
                let matches = search.search.filter {
                    Self.normalized($0.title) == Self.normalized(query.title)
                        && (query.year == nil || $0.year == query.year) && ($0.type == nil || $0.type == type)
                }
                // Never silently choose between remakes or ambiguous same-name matches.
                guard matches.count == 1, let ids = matches.first?.ids,
                      let imdb = ids["imdbid"]?.string ?? ids["imdb"]?.string,
                      imdb.hasPrefix("tt"), imdb.dropFirst(2).allSatisfy(\.isNumber) else {
                    return .init(enrichment: .init(), health: .empty)
                }
                route = "imdb/\(type)/\(imdb)/"
            }
            let data = try await request(route!, key: key, query: [.init(name: "lang", value: query.artworkLanguage)])
            let title = try JSONDecoder().decode(Title.self, from: data)
            guard !Task.isCancelled else { return .init(enrichment: .init(), health: .failure(.transient)) }
            let result = Self.map(title, query: query, missing: missing)
            return .init(enrichment: result, health: result.isEmpty ? .empty : .ok)
        } catch let error as RequestFailure {
            return .init(enrichment: .init(), health: error.health)
        } catch {
            // Do not log the underlying error: its URL can contain the API key.
            return .init(enrichment: .init(), health: .failure(.transient))
        }
    }

    private func request(_ path: String, key: String, query: [URLQueryItem] = []) async throws -> Data {
        try Task.checkCancellation()
        var components = URLComponents(string: "https://api.mdblist.com/" + path)!
        components.queryItems = query + [.init(name: "apikey", value: key)]
        var request = URLRequest(url: components.url!)
        request.timeoutInterval = 12
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, response) = try await transport(request)
        switch response.statusCode {
        case 200: return data
        case 401, 403: throw RequestFailure(health: .failure(.unauthorized))
        case 404: throw RequestFailure(health: .empty)
        case 429: throw RequestFailure(health: .failure(.rateLimited(retryAfter: response.value(forHTTPHeaderField: "Retry-After").flatMap(Double.init))))
        default: throw RequestFailure(health: .failure(.transient))
        }
    }

    private struct RequestFailure: Error { let health: ProviderHealth }
    private static func normalized(_ title: String) -> String {
        title.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "en_US_POSIX"))
            .split(whereSeparator: { !$0.isLetter && !$0.isNumber }).joined(separator: " ")
    }
    private struct Search: Decodable { var search: [SearchTitle] }
    private struct SearchTitle: Decodable { var title: String; var year: Int?; var type: String?; var ids: [String: Scalar]? }
    struct Title: Decodable {
        var title: String?
        var description: String?
        var poster: String?
        var backdrop: String?
        var score: Double?
        var ids: [String: Scalar]?
        var genres: [Genre]?
    }
    enum Scalar: Decodable {
        case string(String), number(Int), null
        init(from decoder: Decoder) throws {
            let c = try decoder.singleValueContainer()
            if c.decodeNil() { self = .null }
            else if let value = try? c.decode(String.self) { self = .string(value) }
            else { self = .number(try c.decode(Int.self)) }
        }
        var string: String? { switch self { case .string(let s): s; case .number(let n): String(n); case .null: nil } }
    }
    enum Genre: Decodable {
        case name(String)
        init(from decoder: Decoder) throws {
            if let name = try? decoder.singleValueContainer().decode(String.self) { self = .name(name) }
            else { let values = try decoder.container(keyedBy: Keys.self); self = .name(try values.decode(String.self, forKey: .name)) }
        }
        enum Keys: String, CodingKey { case name }
        var value: String { switch self { case .name(let value): value } }
    }
    static func map(_ title: Title, query: MetadataQuery, missing: Set<MetadataField>) -> MetadataEnrichment {
        var result = MetadataEnrichment()
        let source = MetadataSource.mdblist
        func image(_ value: String?) -> URL? {
            guard let value, let url = URL(string: value), url.scheme == "https", url.host != nil else { return nil }
            return url
        }
        if missing.contains(.posterURL), let url = image(title.poster) { result.posterURL = .init(value: url, source: source) }
        if requestsBackdrop(missing), let url = image(title.backdrop) { result.backdropCandidates = [.init(value: url, source: source)] }
        // MDBList exposes title-level facts, never invent episode-specific details.
        if query.kind == .movie || query.kind == .series {
            if missing.contains(.title), let value = title.title, !value.isEmpty { result.title = .init(value: value, source: source) }
            if missing.contains(.overview), let value = title.description, !value.isEmpty { result.overview = .init(value: value, source: source) }
            if missing.contains(.genres), let values = title.genres?.map(\.value), !values.isEmpty { result.genres = .init(value: values, source: source) }
            if let score = title.score, (0...100).contains(score) { result.score = .init(value: score / 10, source: source) }
            for (namespace, remote) in [("Imdb", "imdb"), ("Tmdb", "tmdb"), ("Tvdb", "tvdb")] {
                if let value = title.ids?[remote]?.string { result.externalIDs[namespace] = .init(value: value, source: source) }
            }
        }
        return result
    }
}

#if os(iOS)
import CoreModels
import Foundation
import MetadataKit
import XCTest
@testable import AppShelliOS

final class FramePlayMDBListTests: XCTestCase {
    func testExactIDLoadsOnlineArtworkWithoutSearchAndNormalizesScore() async {
        let provider = MDBListEnrichmentProvider(key: "fixture-only") { request in
            XCTAssertEqual(request.url?.host, "api.mdblist.com")
            XCTAssertEqual(request.url?.path.trimmingCharacters(in: CharacterSet(charactersIn: "/")), "imdb/movie/tt0073195")
            let data = Data(#"{"title":"Jaws","description":"A shark story","score":86,"poster":"https://image.tmdb.org/t/p/original/poster.jpg","backdrop":"https://image.tmdb.org/t/p/original/backdrop.jpg","ids":{"imdb":"tt0073195","tmdb":578},"genres":[{"name":"Thriller"}]}"#.utf8)
            return (data, HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!)
        }
        let query = MetadataQuery(MediaItem(id: "test", title: "Jaws", kind: .movie, providerIDs: ["Imdb": "tt0073195"]))
        let result = await provider.enrichReporting(query, missing: [.posterURL, .homeHero, .overview, .genres])
        XCTAssertEqual(result.health, .ok)
        XCTAssertEqual(result.enrichment.posterURL?.source, .mdblist)
        XCTAssertEqual(result.enrichment.backdropCandidates.count, 1)
        XCTAssertEqual(result.enrichment.externalIDs["Tmdb"]?.value, "578")
        XCTAssertEqual(result.enrichment.overview?.value, "A shark story")
        XCTAssertEqual(result.enrichment.score?.value, 8.6)
        XCTAssertNil(result.enrichment.cast, "MDBList's documented response supplies no cast")
    }

    func testAmbiguousTitleNeverReceivesAnotherMoviesArtwork() async {
        let provider = MDBListEnrichmentProvider(key: "fixture-only") { request in
            XCTAssertEqual(request.url?.path, "/search/movie")
            let json = #"{"search":[{"title":"The Thing","year":1982,"ids":{"imdbid":"tt0084787"}},{"title":"The Thing","year":2011,"ids":{"imdbid":"tt0905372"}}]}"#
            return (Data(json.utf8), HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!)
        }
        let result = await provider.enrich(MetadataQuery(MediaItem(id: "test", title: "The Thing", kind: .movie)), missing: [.posterURL])
        XCTAssertTrue(result.isEmpty)
    }

    func testYearSelectsExactRemakeBeforeFetchingArtwork() async {
        let provider = MDBListEnrichmentProvider(key: "fixture-only") { request in
            let json: String
            if request.url?.path == "/search/movie" {
                XCTAssertTrue(request.url!.query!.contains("year=1982"))
                json = #"{"search":[{"title":"The Thing","year":1982,"ids":{"imdbid":"tt0084787"}},{"title":"The Thing","year":2011,"ids":{"imdbid":"tt0905372"}}]}"#
            } else {
                XCTAssertEqual(request.url?.path.trimmingCharacters(in: CharacterSet(charactersIn: "/")), "imdb/movie/tt0084787")
                json = #"{"title":"The Thing","poster":"https://image.tmdb.org/t/p/original/thing.jpg"}"#
            }
            return (Data(json.utf8), HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!)
        }
        var movie = MediaItem(id: "test", title: "The Thing", kind: .movie)
        movie.productionYear = 1982
        let result = await provider.enrich(MetadataQuery(movie), missing: [.posterURL])
        XCTAssertEqual(result.posterURL?.value.lastPathComponent, "thing.jpg")
    }

    func testRateLimitAndInvalidKeyRemainRetryableHealthStates() async {
        for status in [401, 429, 503] {
            let provider = MDBListEnrichmentProvider(key: "fixture-only") { request in
                (Data(), HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: ["Retry-After": "120"])!)
            }
            let query = MetadataQuery(MediaItem(id: "test", title: "Jaws", kind: .movie, providerIDs: ["Imdb": "tt0073195"]))
            let result = await provider.enrichReporting(query, missing: [.posterURL])
            let expected: ProviderHealth = status == 401 ? .failure(.unauthorized) : (status == 429 ? .failure(.rateLimited(retryAfter: 120)) : .failure(.transient))
            XCTAssertEqual(result.health, expected)
            XCTAssertTrue(result.enrichment.isEmpty)
        }
    }

    func testRatingsPreserveTheirOriginalScalesAndSkipNullScores() throws {
        let data = Data(#"{"score":86,"ratings":[{"source":"imdb","value":8.1,"votes":673852},{"source":"letterboxd","value":4.2},{"source":"tmdb","value":null},{"source":"metacritic","value":87}]}"#.utf8)
        let ratings = try FramePlayMDBListRatings.decode(data)
        XCTAssertEqual(ratings.first(where: { $0.source == .imdb })?.scale, .outOfTen)
        XCTAssertEqual(ratings.first(where: { $0.source == .imdb })?.ratingCount, 673852)
        XCTAssertEqual(ratings.first(where: { $0.source == .letterboxd })?.scale, .outOfFive)
        XCTAssertFalse(ratings.contains(where: { $0.source == .tmdb }))
        XCTAssertEqual(ratings.first(where: { $0.providerDisplay?.sourceID == "mdblist" })?.displayValue, "86/100")
    }

    func testUnconfiguredProviderNeverSendsARequest() async {
        let provider = MDBListEnrichmentProvider(key: nil) { _ in
            XCTFail("No key must mean no network request")
            throw URLError(.notConnectedToInternet)
        }
        let result = await provider.enrich(MetadataQuery(MediaItem(id: "test", title: "Jaws", kind: .movie)), missing: [.posterURL])
        XCTAssertTrue(result.isEmpty)
    }
}
#endif

#if os(iOS)
import AVFoundation
import CoreUI
import SwiftUI
import UIKit
import XCTest
@testable import AppShelliOS

@MainActor
final class FramePlayPresentationTests: XCTestCase {
    func testSampleUsesNativePublicHLSAndThirtySecondLimit() throws {
        for (sample, host) in [(FramePlaySample.dolby, "media.developer.dolby.com"),
                               (.apple, "devstreaming-cdn.apple.com")] {
            let url = try XCTUnwrap(sample.url)
            XCTAssertEqual(url.host, host)
            XCTAssertEqual(url.scheme, "https")
            XCTAssertEqual(url.pathExtension, "m3u8")
            let item = try XCTUnwrap(sample.makeItem())
            XCTAssertEqual(item.forwardPlaybackEndTime.seconds, 30, accuracy: 0.01)
            XCTAssertEqual(item.preferredPeakBitRate, 0)
            XCTAssertEqual(item.preferredMaximumResolution, CGSize(width: 3840, height: 2160))
        }
    }

    func testSleepTimerExpiresOnceAndCanBeCancelled() {
        let model = FramePlayPlaybackToolsModel()
        let now = Date(timeIntervalSince1970: 1_000)
        model.setSleep(minutes: 15, now: now)
        XCTAssertFalse(model.consumeExpiredSleep(now: now.addingTimeInterval(899)))
        XCTAssertTrue(model.consumeExpiredSleep(now: now.addingTimeInterval(900)))
        XCTAssertFalse(model.consumeExpiredSleep(now: now.addingTimeInterval(901)))
        model.setSleep(minutes: 30, now: now)
        model.setSleep(minutes: 0, now: now)
        XCTAssertNil(model.sleepDeadline)
    }

    func testRepeatRejectsInvalidBoundsAndDoesNotCompeteWithSeeking() {
        let model = FramePlayPlaybackToolsModel()
        model.beginRepeat(at: .nan)
        XCTAssertNil(model.repeatStart)
        model.beginRepeat(at: 12)
        model.finishRepeat(at: 11)
        XCTAssertNil(model.repeatEnd)
        model.finishRepeat(at: 24)
        XCTAssertNil(model.repeatTarget(at: 23, isSeeking: false))
        XCTAssertNil(model.repeatTarget(at: 25, isSeeking: true))
        XCTAssertEqual(model.repeatTarget(at: 25, isSeeking: false), 12)
        model.isRepeatSeekPending = true
        XCTAssertNil(model.repeatTarget(at: 25, isSeeking: false))
        model.clearRepeat()
        XCTAssertNil(model.repeatEnd)
    }

    func testCatalogueKeepsAllScopesAndNativeFeatureEntries() {
        let groups = FramePlayFeatureCatalogue.groups
        XCTAssertEqual(groups.flatMap(\.features).count, 180)
        XCTAssertTrue(groups.flatMap(\.features).contains("AirPlay video routing"))
        XCTAssertTrue(groups.flatMap(\.features).contains("iCloud profile sync"))
        XCTAssertEqual(Set(groups.map(\.scope)), ["Web player", "Native source", "Apple setup", "Service setup"])
    }

    func testHeaderHeroAndFullWidthTabsRenderOnPhoneAndTablet() async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let previous = scene.windows.first(where: \.isKeyWindow)
        defer { previous?.makeKeyAndVisible() }
        for size in [CGSize(width: 390, height: 844), CGSize(width: 834, height: 1194)] {
            let observations = FramePlayGeometryProbe()
            let page = VStack(spacing: 0) {
                PlozziOSHomeScrollView(heroActive: true, showsPageActions: true) {
                    LinearGradient(colors: [.blue, .green], startPoint: .top, endPoint: .bottom)
                        .frame(height: 390)
                        .overlay(alignment: .bottomLeading) {
                            VStack(alignment: .leading, spacing: 12) {
                                Text(verbatim: "FramePlay sample").font(.largeTitle.bold())
                                Button("Play", systemImage: "play.fill") {}
                            }
                            .padding(24).foregroundStyle(.white)
                        }
                        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: {
                            observations.hero = $0
                        }
                } rows: {
                    Text("Continue Watching").font(.title2.bold()).frame(maxWidth: .infinity, alignment: .leading)
                        .padding(20)
                } pageActions: {
                    PlozziOSHomePageActions(showsAudio: false, isMuted: true,
                        onToggleMute: {}, onShowSettings: {}, onAddSource: {})
                        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: {
                            observations.header = $0
                        }
                }
                FramePlayTabBar(items: ["Home", "Movies", "TV Shows", "Sources"], selection: .constant("Home")) {
                    Label($0, systemImage: "house")
                }
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: {
                    observations.tabs = $0
                }
            }
            .environment(\.themePalette, .dark)
            .preferredColorScheme(.dark)
            .background(Color(red: 0.055, green: 0.063, blue: 0.078))
            let host = UIHostingController(rootView: page)
            host.safeAreaRegions = []
            let window = UIWindow(windowScene: scene)
            window.frame = CGRect(origin: .zero, size: size)
            window.rootViewController = host
            window.makeKeyAndVisible()
            host.view.frame = window.bounds
            host.view.setNeedsLayout()
            host.view.layoutIfNeeded()
            defer { window.isHidden = true; window.rootViewController = nil }
            let deadline = ContinuousClock.now.advanced(by: .seconds(5))
            while (observations.hero.width == 0 || observations.header.width == 0 || observations.tabs.width == 0)
                    && ContinuousClock.now < deadline {
                await Task.yield()
                window.layoutIfNeeded()
            }
            XCTAssertGreaterThan(observations.hero.width, 0)
            XCTAssertEqual(observations.hero.width, size.width - 40, accuracy: 2)
            XCTAssertGreaterThanOrEqual(observations.hero.minY, observations.header.maxY)
            XCTAssertEqual(observations.tabs.width, size.width, accuracy: 2)
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let image = UIGraphicsImageRenderer(bounds: window.bounds, format: format).image { _ in
                XCTAssertTrue(window.drawHierarchy(in: window.bounds, afterScreenUpdates: true))
            }
            let pixels = try XCTUnwrap(image.cgImage?.dataProvider?.data) as Data
            XCTAssertGreaterThan(Set(pixels).count, 10, "Require rendered content, not a blank capture")
            let attachment = XCTAttachment(image: image)
            attachment.name = "FramePlay-\(Int(size.width))x\(Int(size.height))"
            attachment.lifetime = .keepAlways
            add(attachment)
        }
    }
}

@MainActor private final class FramePlayGeometryProbe {
    var header: CGRect = .zero
    var hero: CGRect = .zero
    var tabs: CGRect = .zero
}
#endif

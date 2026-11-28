#if os(iOS)
import CoreUI
import FeatureHomeCore
import SwiftUI
import UIKit

extension HomePresentationRow {
    var showsHomeMedia: Bool {
        switch source {
        case let .home(row):
            !row.items.isEmpty || (!row.libraries.isEmpty && row.loadingPlaceholderCount == 0)
        case let .library(row):
            row.failure == nil && row.issue == nil && !row.section.items.isEmpty
                && (!row.isLoading || row.collectionCardStyle == .featured)
        case let .liveTV(channels):
            !channels.isEmpty
        }
    }
}

enum PlozziOSHomeContentEntrance {
    case initial, waiting, revealed

    var opacity: Double { self == .waiting ? 0 : 1 }
}

struct PlozziOSObserveHomeContent: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.plozzHomeEntranceReady) private var profileEntrance
    @Binding var entrance: PlozziOSHomeContentEntrance
    let visibleContent: Bool?

    func body(content: Content) -> some View {
        content.onChange(of: visibleContent, initial: true) { _, hasMedia in
            guard let hasMedia, entrance != .revealed else { return }
            if hasMedia {
                // The profile overlay owns the reveal; don't uncover a second fade.
                let fades = entrance == .waiting && !reduceMotion && profileEntrance == nil
                withAnimation(fades ? .easeOut(duration: 0.35) : nil) { entrance = .revealed }
            } else {
                entrance = .waiting
            }
        }
    }
}

struct PlozziOSHomeScrollView<Hero: View, Rows: View, PageActions: View>: View {
    @Environment(\.plozzMetrics) private var metrics
    @State private var viewportWidth: CGFloat = 0
    @State private var windowTop: CGFloat?
    let heroActive: Bool
    let showsPageActions: Bool
    let mediaOpacity: Double
    let hero: Hero
    let rows: Rows
    let pageActions: PageActions

    init(
        heroActive: Bool,
        showsPageActions: Bool = false,
        mediaOpacity: Double = 1,
        @ViewBuilder hero: () -> Hero,
        @ViewBuilder rows: () -> Rows,
        @ViewBuilder pageActions: () -> PageActions = { EmptyView() }
    ) {
        self.heroActive = heroActive
        self.showsPageActions = showsPageActions
        self.mediaOpacity = mediaOpacity
        self.hero = hero()
        self.rows = rows()
        self.pageActions = pageActions()
    }

    var body: some View {
        if showsPageActions {
            // Underlap the complete container inset in the hero's first layout.
            // Only the scrolling controls need the unobstructed window inset.
            GeometryReader { proxy in
                styledScroll(safeAreaTop: proxy.safeAreaInsets.top)
            }
            .background {
                PlozziOSWindowSafeAreaTopReader { windowTop = $0 }
                    .frame(width: 0, height: 0)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .background {
                HomeNavigationBarReturnFade().frame(width: 0, height: 0)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        } else {
            styledScroll(safeAreaTop: 0)
        }
    }

    @ViewBuilder
    private func styledScroll(safeAreaTop: CGFloat) -> some View {
        if #available(iOS 26.0, *) {
            scrollContent(safeAreaTop: safeAreaTop)
                .scrollEdgeEffectStyle(heroActive && !showsPageActions ? .soft : .automatic, for: .top)
        } else {
            scrollContent(safeAreaTop: safeAreaTop)
        }
    }

    private func scrollContent(safeAreaTop: CGFloat) -> some View {
        ScrollView {
            // Eager vertical sizing avoids estimated heights changing during scrolling.
            VStack(alignment: .leading, spacing: PlozziOSMediaRailLayout.sectionGap(metrics: metrics)) {
                if showsPageActions {
                    pageActions
                        .padding(.top, max(0, (windowTop ?? safeAreaTop) - safeAreaTop))
                }
                if heroActive {
                    hero.opacity(mediaOpacity)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay {
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .strokeBorder(Color.white.opacity(0.12), lineWidth: 1)
                        }
                        .padding(.horizontal, 20)
                        .accessibilityIdentifier("frameplay-home-hero-card")
                }
                rows.opacity(mediaOpacity)
            }
            .padding(.bottom)
            .environment(\.plozziOSHomeViewportWidth, viewportWidth)
            .plozzDesktopMediaRailLayout()
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { viewportWidth = $0 }
        // Keep a native scroll boundary even when the artwork extends behind the bar.
        .ignoresSafeArea(.container, edges: [])
        .modifier(PlozziOSReducedTransparencyScrollFade(enabled: heroActive))
        .background {
            if UIDevice.current.userInterfaceIdiom != .phone {
                PlozziOSStationaryNavigationSource()
                    .frame(width: 0, height: 0)
            }
        }
    }
}

/// Compact Home has no bar items of its own. Let the native pop scrub the
/// outgoing chrome's opacity; UIKit still owns Back, its actions and its gesture.
private struct HomeNavigationBarReturnFade: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Controller { Controller() }
    func updateUIViewController(_ controller: Controller, context: Context) {}

    final class Controller: UIViewController {
        override func viewWillAppear(_ animated: Bool) {
            super.viewWillAppear(animated)
            guard animated, let navigation = navigationController,
                  let transition = transitionCoordinator, transition.isInteractive,
                  let home = transition.viewController(forKey: .to),
                  home === navigation.viewControllers.first, let parent,
                  sequence(first: parent, next: \.parent).contains(where: { $0 === home })
            else { return }
            let bar = navigation.navigationBar
            let previousAlpha = bar.alpha
            // Restore the same instance and its original value on either outcome;
            // do not set appearances, delegates, or per-tab navigation state.
            transition.animate(alongsideTransition: { _ in
                bar.alpha = 0
            }, completion: { _ in
                bar.alpha = previousAlpha
            })
        }
    }
}

struct PlozziOSHomePageActions: View {
    @Environment(\.themePalette) private var palette
    @Environment(\.framePlayOpenSearch) private var openSearch
    @State private var showingFeatures = false
    let showsAudio: Bool
    let isMuted: Bool
    let onToggleMute: () -> Void
    let onShowSettings: () -> Void
    var onAddSource: (() -> Void)? = nil

    var body: some View {
        HStack(spacing: 16) {
            HStack(spacing: 9) {
                Image(systemName: "play.fill").foregroundStyle(FramePlayChrome.accent)
                Text(verbatim: "FramePlay").font(.title3.weight(.bold))
            }
            .accessibilityElement(children: .combine)
            Spacer(minLength: 8)
            if showsAudio {
                PlozziOSHeroAudioMuteToolbarButton(isMuted: isMuted, onToggle: onToggleMute)
            }
            Button(action: openSearch) { Image(systemName: "magnifyingglass") }
                .accessibilityLabel("Search")
            Menu {
                Button(action: onShowSettings) { Label("Settings", systemImage: "gearshape") }
                Button { showingFeatures = true } label: {
                    Label("Features", systemImage: "checklist")
                }
            } label: { Image(systemName: "gearshape") }
                .accessibilityLabel("Settings and features")
            if let onAddSource {
                Button(action: onAddSource) {
                    Image(systemName: "plus").frame(width: 38, height: 38)
                        .background(FramePlayChrome.buttonFill, in: RoundedRectangle(cornerRadius: 8))
                }
                .accessibilityLabel("Add source")
            }
        }
        .font(.title3)
        .foregroundStyle(palette.primaryText)
        .buttonStyle(.plain)
        .padding(.horizontal, 20)
        .frame(minHeight: 64)
        .background(palette.backgroundBase)
        .overlay(alignment: .bottom) { palette.separator.frame(height: 1) }
        .sheet(isPresented: $showingFeatures) { FramePlayFeatureCatalogue() }
    }
}

struct PlozziOSReducedTransparencyScrollFade: ViewModifier {
    @Environment(\.accessibilityReduceTransparency) private var systemReduceTransparency
    @Environment(\.plozzReduceTransparency) private var reduceTransparency
    @Environment(\.plozziOSIsRunningOnMac) private var isRunningOnMac
    @Environment(\.themePalette) private var palette
    @State private var safeAreaTop: CGFloat = 0
    @State private var scrolledFraction: CGFloat = 0
    var enabled = true

    func body(content: Content) -> some View {
        content
            .onScrollGeometryChange(for: CGFloat.self) { geometry in
                min(max((geometry.contentOffset.y + geometry.contentInsets.top) / 64, 0), 1)
            } action: { _, fraction in
                scrolledFraction = fraction
            }
            .overlay(alignment: .top) {
                if #available(iOS 26.0, *), enabled, !isRunningOnMac,
                   systemReduceTransparency || reduceTransparency {
                    // Protect status text without restoring the opaque native edge
                    // over the hero. The artwork remains untouched at scroll origin.
                    LinearGradient(
                        stops: [
                            .init(color: palette.backgroundBase, location: 0),
                            .init(color: palette.backgroundBase, location: safeAreaTop / (safeAreaTop + 44)),
                            .init(color: palette.backgroundBase.opacity(0), location: 1)
                        ],
                        startPoint: .top, endPoint: .bottom
                    )
                    .frame(height: safeAreaTop + 44)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .ignoresSafeArea(.container, edges: .top)
                    .opacity(scrolledFraction)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
                }
            }
            .background {
                PlozziOSWindowSafeAreaTopReader { safeAreaTop = $0 }
                    .frame(width: 0, height: 0)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
    }
}

#endif

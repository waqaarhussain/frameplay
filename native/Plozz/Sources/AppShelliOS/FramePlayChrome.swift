#if os(iOS)
import CoreUI
import SwiftUI

/// FramePlay presentation only. Source/profile routing remains in the native shell.
enum FramePlayChrome {
    static let accent = Color(red: 0.322, green: 0.875, blue: 0.753)
    static let buttonFill = Color(red: 0.082, green: 0.353, blue: 0.314)
}

extension EnvironmentValues {
    @Entry var framePlayOpenSearch: () -> Void = {}
}

struct FramePlayTabBar<Item: Hashable, ItemLabel: View>: View {
    let items: [Item]
    @Binding var selection: Item
    let label: (Item) -> ItemLabel
    @Environment(\.themePalette) private var palette

    init(items: [Item], selection: Binding<Item>, @ViewBuilder label: @escaping (Item) -> ItemLabel) {
        self.items = items
        _selection = selection
        self.label = label
    }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            buttons
            ScrollView(.horizontal) { buttons }
                .scrollIndicators(.hidden)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("frameplay-tab-overflow")
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 7)
        .background(palette.cardOpaqueSurface)
        .overlay(alignment: .top) { palette.separator.frame(height: 1) }
        .accessibilityIdentifier("frameplay-tab-bar")
    }

    private var buttons: some View {
        HStack(spacing: 0) {
            ForEach(items, id: \.self) { item in
                Button { selection = item } label: {
                    label(item)
                        .labelStyle(FramePlayTabLabelStyle())
                        .foregroundStyle(selection == item ? FramePlayChrome.accent : palette.secondaryText)
                        .frame(minWidth: 66, maxWidth: .infinity, minHeight: 48)
                        .padding(.horizontal, 5)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selection == item ? .isSelected : [])
            }
        }
    }
}

private struct FramePlayTabLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        VStack(spacing: 5) {
            configuration.icon.font(.system(size: 21, weight: .medium))
            configuration.title.font(.caption).lineLimit(1)
        }
    }
}
#endif

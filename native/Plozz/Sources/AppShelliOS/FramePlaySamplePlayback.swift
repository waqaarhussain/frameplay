#if os(iOS)
import AVFoundation
import AVKit
import CoreUI
import SwiftUI

/// A public, account-free device playback diagnostic. The AVPlayer path uses
/// iOS's hardware video decoder and native HLS adaptation, not a web view.
struct FramePlaySampleButton: View {
    @State private var showingSample = false

    var body: some View {
        Button {
            showingSample = true
        } label: {
            Label("Test Dolby Vision & Atmos", systemImage: "play.rectangle.fill")
                .plozzPageActionLabel()
        }
        .plozzPageActionButton(role: .secondary)
        .accessibilityIdentifier("frameplay-sample-playback")
        .fullScreenCover(isPresented: $showingSample) {
            FramePlaySamplePlaybackView()
        }
    }
}

enum FramePlaySample: String, CaseIterable, Identifiable {
    case dolby, apple
    var id: Self { self }
    var name: String {
        switch self {
        case .dolby: "Dolby Vision + Atmos"
        case .apple: "Apple cinema trailer"
        }
    }
    var url: URL? {
        switch self {
        case .dolby:
            URL(string: "https://media.developer.dolby.com/DolbyVision_Atmos/profile5_HLS/master.m3u8")
        case .apple:
            URL(string: "https://devstreaming-cdn.apple.com/videos/streaming/examples/adv_dv_atmos/main.m3u8")
        }
    }

    @MainActor
    func makeItem() -> AVPlayerItem? {
        guard let url else { return nil }
        let item = AVPlayerItem(url: url)
        item.forwardPlaybackEndTime = CMTime(seconds: 30, preferredTimescale: 600)
        item.preferredPeakBitRate = 0
        item.preferredMaximumResolution = CGSize(width: 3840, height: 2160)
        return item
    }
}

@MainActor
private struct FramePlaySamplePlaybackView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var player = AVPlayer()
    @State private var sample: FramePlaySample = .dolby
    @State private var status = "Connecting…"
    @State private var resolution: String?
    @State private var hasError = false


    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                VideoPlayer(player: player)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(.black)
                VStack(alignment: .leading, spacing: 12) {
                    Picker("Test clip", selection: $sample) {
                        ForEach(FramePlaySample.allCases) { clip in
                            Text(clip.name).tag(clip)
                        }
                    }
                    .pickerStyle(.menu)
                    HStack {
                        Text(status)
                        Spacer()
                        if let resolution { Text(resolution).monospacedDigit() }
                    }
                    .font(.subheadline)
                    .foregroundStyle(hasError ? Color.orange : Color.secondary)
                    Text("30-second device test · Adaptive HLS · Native iOS playback. HDR and Atmos output depend on your device and audio route.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Button {
                        startSample()
                    } label: {
                        Label(hasError ? "Retry playback" : "Play from beginning", systemImage: "arrow.counterclockwise")
                    }
                    .buttonStyle(.borderedProminent)
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 16)
            }
            .background(Color.black)
            .navigationTitle("Playback test")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .preferredColorScheme(.dark)
        .tint(Color(red: 0.322, green: 0.875, blue: 0.753))
        .onAppear { startSample() }
        .onChange(of: sample) { _, _ in startSample() }
        .onDisappear {
            player.pause()
            player.replaceCurrentItem(with: nil)
        }
        .task {
            while !Task.isCancelled {
                if let item = player.currentItem {
                    let size = item.presentationSize
                    resolution = size.width > 0 && size.height > 0
                        ? "\(Int(size.width)) × \(Int(size.height))" : nil
                    hasError = item.status == .failed
                    if hasError {
                        status = "Could not play this stream. Try the other clip."
                    } else if item.currentTime().seconds >= 29.9 {
                        status = "Test complete"
                    } else if player.timeControlStatus == .playing {
                        status = "Playing"
                    } else if item.status == .readyToPlay && player.timeControlStatus == .paused {
                        status = "Paused"
                    } else {
                        status = "Buffering…"
                    }
                }
                try? await Task.sleep(for: .milliseconds(500))
            }
        }
    }

    private func startSample() {
        guard let item = sample.makeItem() else {
            hasError = true
            status = "Invalid sample URL"
            return
        }
        player.pause()
        resolution = nil
        hasError = false
        status = "Connecting…"
        player.replaceCurrentItem(with: item)
        player.allowsExternalPlayback = true
        player.play()
    }
}
#endif

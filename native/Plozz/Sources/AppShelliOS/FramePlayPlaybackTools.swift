#if os(iOS)
import CoreUI
import FeaturePlayback
import Foundation
import Observation
import SwiftUI

@MainActor @Observable
final class FramePlayPlaybackToolsModel {
    var isPresented = false
    var sleepDeadline: Date?
    var repeatStart: TimeInterval?
    var repeatEnd: TimeInterval?
    var message = "Choose the start and end of a scene."
    var isRepeatSeekPending = false

    func beginRepeat(at seconds: TimeInterval) {
        guard seconds.isFinite, seconds >= 0 else { return }
        repeatStart = seconds
        repeatEnd = nil
        message = "Start saved. Choose the end of the scene."
    }

    func finishRepeat(at seconds: TimeInterval) {
        guard let repeatStart, seconds.isFinite, seconds > repeatStart + 0.25 else {
            message = "Choose the end after the start of the scene."
            return
        }
        repeatEnd = seconds
        message = "Scene repeat is on."
    }

    func clearRepeat() {
        repeatStart = nil
        repeatEnd = nil
        message = "Choose the start and end of a scene."
    }

    func setSleep(minutes: Int, now: Date = .now) {
        sleepDeadline = minutes > 0 ? now.addingTimeInterval(Double(minutes) * 60) : nil
    }

    func consumeExpiredSleep(now: Date = .now) -> Bool {
        guard let deadline = sleepDeadline, now >= deadline else { return false }
        sleepDeadline = nil
        return true
    }

    func repeatTarget(at seconds: TimeInterval, isSeeking: Bool) -> TimeInterval? {
        guard !isSeeking, !isRepeatSeekPending,
              let start = repeatStart, let end = repeatEnd,
              seconds.isFinite, seconds >= end else { return nil }
        return start
    }
}

struct FramePlayPlaybackToolsButton: View {
    @Bindable var model: FramePlayPlaybackToolsModel
    let viewModel: PlayerViewModel

    private var canSeek: Bool {
        viewModel.controls.duration.isFinite && viewModel.controls.duration > 0
    }

    var body: some View {
        Button { model.isPresented = true } label: {
            Image(systemName: "ellipsis")
                .font(.title3.weight(.semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .background(.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 10))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Playback options")
        .accessibilityIdentifier("frameplay-playback-options")
        .sheet(isPresented: $model.isPresented) {
            NavigationStack {
                Form {
                    Section {
                        Menu {
                            Button("Off") { model.setSleep(minutes: 0) }
                            ForEach([15, 30, 45, 60], id: \.self) { minutes in
                                Button("\(minutes) minutes") { model.setSleep(minutes: minutes) }
                            }
                        } label: {
                            HStack {
                                Text("Sleep timer")
                                Spacer()
                                if let deadline = model.sleepDeadline {
                                    Text(timerInterval: Date.now...max(.now, deadline), countsDown: true)
                                        .monospacedDigit().foregroundStyle(.secondary)
                                } else { Text("Off").foregroundStyle(.secondary) }
                            }
                        }
                    } footer: {
                        Text("Pauses playback when the timer finishes.")
                    }
                    Section("A–B repeat") {
                        Button("Set scene start") { model.beginRepeat(at: viewModel.controls.currentSeconds) }
                            .disabled(!canSeek)
                        Button("Set scene end") {
                            model.finishRepeat(at: viewModel.controls.currentSeconds)
                            if let start = model.repeatStart, model.repeatEnd != nil {
                                Task { await viewModel.seek(to: start) }
                            }
                        }
                        .disabled(!canSeek || model.repeatStart == nil)
                        Button("Clear scene repeat") { model.clearRepeat() }
                        Text(verbatim: model.message).foregroundStyle(.secondary)
                    }
                    Section {
                        Text("Picture sizing, playback speed, versions, audio and subtitles remain in the native player menus. Queue and episode controls follow the current source.")
                            .foregroundStyle(.secondary)
                    }
                }
                .navigationTitle("Playback options")
                .navigationBarTitleDisplayMode(.inline)
                .tint(FramePlayChrome.accent)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done") { model.isPresented = false }
                    }
                }
            }
        }
    }
}

struct FramePlayPlaybackToolsMonitor: ViewModifier {
    let model: FramePlayPlaybackToolsModel
    let viewModel: PlayerViewModel
    @Environment(\.scenePhase) private var scenePhase
    @State private var repeatTask: Task<Void, Never>?

    func body(content: Content) -> some View {
        content
            .onChange(of: viewModel.controls.currentSeconds) { _, seconds in
                pauseIfExpired()
                if let target = model.repeatTarget(at: seconds,
                    isSeeking: viewModel.controls.isSeeking || viewModel.controls.isScrubbing) {
                    model.isRepeatSeekPending = true
                    let source = viewModel.currentMediaSourceID
                    repeatTask?.cancel()
                    repeatTask = Task { @MainActor in
                        defer { model.isRepeatSeekPending = false }
                        guard !Task.isCancelled, source == viewModel.currentMediaSourceID else { return }
                        await viewModel.seek(to: target)
                    }
                }
            }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { pauseIfExpired() }
            }
            .onChange(of: viewModel.currentMediaSourceID) { _, _ in
                repeatTask?.cancel()
                model.isRepeatSeekPending = false
                model.clearRepeat()
            }
            .onDisappear { repeatTask?.cancel() }
            .task(id: model.sleepDeadline) {
                guard model.sleepDeadline != nil else { return }
                while !Task.isCancelled && model.sleepDeadline != nil {
                    pauseIfExpired()
                    do { try await Task.sleep(for: .seconds(1)) } catch { return }
                }
            }
    }

    private func pauseIfExpired() {
        if model.consumeExpiredSleep() { viewModel.setPaused(true) }
    }
}
#endif

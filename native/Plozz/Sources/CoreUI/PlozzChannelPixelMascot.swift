#if canImport(SwiftUI)
import SwiftUI

struct PlozzChannelPixelMascot: Shape {
    func path(in rect: CGRect) -> Path {
        let size = min(rect.width, rect.height)
        let x = rect.midX - size * 0.18
        let y = rect.midY
        var path = Path()
        path.move(to: CGPoint(x: x, y: y - size * 0.38))
        path.addLine(to: CGPoint(x: x + size * 0.64, y: y))
        path.addLine(to: CGPoint(x: x, y: y + size * 0.38))
        path.closeSubpath()
        return path
    }
}
#endif

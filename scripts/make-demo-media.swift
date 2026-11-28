import AVFoundation
import AppKit
import UniformTypeIdentifiers

let out = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "backend/app/demo_assets", isDirectory: true)
try! FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

let width = 640, height = 360, fps = 15, seconds = 12
let captions = [
    "Walking home after dark",
    "Someone starts following",
    "\"Rohan, stop following me\"",
    "A grey car waits nearby",
    "\"Bachao! Help me\"",
    "SOS active, recording to the cloud",
]

func draw(_ context: CGContext, time: Double, caption: String) {
    let graphics = NSGraphicsContext(cgContext: context, flipped: false)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = graphics
    NSColor(red: 0.06, green: 0.05, blue: 0.10, alpha: 1).setFill()
    NSRect(x: 0, y: 0, width: width, height: height).fill()
    NSColor(red: 0.94, green: 0.44, blue: 0.36, alpha: 1).setFill()
    NSRect(x: 0, y: height - 56, width: width, height: 56).fill()
    for bar in 0..<28 {
        let level = abs(sin(time * 3 + Double(bar) * 0.7)) * 56 + 8
        NSColor(red: 0.72, green: 0.61, blue: 0.94, alpha: 1).setFill()
        NSBezierPath(roundedRect: NSRect(x: 100 + Double(bar) * 16, y: 112 - level / 2, width: 8, height: level), xRadius: 4, yRadius: 4).fill()
    }
    func text(_ value: String, _ size: CGFloat, _ color: NSColor, _ y: CGFloat) {
        let attributes: [NSAttributedString.Key: Any] = [.font: NSFont.boldSystemFont(ofSize: size), .foregroundColor: color]
        let measured = value.size(withAttributes: attributes)
        value.draw(at: NSPoint(x: (CGFloat(width) - measured.width) / 2, y: y), withAttributes: attributes)
    }
    text("SAMPLE RECORDING · COMPUTER DRAWN · NOT REAL FOOTAGE", 17, .black, CGFloat(height - 39))
    text(caption, 28, .white, 206)
    text(String(format: "00:%02d", Int(time)), 20, NSColor(white: 0.75, alpha: 1), 28)
    NSGraphicsContext.restoreGraphicsState()
}

final class Segments: NSObject, AVAssetWriterDelegate {
    var count = 0
    let folder: URL
    init(folder: URL) { self.folder = folder }
    func assetWriter(_ writer: AVAssetWriter, didOutputSegmentData data: Data, segmentType: AVAssetSegmentType, segmentReport: AVAssetSegmentReport?) {
        if segmentType == .initialization {
            try! data.write(to: folder.appendingPathComponent("init.mp4"))
            return
        }
        let duration = segmentReport?.trackReports.first?.duration.seconds ?? 2
        let name = String(format: "seg-%05d-%04d.m4s", count, Int((duration * 1000).rounded()))
        try! data.write(to: folder.appendingPathComponent(name))
        count += 1
    }
}

let delegate = Segments(folder: out)
let writer = AVAssetWriter(contentType: UTType(AVFileType.mp4.rawValue)!)
writer.outputFileTypeProfile = .mpeg4AppleHLS
writer.preferredOutputSegmentInterval = CMTime(seconds: 2, preferredTimescale: 1)
writer.initialSegmentStartTime = .zero
writer.delegate = delegate
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 160_000, AVVideoMaxKeyFrameIntervalKey: fps * 2],
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32ARGB,
    kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
])
writer.add(input)
guard writer.startWriting() else { fatalError("\(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

func render(_ buffer: CVPixelBuffer, time: Double, caption: String) {
    CVPixelBufferLockBaseAddress(buffer, [])
    let context = CGContext(
        data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height, bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue)!
    draw(context, time: time, caption: caption)
    CVPixelBufferUnlockBaseAddress(buffer, [])
}

for frame in 0..<(fps * seconds) {
    while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.01) }
    var buffer: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
    let time = Double(frame) / Double(fps)
    render(buffer!, time: time, caption: captions[min(Int(time / 2), captions.count - 1)])
    adaptor.append(buffer!, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: CMTimeScale(fps)))
}
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()

let still = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
draw(NSGraphicsContext(bitmapImageRep: still)!.cgContext, time: 7, caption: "Gesture captured (sample moment)")
try! still.representation(using: .jpeg, properties: [.compressionFactor: 0.75])!.write(to: out.appendingPathComponent("shot-00001.jpg"))
print("status \(writer.status.rawValue), segments \(delegate.count)")

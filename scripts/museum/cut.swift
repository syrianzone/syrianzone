import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers
// cut <in> <out.png>: the foreground of a picture as a grey mask, at the picture's own size.
let a = CommandLine.arguments
guard let source = CIImage(contentsOf: URL(fileURLWithPath: a[1]), options: [.applyOrientationProperty: true]) else { print("cannot read"); exit(1) }
let request = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(ciImage: source)
try handler.perform([request])
guard let found = request.results?.first else { print("nothing found"); exit(2) }
let mask = try found.generateScaledMaskForImage(forInstances: found.allInstances, from: handler)
let image = CIImage(cvPixelBuffer: mask)
let context = CIContext()
let grey = context.createCGImage(image, from: image.extent, format: .L8, colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!)!
let out = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(out, grey, nil)
CGImageDestinationFinalize(out)
print("ok", found.allInstances.count, grey.width, grey.height)

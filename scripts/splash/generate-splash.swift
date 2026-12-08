// ============================================================
// Dreamy Stories splash asset generator (macOS, CoreGraphics only)
//
//   swift scripts/splash/generate-splash.swift [--preview <dir>]
//
// Writes, relative to the project root:
//   assets/images/splash-logo.png          iOS composition: the app icon
//                                          (assets/images/icon.png, drawn
//                                          unmodified) in a soft violet and
//                                          gold glow, with the wordmark.
//                                          1200px square = 300pt @4x.
//   assets/images/splash-logo-android.png  Android 12+ splash icon (same
//                                          lockup, sized to stay inside the
//                                          circular mask). 1024px = 192dp.
//   assets/splash/native/…                 The exact-size native files
//                                          (iOS @1x/@2x/@3x, Android mdpi→xxxhdpi
//                                          on the 288dp canvas), copied in by
//                                          plugins/withSplashNativeAssets.js.
//
// One design: the splash is the same night design whatever the device or App
// Appearance, so the OS launch screen and every later phase match
// (docs/SPLASH_APPEARANCE.md).
//
// All PNGs are transparent with straight (un-premultiplied) alpha; the glows
// fade to nothing at the edges, so they sit seamlessly on the night background
// (splashNight below = SPLASH_BACKGROUND in src/utils/appearanceScheme.ts).
// Why pre-render native sizes: Expo's prebuild resizer (@expo/image-utils,
// jimp path) premultiplies semi-transparent pixels and never undoes it, which
// turns the soft glow into a grey smudge.
// Wordmark font: Cormorant Garamond (SIL OFL 1.1, see fonts/OFL.txt).
// ============================================================

import CoreGraphics
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

// MARK: - Palette (sampled from assets/images/icon.png)

func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
  CGColor(
    srgbRed: CGFloat((hex >> 16) & 0xFF) / 255,
    green: CGFloat((hex >> 8) & 0xFF) / 255,
    blue: CGFloat(hex & 0xFF) / 255,
    alpha: a)
}

/// Splash background: the deep blue-violet of the icon's night sky.
let splashNight: UInt32 = 0x121452
/// Violet from the icon's lower sky, for the broad background bloom.
let violet: UInt32 = 0x5A3C92
/// Warm gold glow, from the icon's moon and pages.
let moonGlow: UInt32 = 0xF6C985
/// Wordmark: pale candle-gold, readable on the night background.
let wordGold: UInt32 = 0xF6DFAE

// MARK: - Paths

let scriptDir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let projectRoot = scriptDir.deletingLastPathComponent().deletingLastPathComponent()
let fontsDir = scriptDir.appendingPathComponent("fonts")

// MARK: - Fonts (variable font, pinned weight)

func loadFont(_ file: String, size: CGFloat, weight: CGFloat) -> CTFont {
  let url = fontsDir.appendingPathComponent(file) as CFURL
  guard let descs = CTFontManagerCreateFontDescriptorsFromURL(url) as? [CTFontDescriptor],
    let base = descs.first
  else { fatalError("Cannot load font \(file)") }
  let wghtTag = 0x7767_6874  // 'wght'
  let desc = CTFontDescriptorCreateCopyWithVariation(
    base, NSNumber(value: wghtTag) as CFNumber, weight)
  return CTFontCreateWithFontDescriptor(desc, size, nil)
}

// MARK: - Canvas (y-down, in design units)

func makeContext(px: Int) -> CGContext {
  let ctx = CGContext(
    data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  ctx.setShouldAntialias(true)
  ctx.interpolationQuality = .high
  // Flip to a y-down coordinate system.
  ctx.translateBy(x: 0, y: CGFloat(px))
  ctx.scaleBy(x: 1, y: -1)
  return ctx
}

func writePNG(_ image: CGImage, to url: URL) {
  try? FileManager.default.createDirectory(
    at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
  let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, image, nil)
  guard CGImageDestinationFinalize(dest) else { fatalError("Failed writing \(url.path)") }
  print("wrote \(url.path) (\(image.width)x\(image.height))")
}

// MARK: - Elements

/// The app icon (assets/images/icon.png) is the brand's source of truth. It is
/// drawn as-is: never redrawn, recoloured, rounded or cropped.
let iconImage: CGImage = {
  let url = projectRoot.appendingPathComponent("assets/images/icon.png") as CFURL
  guard let src = CGImageSourceCreateWithURL(url, nil),
    let img = CGImageSourceCreateImageAtIndex(src, 0, nil)
  else { fatalError("Cannot read assets/images/icon.png") }
  return img
}()

/// Draws the icon with its top-left corner at `origin` (y-down canvas).
func drawIcon(_ ctx: CGContext, origin: CGPoint, side: CGFloat) {
  ctx.saveGState()
  // CGContext.draw expects y-up; flip locally so the icon isn't upside down.
  ctx.translateBy(x: origin.x, y: origin.y + side)
  ctx.scaleBy(x: 1, y: -1)
  ctx.interpolationQuality = .high
  ctx.draw(iconImage, in: CGRect(x: 0, y: 0, width: side, height: side))
  ctx.restoreGState()
}

/// Soft radial light that fades to nothing at `radius`, so the transparent PNG
/// melts into the plain native background.
func drawGlow(_ ctx: CGContext, color: UInt32, center: CGPoint, radius: CGFloat, peak: CGFloat) {
  let colors = [rgb(color, peak), rgb(color, peak * 0.45), rgb(color, 0)] as CFArray
  let grad = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!, colors: colors, locations: [0, 0.5, 1])!
  ctx.drawRadialGradient(grad, startCenter: center, startRadius: 0, endCenter: center, endRadius: radius, options: [])
}

func drawCenteredText(
  _ ctx: CGContext, _ text: String, font: CTFont, color: CGColor, centerX: CGFloat, baseline: CGFloat,
  tracking: CGFloat
) -> CGFloat {
  let attrs: [NSAttributedString.Key: Any] = [
    NSAttributedString.Key(kCTFontAttributeName as String): font,
    NSAttributedString.Key(kCTForegroundColorAttributeName as String): color,
    NSAttributedString.Key(kCTKernAttributeName as String): tracking,
  ]
  let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attrs))
  // Exclude trailing tracking from the measured width.
  let width = CTLineGetTypographicBounds(line, nil, nil, nil) - Double(tracking)
  ctx.saveGState()
  ctx.textMatrix = CGAffineTransform(scaleX: 1, y: -1)  // undo the canvas flip for glyphs
  ctx.textPosition = CGPoint(x: centerX - CGFloat(width) / 2, y: baseline)
  CTLineDraw(line, ctx)
  ctx.restoreGState()
  return CGFloat(width)
}

// MARK: - iOS composition (300 x 300 design units)

func renderIOS(px: Int) -> CGImage {
  let unit = CGFloat(px) / 300
  let ctx = makeContext(px: px)
  ctx.scaleBy(x: unit, y: unit)

  let side: CGFloat = 184
  let iconOrigin = CGPoint(x: (300 - side) / 2, y: 24)
  let iconCenter = CGPoint(x: 150, y: iconOrigin.y + side / 2)

  // Blue-to-purple night: a broad violet bloom low behind the lockup…
  drawGlow(ctx, color: violet, center: CGPoint(x: 150, y: 166), radius: 130, peak: 0.42)
  // …and warm gold light around the icon, echoing its glowing book and moon.
  drawGlow(ctx, color: moonGlow, center: iconCenter, radius: 112, peak: 0.22)

  drawIcon(ctx, origin: iconOrigin, side: side)

  let word = loadFont("CormorantGaramond[wght].ttf", size: 34, weight: 560)
  _ = drawCenteredText(ctx, "Dreamy Stories", font: word, color: rgb(wordGold), centerX: 150, baseline: 264, tracking: 0.8)
  return ctx.makeImage()!
}

// MARK: - Android 12+ icon (192 x 192 design units, circle-safe)

/// `canvas`: 192 renders just the icon; 288 renders it centred on the full
/// Android 12 splash-icon canvas (what res/drawable-*/splashscreen_logo.png is).
func renderAndroid(px: Int, canvas: CGFloat = 192) -> CGImage {
  let unit = CGFloat(px) / canvas
  let ctx = makeContext(px: px)
  ctx.scaleBy(x: unit, y: unit)
  ctx.translateBy(x: (canvas - 192) / 2, y: (canvas - 192) / 2)
  // Android 12+ masks the splash icon to a circle: the square icon and the
  // wordmark are sized to sit inside it. checkCircleSafe() below enforces it.
  let side: CGFloat = 100
  let iconOrigin = CGPoint(x: 96 - side / 2, y: 28)
  drawGlow(ctx, color: violet, center: CGPoint(x: 96, y: 96), radius: 88, peak: 0.40)
  drawGlow(ctx, color: moonGlow, center: CGPoint(x: 96, y: iconOrigin.y + side / 2), radius: 70, peak: 0.20)
  drawIcon(ctx, origin: iconOrigin, side: side)
  let word = loadFont("CormorantGaramond[wght].ttf", size: 21, weight: 580)
  _ = drawCenteredText(ctx, "Dreamy Stories", font: word, color: rgb(wordGold), centerX: 96, baseline: 152, tracking: 0.4)
  return ctx.makeImage()!
}

/// Fails the run if anything visible falls outside the circle of `radius`
/// (in 192-unit icon space) that Android 12+ clips the splash icon to.
func checkCircleSafe(_ img: CGImage, radius: CGFloat) {
  let w = img.width
  let ctx = CGContext(
    data: nil, width: w, height: w, bitsPerComponent: 8, bytesPerRow: w * 4,
    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: w))
  let d = ctx.data!.assumingMemoryBound(to: UInt8.self)
  let r = radius / 192 * CGFloat(w), mid = CGFloat(w) / 2
  var worst = 0
  for y in 0..<w {
    for x in 0..<w {
      let dx = CGFloat(x) + 0.5 - mid, dy = CGFloat(y) + 0.5 - mid
      if dx * dx + dy * dy > r * r { worst = max(worst, Int(d[(y * w + x) * 4 + 3])) }
    }
  }
  guard worst <= 2 else { fatalError("Android splash icon spills outside the \(radius)dp-radius circle (alpha \(worst))") }
  print("android icon is circle-safe (max alpha outside r=\(radius)dp: \(worst))")
}

// MARK: - Previews (phone-sized, composited on the night background) for design review

func preview(_ logo: CGImage, logoPt: CGFloat, size: CGSize, scale: CGFloat, to url: URL) {
  let w = Int(size.width * scale), h = Int(size.height * scale)
  let ctx = CGContext(
    data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  ctx.setFillColor(rgb(splashNight))
  ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  ctx.interpolationQuality = .high
  let s = logoPt * scale
  ctx.draw(logo, in: CGRect(x: (CGFloat(w) - s) / 2, y: (CGFloat(h) - s) / 2, width: s, height: s))
  writePNG(ctx.makeImage()!, to: url)
}

// MARK: - Main

let args = CommandLine.arguments
let ios = renderIOS(px: 1200)
let android = renderAndroid(px: 1024)
checkCircleSafe(android, radius: 92)
writePNG(ios, to: projectRoot.appendingPathComponent("assets/images/splash-logo.png"))
writePNG(android, to: projectRoot.appendingPathComponent("assets/images/splash-logo-android.png"))

// Exact-size native files (must match imageWidth in app.json: iOS 300pt, Android 192dp).
let native = projectRoot.appendingPathComponent("assets/splash/native")
for (name, scale) in [("image.png", 1), ("image@2x.png", 2), ("image@3x.png", 3)] {
  writePNG(renderIOS(px: 300 * scale), to: native.appendingPathComponent("ios/\(name)"))
}
for (density, scale) in [("mdpi", 1.0), ("hdpi", 1.5), ("xhdpi", 2.0), ("xxhdpi", 3.0), ("xxxhdpi", 4.0)] {
  writePNG(
    renderAndroid(px: Int(288 * scale), canvas: 288),
    to: native.appendingPathComponent("android/drawable-\(density)/splashscreen_logo.png"))
}

if let i = args.firstIndex(of: "--preview"), i + 1 < args.count {
  let dir = URL(fileURLWithPath: args[i + 1])
  preview(ios, logoPt: 300, size: CGSize(width: 393, height: 852), scale: 3, to: dir.appendingPathComponent("preview-iphone.png"))
  preview(ios, logoPt: 300, size: CGSize(width: 820, height: 1180), scale: 2, to: dir.appendingPathComponent("preview-ipad.png"))
  // Android: 192dp icon box on a 412dp-wide phone at xxhdpi-ish scale.
  preview(android, logoPt: 192, size: CGSize(width: 412, height: 915), scale: 2.625, to: dir.appendingPathComponent("preview-android.png"))
}

// Draws the launcher's icon (1024×1024 PNG): the site's 💣 on its dark navy, as a macOS-style rounded square.
// Run with: osascript -l JavaScript launcher/make-icon.js <out.png>
ObjC.import('AppKit');

function run(argv) {
  const out = argv[0];
  const S = 1024;
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
    null, S, S, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
  $.NSGraphicsContext.saveGraphicsState;
  $.NSGraphicsContext.setCurrentContext($.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep));

  const rgb = (r, g, b, a = 1) => $.NSColor.colorWithSRGBRedGreenBlueAlpha(r / 255, g / 255, b / 255, a);
  // Apple's icon grid: an 824-pt rounded square centred in 1024, corner radius ~185
  const box = $.NSMakeRect(100, 100, 824, 824);
  const shape = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius(box, 185, 185);
  const grad = $.NSGradient.alloc.initWithStartingColorEndingColor(rgb(42, 46, 96), rgb(13, 14, 31));
  grad.drawInBezierPathAngle(shape, -90);
  rgb(255, 255, 255, 0.10).setStroke;
  shape.lineWidth = 6;
  shape.stroke;

  const font = $.NSFont.fontWithNameSize('Apple Color Emoji', 500);
  const attrs = $.NSDictionary.dictionaryWithObjectForKey(font, $.NSFontAttributeName);
  const bomb = $('💣');
  const size = bomb.sizeWithAttributes(attrs);
  bomb.drawAtPointWithAttributes($.NSMakePoint((S - size.width) / 2, (S - size.height) / 2 + 10), attrs);

  $.NSGraphicsContext.restoreGraphicsState;
  const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  if (!png.writeToFileAtomically(out, true)) throw new Error(`couldn't write ${out}`);
  return out;
}

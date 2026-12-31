#!/usr/bin/env python3
"""Icônes Sitos — Bol Bauhaus conforme au gabarit Apple (HIG App Icons).

Spécification appliquée :
- Canevas 1024x1024, fond transparent.
- Tuile 824x824 centrée (marges de 100 px), superellipse macOS d'exposant 5.
- Fond : dégradé corail-mandarine (#FF7040 → #E64419) et filet lumineux supérieur,
  dessinés NATIVEMENT en AppKit pour garantir la transparence parfaite dans le Dock.
- Symbole : Bol Bauhaus blanc + deux volutes minimalistes (crème & dorée).

Usage : python3 scripts/build-icons.py   (macOS requis)
"""

import math
import os
import shutil
import struct
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / 'src-tauri/icons'
TMP = Path(os.environ.get('TMPDIR', '/tmp')) / 'sitos-icon-build'

CANVAS = 1024
HALF_TILE = 412
EXPONENT = 5
POINTS = 240
SIZES = (16, 32, 64, 128, 256, 512, 1024)

TILE_TOP, TILE_BOTTOM = (0xFF, 0x70, 0x40), (0xE6, 0x44, 0x19)


def run(cmd: list[str]) -> None:
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f'{cmd[0]} a échoué : {result.stderr[:400]}')


def squircle() -> list[tuple[float, float]]:
    points = []
    for index in range(POINTS):
        angle = 2 * math.pi * index / POINTS
        cos, sin = math.cos(angle), math.sin(angle)
        x = CANVAS / 2 + HALF_TILE * math.copysign(abs(cos) ** (2 / EXPONENT), cos)
        y = CANVAS / 2 + HALF_TILE * math.copysign(abs(sin) ** (2 / EXPONENT), sin)
        points.append((x, y))
    return points


def swift_path(name: str, polygons: list[list[tuple[float, float]]], size: int) -> str:
    scale = size / CANVAS
    lines = [f'let {name} = NSBezierPath()']
    for polygon in polygons:
        for index, (x, y) in enumerate(polygon):
            verb = 'move' if index == 0 else 'line'
            lines.append(f'{name}.{verb}(to: NSPoint(x: {x * scale:.3f}, y: {size - y * scale:.3f}))')
        lines.append(f'{name}.close()')
    return '\n'.join(lines)


def swift_color(rgb: tuple[int, int, int], alpha: float = 1) -> str:
    red, green, blue = (channel / 255 for channel in rgb)
    return f'NSColor(srgbRed: {red:.4f}, green: {green:.4f}, blue: {blue:.4f}, alpha: {alpha})'


def compose(size: int) -> Path:
    """Dessine toute l'icône Bol Bauhaus nativement en Swift/AppKit."""
    out = TMP / f'icon-{size}.png'
    script = TMP / f'compose-{size}.swift'
    k = size / 120.0
    # Convertit une coordonnée du viewBox 120x120 (mappée dans la tuile 824px centrée sur 1024px)
    # vers le repère AppKit (origine en bas à gauche).
    tile_scale = (824.0 / 1024.0) * size / 120.0
    margin = (100.0 / 1024.0) * size

    def pt(x: float, y: float) -> str:
        ax = margin + x * tile_scale
        ay = size - (margin + y * tile_scale)
        return f'NSPoint(x: {ax:.3f}, y: {ay:.3f})'

    stroke_w = max(1.0, 6.5 * tile_scale)

    script.write_text(f'''
import AppKit

let size = CGFloat({size})
let image = NSImage(size: NSSize(width: size, height: size))
image.lockFocus()
NSGraphicsContext.current?.imageInterpolation = .high
NSGraphicsContext.current?.shouldAntialias = true

{swift_path('tile', [squircle()], size)}

// Fond corail-mandarine
NSGradient(starting: {swift_color(TILE_TOP)}, ending: {swift_color(TILE_BOTTOM)})!.draw(in: tile, angle: -90)

// Filet lumineux discret sur le haut de la tuile
let bounds = tile.bounds
let fade = bounds.height * 0.32
let bands = 14
tile.lineWidth = max(1, 4 * size / 1024)
for band in 0..<bands {{
    NSGraphicsContext.current?.saveGraphicsState()
    let top = bounds.maxY - fade * CGFloat(band) / CGFloat(bands)
    NSBezierPath(rect: NSRect(x: 0, y: top - fade / CGFloat(bands), width: size, height: fade / CGFloat(bands) + 0.5)).addClip()
    tile.addClip()
    NSColor.white.withAlphaComponent(0.28 * (1 - CGFloat(band) / CGFloat(bands))).setStroke()
    tile.stroke()
    NSGraphicsContext.current?.restoreGraphicsState()
}}

// Volute gauche (crème)
let steam1 = NSBezierPath()
steam1.move(to: {pt(52, 24)})
steam1.curve(to: {pt(52, 45)}, controlPoint1: {pt(46, 31)}, controlPoint2: {pt(58, 37)})
steam1.lineWidth = {stroke_w:.3f}
steam1.lineCapStyle = .round
NSColor(srgbRed: 1.0, green: 0.9569, blue: 0.9176, alpha: 1.0).setStroke()
steam1.stroke()

// Volute droite (jaune doré)
let steam2 = NSBezierPath()
steam2.move(to: {pt(70, 28)})
steam2.curve(to: {pt(70, 46)}, controlPoint1: {pt(65, 34)}, controlPoint2: {pt(75, 39)})
steam2.lineWidth = {stroke_w:.3f}
steam2.lineCapStyle = .round
NSColor(srgbRed: 1.0, green: 0.8784, blue: 0.4, alpha: 1.0).setStroke()
steam2.stroke()

// Bol sculptural blanc
let bowl = NSBezierPath()
bowl.move(to: {pt(25, 54)})
bowl.line(to: {pt(95, 54)})
bowl.curve(to: {pt(98, 57)}, controlPoint1: {pt(96.66, 54)}, controlPoint2: {pt(98, 55.34)})
bowl.curve(to: {pt(60, 94)}, controlPoint1: {pt(98, 77.99)}, controlPoint2: {pt(80.99, 94)})
bowl.curve(to: {pt(22, 57)}, controlPoint1: {pt(39.01, 94)}, controlPoint2: {pt(22, 77.99)})
bowl.curve(to: {pt(25, 54)}, controlPoint1: {pt(22, 55.34)}, controlPoint2: {pt(23.34, 54)})
bowl.close()
NSColor.white.setFill()
bowl.fill()

// Pied du bol
let footX = {margin + 44 * tile_scale:.3f}
let footY = {size - (margin + 99 * tile_scale):.3f}
let footW = {32 * tile_scale:.3f}
let footH = {7 * tile_scale:.3f}
let foot = NSBezierPath(roundedRect: NSRect(x: footX, y: footY, width: footW, height: footH), xRadius: footH / 2, yRadius: footH / 2)
NSColor.white.withAlphaComponent(0.92).setFill()
foot.fill()

image.unlockFocus()

let tiff = image.tiffRepresentation!
let rep = NSBitmapImageRep(data: tiff)!
let png = rep.representation(using: .png, properties: [:])!
try! png.write(to: URL(fileURLWithPath: "{out}"))
''')
    _ = k
    run(['swift', str(script)])
    return out


def nearest(pixel: int) -> Path:
    return TMP / f'icon-{min(s for s in SIZES if s >= pixel)}.png'


def main() -> None:
    shutil.rmtree(TMP, ignore_errors=True)
    TMP.mkdir(parents=True)
    for size in SIZES:
        compose(size)
        print(f'tuile {size}px OK')

    iconset = TMP / 'icon.iconset'
    iconset.mkdir(exist_ok=True)
    for base in (16, 32, 128, 256, 512):
        for name, pixel in [(f'icon_{base}x{base}.png', base), (f'icon_{base}x{base}@2x.png', base * 2)]:
            run(['sips', '-z', str(pixel), str(pixel), str(nearest(pixel)), '--out', str(iconset / name)])
    run(['iconutil', '-c', 'icns', str(iconset), '-o', str(OUT_DIR / 'icon.icns')])

    png_targets = [
        ('128x128.png', 128), ('128x128@2x.png', 256), ('32x32.png', 32), ('64x64.png', 64),
        ('Square30x30Logo.png', 30), ('Square44x44Logo.png', 44), ('Square71x71Logo.png', 71),
        ('Square89x89Logo.png', 89), ('Square107x107Logo.png', 107), ('Square142x142Logo.png', 142),
        ('Square150x150Logo.png', 150), ('Square284x284Logo.png', 284), ('Square310x310Logo.png', 310),
        ('StoreLogo.png', 50), ('icon.png', 512),
    ]
    for name, pixel in png_targets:
        run(['sips', '-z', str(pixel), str(pixel), str(nearest(pixel)), '--out', str(OUT_DIR / name)])

    images = []
    for s in [16, 24, 32, 48, 64, 128, 256]:
        src_png = TMP / f'ico-{s}.png'
        run(['sips', '-z', str(s), str(s), str(nearest(s)), '--out', str(src_png)])
        images.append((s, src_png.read_bytes()))
    header = struct.pack('<HHH', 0, 1, len(images))
    offset = 6 + 16 * len(images)
    directory = b''
    payload = b''
    for s, data in images:
        directory += struct.pack('<BBBBHHII', s % 256, s % 256, 0, 0, 1, 32, len(data), offset)
        payload += data
        offset += len(data)
    (OUT_DIR / 'icon.ico').write_bytes(header + directory + payload)

    # Icônes PWA (plein cadre corail-mandarine, sans marge transparente pour iOS)
    pwa_dir = ROOT / 'public/icons'
    pwa_dir.mkdir(parents=True, exist_ok=True)
    for name, pixel in [('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)]:
        compose_full_bleed(pixel, pwa_dir / name)
        print(f'PWA {name} ({pixel}px) OK')

    print('Toutes les icônes Bol Bauhaus sont régénérées (icns, PNG, ICO, PWA).')


def compose_full_bleed(size: int, out: Path) -> None:
    """Dessine le Bol Bauhaus sur fond plein cadre (#FF7040 → #E64419) pour iOS/PWA."""
    script = TMP / f'compose-pwa-{size}.swift'
    scale = size / 120.0

    def pt(x: float, y: float) -> str:
        return f'NSPoint(x: {x * scale:.3f}, y: {size - y * scale:.3f})'

    stroke_w = max(1.0, 6.5 * scale)
    script.write_text(f'''
import AppKit

let size = CGFloat({size})
let image = NSImage(size: NSSize(width: size, height: size))
image.lockFocus()
NSGraphicsContext.current?.imageInterpolation = .high
NSGraphicsContext.current?.shouldAntialias = true

let bg = NSBezierPath(rect: NSRect(x: 0, y: 0, width: size, height: size))
NSGradient(starting: {swift_color(TILE_TOP)}, ending: {swift_color(TILE_BOTTOM)})!.draw(in: bg, angle: -90)

let steam1 = NSBezierPath()
steam1.move(to: {pt(52, 24)})
steam1.curve(to: {pt(52, 45)}, controlPoint1: {pt(46, 31)}, controlPoint2: {pt(58, 37)})
steam1.lineWidth = {stroke_w:.3f}
steam1.lineCapStyle = .round
NSColor(srgbRed: 1.0, green: 0.9569, blue: 0.9176, alpha: 1.0).setStroke()
steam1.stroke()

let steam2 = NSBezierPath()
steam2.move(to: {pt(70, 28)})
steam2.curve(to: {pt(70, 46)}, controlPoint1: {pt(65, 34)}, controlPoint2: {pt(75, 39)})
steam2.lineWidth = {stroke_w:.3f}
steam2.lineCapStyle = .round
NSColor(srgbRed: 1.0, green: 0.8784, blue: 0.4, alpha: 1.0).setStroke()
steam2.stroke()

let bowl = NSBezierPath()
bowl.move(to: {pt(25, 54)})
bowl.line(to: {pt(95, 54)})
bowl.curve(to: {pt(98, 57)}, controlPoint1: {pt(96.66, 54)}, controlPoint2: {pt(98, 55.34)})
bowl.curve(to: {pt(60, 94)}, controlPoint1: {pt(98, 77.99)}, controlPoint2: {pt(80.99, 94)})
bowl.curve(to: {pt(22, 57)}, controlPoint1: {pt(39.01, 94)}, controlPoint2: {pt(22, 77.99)})
bowl.curve(to: {pt(25, 54)}, controlPoint1: {pt(22, 55.34)}, controlPoint2: {pt(23.34, 54)})
bowl.close()
NSColor.white.setFill()
bowl.fill()

let foot = NSBezierPath(
    roundedRect: NSRect(x: {44 * scale:.3f}, y: {size - 99 * scale:.3f}, width: {32 * scale:.3f}, height: {7 * scale:.3f}),
    xRadius: {3.5 * scale:.3f},
    yRadius: {3.5 * scale:.3f}
)
NSColor.white.withAlphaComponent(0.92).setFill()
foot.fill()

image.unlockFocus()
let tiff = image.tiffRepresentation!
let rep = NSBitmapImageRep(data: tiff)!
let png = rep.representation(using: .png, properties: [:])!
try! png.write(to: URL(fileURLWithPath: "{out}"))
''')
    run(['swift', str(script)])


if __name__ == '__main__':
    main()

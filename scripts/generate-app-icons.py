"""Generate Android launcher icons from the official Grolo app icon artwork.

Source: public/App Icon - UPDATED.png

- mipmap-*/ic_launcher.png: legacy square icon (full artwork).
- mipmap-*/ic_launcher_round.png: legacy round icon (circle-masked).
- mipmap-*/ic_launcher_foreground.png: adaptive icon foreground. The artwork
  is scaled so the wordmark stays inside the adaptive icon's visible mask,
  on the artwork's cream edge color (also used as ic_launcher_background).

Requires Pillow:  python -m pip install Pillow
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "public" / "App Icon - UPDATED.png"
ANDROID_RES = ROOT / "android" / "app" / "src" / "main" / "res"

# Cream edge color of the source artwork, sampled at the middle of each side.
BACKGROUND = (252, 245, 224)  # #FCF5E0

LEGACY_DP = 48
ADAPTIVE_DP = 108
ADAPTIVE_ARTWORK_DP = 68
ROUND_ARTWORK_SCALE = 0.9

DENSITIES = {
    "mipmap-mdpi": 1.0,
    "mipmap-hdpi": 1.5,
    "mipmap-xhdpi": 2.0,
    "mipmap-xxhdpi": 3.0,
    "mipmap-xxxhdpi": 4.0,
}


def centered(artwork: Image.Image, canvas_px: int, artwork_px: int) -> Image.Image:
    canvas = Image.new("RGB", (canvas_px, canvas_px), BACKGROUND)
    resized = artwork.resize((artwork_px, artwork_px), Image.LANCZOS)
    offset = (canvas_px - artwork_px) // 2
    canvas.paste(resized, (offset, offset))
    return canvas


def circle_mask(image: Image.Image) -> Image.Image:
    size = image.width
    supersample = 4
    mask = Image.new("L", (size * supersample, size * supersample), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, mask.width - 1, mask.height - 1), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    rounded = image.convert("RGBA")
    rounded.putalpha(mask)
    return rounded


def main() -> None:
    artwork = Image.open(SOURCE).convert("RGB")

    for bucket, density in DENSITIES.items():
        out_dir = ANDROID_RES / bucket
        out_dir.mkdir(parents=True, exist_ok=True)

        legacy_px = round(LEGACY_DP * density)
        artwork.resize((legacy_px, legacy_px), Image.LANCZOS).save(out_dir / "ic_launcher.png", "PNG")

        round_art_px = round(legacy_px * ROUND_ARTWORK_SCALE)
        circle_mask(centered(artwork, legacy_px, round_art_px)).save(out_dir / "ic_launcher_round.png", "PNG")

        adaptive_px = round(ADAPTIVE_DP * density)
        adaptive_art_px = round(ADAPTIVE_ARTWORK_DP * density)
        centered(artwork, adaptive_px, adaptive_art_px).save(out_dir / "ic_launcher_foreground.png", "PNG")

        print(f"Android -> {out_dir} (legacy {legacy_px}px, adaptive {adaptive_px}px)")


if __name__ == "__main__":
    main()

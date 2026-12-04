"""Generate Capacitor splash assets from the official Grolo artwork.

Source: src/assets/Updated Grolo Native Splash Screen.png

- iOS: Splash.imageset keeps three 2732x2732 PNGs (1x/2x/3x slots, all full
  resolution, matching the previous convention).
- Android: each drawable*/splash.png is composited at that bucket's exact
  pixel size using aspect-fit (contain) centering on the artwork's light
  gray background color, matching the iOS LaunchScreen storyboard's
  scaleAspectFit behavior.
- Android 12+: drawable-*dpi/splash_icon.png feeds the SplashScreen API
  (windowSplashScreenAnimatedIcon); without it the launcher icon is shown.

Requires Pillow:  python -m pip install Pillow
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "src" / "assets" / "Updated Grolo Native Splash Screen.png"
IOS_SPLASH_DIR = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "Splash.imageset"
ANDROID_RES = ROOT / "android" / "app" / "src" / "main" / "res"
IOS_SIZE = (2732, 2732)

# The light gray background of the source artwork, sampled at (2, 2).
BACKGROUND = (241, 248, 242)  # #F1F8F2

# drawable bucket -> (width, height) of the splash.png it replaces.
ANDROID_TARGETS = {
    "drawable": (480, 320),
    "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480),
    "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960),
    "drawable-land-xxxhdpi": (1920, 1280),
    "drawable-port-mdpi": (320, 480),
    "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280),
    "drawable-port-xxhdpi": (960, 1600),
    "drawable-port-xxxhdpi": (1280, 1920),
}

# Android 12+ SplashScreen API icon (windowSplashScreenAnimatedIcon): a 288dp
# canvas whose visible area is the centered 192dp circle.
SPLASH_ICON_DP = 288
SPLASH_ICON_VISIBLE_DP = 192
ANDROID_DENSITIES = {
    "drawable-mdpi": 1.0,
    "drawable-hdpi": 1.5,
    "drawable-xhdpi": 2.0,
    "drawable-xxhdpi": 3.0,
    "drawable-xxxhdpi": 4.0,
}

IOS_FILENAMES = [
    "splash-2732x2732.png",
    "splash-2732x2732-1.png",
    "splash-2732x2732-2.png",
]


def contain_fit(source: Image.Image, width: int, height: int) -> Image.Image:
    """Scale to fit inside the target canvas on the splash background color."""
    sw, sh = source.size
    scale = min(width / sw, height / sh)
    resized = source.resize((max(1, round(sw * scale)), max(1, round(sh * scale))), Image.LANCZOS)
    canvas = Image.new("RGB", (width, height), BACKGROUND)
    canvas.paste(resized, ((width - resized.width) // 2, (height - resized.height) // 2))
    return canvas


def generate_android_splash_icons(artwork: Image.Image) -> None:
    for bucket, density in ANDROID_DENSITIES.items():
        canvas_px = round(SPLASH_ICON_DP * density)
        visible_px = round(SPLASH_ICON_VISIBLE_DP * density)
        icon = Image.new("RGB", (canvas_px, canvas_px), BACKGROUND)
        resized = artwork.resize((visible_px, visible_px), Image.LANCZOS)
        offset = (canvas_px - visible_px) // 2
        icon.paste(resized, (offset, offset))
        target = ANDROID_RES / bucket / "splash_icon.png"
        target.parent.mkdir(parents=True, exist_ok=True)
        icon.save(target, "PNG")
        print(f"Android -> {target} ({canvas_px}x{canvas_px})")


def main() -> None:
    artwork = Image.open(SOURCE).convert("RGB")
    generate_android_splash_icons(artwork)
    ios_artwork = artwork.resize(IOS_SIZE, Image.LANCZOS)

    for name in IOS_FILENAMES:
        target = IOS_SPLASH_DIR / name
        ios_artwork.save(target, "PNG")
        print(f"iOS  -> {target}")

    for bucket, (width, height) in ANDROID_TARGETS.items():
        target = ANDROID_RES / bucket / "splash.png"
        if not target.parent.is_dir():
            continue
        contain_fit(artwork, width, height).save(target, "PNG")
        print(f"Android -> {target} ({width}x{height})")


if __name__ == "__main__":
    main()

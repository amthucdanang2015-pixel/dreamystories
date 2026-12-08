# Splash screen and appearance

The splash screen always uses **one night design**: the app icon (`assets/images/icon.png`, unmodified) on its deep blue-violet sky (`#121452`), in a soft violet and warm gold glow, with the "Dreamy Stories" wordmark in pale gold. It looks the same whatever the device appearance or **Settings → App Appearance**. Inside the app, Light/Dark works as before (`AppThemeProvider`, `Appearance.setColorScheme`).

## Why one design

On iOS, the system draws the launch screen (`SplashScreen.storyboard`) before the app runs any code. It renders and caches the snapshot ahead of time, picking the light or dark variant from the **device** appearance, and it can't read the app's saved preference. While the splash had separate light and dark variants, a Dark device with App Appearance set to Light (or a mismatch either way) showed the wrong launch screen first and then switched. Android 8–11 has the same limit for its first window.

With a single design there's nothing to choose, so the OS launch screen, the native splash view and the JS launch overlay all look the same on every device and setting.

## Launch phases (all the same night design)

1. **OS launch screen.** iOS draws `SplashScreen.storyboard`, and Android draws its system or starting splash, from single-variant resources.
2. **Native splash view.** expo-splash-screen shows a copy of the storyboard on iOS, and the `Theme.App.SplashScreen` window on Android. It stays up until JS has drawn the matching splash artwork.
3. **`LaunchTransition` overlay.** It draws the same artwork on `SPLASH_BACKGROUND` (`#121452`), hides the native splash underneath, and gently breathes while preferences and reading progress load. Once the app is ready, it fades into the first screen in the user's App Appearance. Reduced Motion skips the breathing animation. While the overlay is up it keeps light status-bar content. When it unmounts, the app's own status-bar style takes over.

The status bar shows light content from the first frame on iOS (`UIStatusBarStyleLightContent` in Info.plist / `app.json` `ios.infoPlist`), so it stays readable on the night splash even when the device is Light. Once the app runs, `expo-status-bar` controls it (`UIViewControllerBasedStatusBarAppearance` is `false`).

## Artwork

- **iOS** (`splash-logo.png`, 300pt): the icon at 184pt above the wordmark.
- **Android 12+** (`splash-logo-android.png`, 192dp): the same lockup scaled down. Android masks the splash icon to a circle, so the icon is 100dp and the generator fails if anything visible falls outside the circle.
- The icon is drawn as-is (never redrawn, recoloured, rounded or cropped). Change the brand by replacing `assets/images/icon.png` and re-running the generator.

## Where it's configured

| What | Where |
|---|---|
| Background and image, both platforms | `app.json` → `expo-splash-screen` (no `dark` key) |
| Artwork and exact-size native PNGs | `swift scripts/splash/generate-splash.swift [--preview <dir>]` writes `assets/images/splash-logo*.png` and `assets/splash/native/{ios,android}` from `assets/images/icon.png` |
| Copying the PNGs over Expo's generated ones | `plugins/withSplashNativeAssets.js` (list it before `expo-splash-screen`) |
| Local iOS project | `ios/DreamyStories/Images.xcassets/SplashScreenBackground.colorset` and `SplashScreenLogo.imageset` (no dark entries), `SplashScreen.storyboard` (named colour), `ios/DreamyStories/Info.plist` |
| Splash colour in JS | `SPLASH_BACKGROUND` in `src/utils/appearanceScheme.ts`, the same as `splashNight` in the generator |
| Guard rails | `test/appearanceScheme.test.ts` fails if a dark splash variant comes back or the colours drift apart |

## In-app brand icon

`BrandMark` (`src/components/ui/BrandMark.tsx`) shows `assets/images/brand-icon.png`, a 256px copy of `icon.png`. In Light it sits in a parchment rounded-square tile (radius 24% and padding 12% of its size). In Dark, and on always-night surfaces like the paywall (`surface="night"`), it is shown on its own with no tile or border. If `icon.png` changes, refresh the copy:

```bash
sips -Z 256 assets/images/icon.png --out assets/images/brand-icon.png
```

## Release: native build required

The launch screen, asset catalog, Info.plist and Android splash resources are all compiled into the binary. **An OTA / JS-only update can't change them.** Ship a new build (`eas build`, or Xcode archive → TestFlight) and a new Android release. Android has no committed `android/` folder, so `expo prebuild` / EAS regenerates its resources from `app.json`.

iOS can keep showing an old cached launch screen right after an app update. If a device still shows the old launch screen after installing the new build, delete and reinstall the app, or restart the device, to clear the cache.

## Verifying

Use a Release / TestFlight build. Try the device in both Light and Dark with each App Appearance setting (System, Light, Dark). Each cold launch should show only the night splash (deep blue-violet background, the icon and wordmark, light status-bar text), then fade into the app in the chosen appearance. Screen-record the launch and step through the frames to confirm there's no old or mismatched splash frame.

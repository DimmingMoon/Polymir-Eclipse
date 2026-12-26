# Polymir Eclipse 2.0.2

[Русский](README.md) · [Release notes and checksums](https://github.com/DimmingMoon/Polymir-Eclipse/releases/tag/v2.0.2)

[Windows x64 installer](https://github.com/DimmingMoon/Polymir-Eclipse/releases/download/v2.0.2/Polymir-2.0.2-Windows-x64-Setup.exe) · [Windows ZIP](https://github.com/DimmingMoon/Polymir-Eclipse/releases/download/v2.0.2/Polymir-2.0.2-Windows-x64.zip) · [Android 8+](https://github.com/DimmingMoon/Polymir-Eclipse/releases/download/v2.0.2/Polymir-2.0.2-Android.apk)

![Zen Dark](docs/zen/dark.png)

Choose Zen Dark, Zen Light or Zen Sakura to change the browser palette. The Windows build uses Rust and WebView2 and supports local Chromium Manifest V3 extensions from ZIP files or folders. Some APIs are unavailable. Android uses system WebView and has no extension support.

Close Polymir before running the unsigned Windows installer. Windows 2.x updates retain the existing profile. Android 2.0.0 and 2.0.2 share a signing certificate. Android 1.0.6 used a different certificate. Back up your data before removing that version. Uninstalling erases the local profile.

<details>
<summary>Archived guide for 1.0.6</summary>

# Polymir Eclipse 1.0.6

[Русский](README.md) · [Release notes and checksums](https://github.com/DimmingMoon/Polymir-Eclipse/releases/tag/v1.0.6)

Polymir is an experimental browser for Windows x64 and Android 8+. Organize vertical tabs into workspaces, open two sites side by side on Windows, and share links and bookmarks over your local network.

[Windows installer](https://github.com/DimmingMoon/Polymir-Eclipse/releases/download/v1.0.6/Polymir-Setup.exe) · [Windows ZIP](https://github.com/DimmingMoon/Polymir-Eclipse/releases/download/v1.0.6/Polymir-1.0-Windows.zip) · [Android APK](https://github.com/DimmingMoon/Polymir-Eclipse/releases/download/v1.0.6/Polymir-1.0-Android.apk)

<p><img src="docs/windows.png" width="75%" alt="Windows home page"> <img src="docs/android.png" width="21%" alt="Android home page"></p>

## Getting started

On Windows, close the previous version before running the installer. For the portable edition, extract the entire ZIP and run Polymir.exe. On Android, open the APK on your device. The interface is in Russian.

Click a tab icon to switch pages. Click the logo or empty space in the sidebar to expand it. Close several tabs in a row, then click the page to collapse the sidebar. Pin it to keep it open. Press F11 to enter full screen and Esc to exit.

Normal tabs can reopen on launch. Private tabs, form contents and navigation history within each tab are excluded. For local sync, pair the phone with the PC on a trusted network using the QR code in settings. Keep the pairing code private.

## Testing limits

The Windows installer has no Authenticode signature. The release APK uses the same debug signing certificate as 1.0.5. Avoid sensitive accounts and confidential data. Some sites may have limited support for DRM, permissions or pop-ups.

## Build

* Windows requires PowerShell 7. Run `./package.ps1` from the repository root, then `./dist/Polymir-1.0/Polymir.exe --polymir-test` for the smoke suite. Add `--sidebar-test` or `--screen-test` for focused checks. The official release manifest requires the original Windows signing key.
* Android requires JDK 21 and Android SDK 35. In the android directory, run `./gradlew.bat assembleDebug` for a test APK or `./gradlew.bat assembleRelease` for an unsigned release APK.
* Shared UI files live in app/ui. Desktop code starts in app/main.js and Android code lives in android/src/main. Third-party components include Lucide, HaGeZi Multi LIGHT and QR Code Generator.

</details>

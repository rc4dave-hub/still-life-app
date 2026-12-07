# Still Life — project instructions

Android packages:

- After game changes, the next compiled APK bumps `versionName` by 0.1 (`1.0`, then `1.1`, then `1.2`) and increments `versionCode` by 1.
- Name the download `Still-Life-<versionName>.apk` and put it in the artifacts folder.
- Keep the launcher icon as the thumbnail (`public/og.jpg`).
- The bundled `www/VERSION` stamp must equal `versionName`. MainActivity refreshes installed files when that stamp does not match the installed package version.

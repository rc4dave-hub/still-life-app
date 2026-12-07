# Still Life

Still Life, a local prop hunt. Vite/TypeScript web app with Android and Electron desktop wrappers.

## Web app

```sh
npm install
npm run dev      # dev server on 0.0.0.0:8080
npm run build    # production build
```

## Android and desktop wrappers

The bundled web assets (`android/app/src/main/assets/www/` and `desktop/www/`) are build
output and are not stored in this repository. Build the web app and copy the built client
files into those folders before packaging the Android APK or the desktop app.

## Android release signing

No signing secrets are committed. The Android build reads the release signing settings from
environment variables, falling back to a gitignored `android/keystore.properties` file:

| Setting        | Environment variable        | `keystore.properties` key |
| -------------- | --------------------------- | ------------------------- |
| Keystore path  | `STILL_LIFE_STORE_FILE`     | `storeFile`               |
| Keystore password | `STILL_LIFE_STORE_PASSWORD` | `storePassword`        |
| Key alias      | `STILL_LIFE_KEY_ALIAS`      | `keyAlias`                |
| Key password   | `STILL_LIFE_KEY_PASSWORD`   | `keyPassword`             |

`storeFile` is resolved relative to `android/app/` (for example `../still-life.keystore`), or
give an absolute path.

Example `android/keystore.properties` (do not commit):

```properties
storeFile=../still-life.keystore
storePassword=...
keyAlias=...
keyPassword=...
```

When all four values are provided, release and debug builds are signed with that keystore.
Otherwise the release signing config is skipped and debug builds use the default debug key.

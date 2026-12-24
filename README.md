# Still Life HD Online
This version is meant to be hosted online instead of local play.
Still Life HD Online is derived from [still-life-app](https://github.com/rc4dave-hub/still-life-app). It is the same prop hunt: a Vite/TypeScript web app with Android and Electron desktop wrappers.

The picture is drawn on a 2D canvas. Floors and walls are procedural textures (wood, carpet, concrete, brick) with baked contact shadows. Each prop is painted once into a cached picture, with grain, seams, screens, and fittings, then drawn as that picture. The flashlight is a warmer beam inside the same cone. No third-party images are bundled. On devices with about 4 GB of memory or less, the canvas resolution is capped automatically. There is no graphics menu.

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

| Setting           | Environment variable        | `keystore.properties` key |
| ----------------- | --------------------------- | ------------------------- |
| Keystore path     | `STILL_LIFE_STORE_FILE`     | `storeFile`               |
| Keystore password | `STILL_LIFE_STORE_PASSWORD` | `storePassword`           |
| Key alias         | `STILL_LIFE_KEY_ALIAS`      | `keyAlias`                |
| Key password      | `STILL_LIFE_KEY_PASSWORD`   | `keyPassword`             |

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

### WebRTC relay configuration (optional)

Direct peer connections use the configured STUN servers by default. For networks that block direct ICE connectivity, configure a coturn server with its REST API enabled and set these **server-side** environment variables:

- `TURN_URLS`: comma-separated TURN URLs, for example `turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp`.
- `TURN_SHARED_SECRET`: the coturn REST shared secret (keep this server-only; never use a long-lived TURN username/password in client-side `VITE_*` variables).

The signaling endpoint issues one-hour, peer-scoped temporary credentials using the coturn REST HMAC-SHA1 scheme. If either variable is missing, the app continues using STUN/direct ICE only. Restart/redeploy the server after changing these values.

For the `Online-fast` branch's automated checks and manual device/network test matrix, see [`docs/online-fast-multiplayer-test-plan.md`](docs/online-fast-multiplayer-test-plan.md).

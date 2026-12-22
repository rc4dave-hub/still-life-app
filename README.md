# Still Life HD

Still Life HD is derived from [still-life-app](https://github.com/rc4dave-hub/still-life-app). It is the same local prop hunt: a Vite/TypeScript web app with Android and Electron desktop wrappers.

The picture is drawn on a 2D canvas. Floors and walls are procedural textures (wood, carpet, concrete, brick) with baked contact shadows. Each prop is painted once into a cached picture, with grain, seams, screens, and fittings, then drawn as that picture. The flashlight is a warmer beam inside the same cone. No third-party images are bundled. On devices with about 4 GB of memory or less, the canvas resolution is capped automatically. There is no graphics menu.

## Web app

```sh
npm install
npm run dev      # dev server on 0.0.0.0:8080
npm run build    # production build
```

## TrueNAS custom app (HTTPS on port 8787)

The TrueNAS **Install via YAML** file is [`truenas/still-life.yaml`](truenas/still-life.yaml).
Paste that whole file into the custom app YAML editor. It builds the `online`
branch, serves the game over HTTPS, and publishes host port **8787**.

1. In TrueNAS, open **Apps → Discover**, then **Install via YAML**.
2. Name the app `stilllife` and paste `truenas/still-life.yaml`.
3. Wait for the first start to finish cloning and building.
4. Open `https://<truenas-ip>:8787`. The certificate is issued locally, so the
   browser will warn until you continue or trust it.

No extra Caddyfile, certificate files, or `.env` file are required: the boot
script, Caddy HTTPS config, and port mapping all live in that YAML. To follow a
different git branch, change `STILL_LIFE_REF` in the same file.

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

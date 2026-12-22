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
branch, gets a trusted certificate through Cloudflare DNS, and publishes HTTPS.

1. In Cloudflare DNS, create an `A`/`AAAA` record for the game hostname that
   points at your public IP. Leave the record **DNS only** (grey cloud).
   Cloudflare’s proxy does not accept visitor HTTPS on port 8787.
2. Create a Cloudflare API token limited to that zone, with **Zone → Zone → Read**
   and **Zone → DNS → Edit**.
3. In the YAML, replace `stilllife.example.com` with your hostname and
   `replace-with-cloudflare-api-token` with that token.
4. In TrueNAS, open **Apps → Discover**, then **Install via YAML**.
5. Name the app `stilllife` and paste the edited YAML.
6. Forward TCP port **8787** to the TrueNAS host, then wait for the first start
   to finish building and issuing the certificate.
7. Open `https://<hostname>:8787`.

Cloudflare still hosts the DNS name and answers the certificate challenge.
Players then connect straight to TrueNAS on 8787, which keeps the custom port
you already use. No extra Caddyfile, certificate files, or `.env` file are
required: the boot scripts, Cloudflare certificate config, and port mapping all
live in that YAML. To follow a different git branch, change `STILL_LIFE_REF` in
the same file.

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

# Brands

Each folder here is one build of the app. The build reads `<brand>/brand.json`,
converts the logo and device pictures to small web formats, and bundles only
that brand's files.

`pnpm dev` and `pnpm build:public` use `brands/public` and write to
`apps/desktop/dist/public`.

To add another brand, copy the folder, edit its `brand.json`, and set
`BRAND=<folder>` before running `pnpm dev` or `pnpm build:public`. The output
goes to `apps/desktop/dist/<folder>`.

## brand.json

| Key | Meaning |
| --- | --- |
| `appName` | Title on the setup screen and the browser tab. |
| `logo.file` | Logo in this folder: SVG, PNG, JPEG, WebP or TIFF. Raster files are resized and converted to PNG at build time. If the file is missing the app name is shown instead. |
| `logo.height`, `logo.heightPhone` | Logo height in CSS pixels on desktop/tablet and on phones. |
| `logo.blend` | Optional CSS blend mode. `"lighten"` hides a dark background baked into the logo file. |
| `logo.alt` | Text alternative for the logo. |
| `typography.fontFamily` | Font used across the app. |
| `typography.googleFonts` | Google Fonts request for that family (needs internet on first load). |
| `typography.fontFiles` | Local fonts instead, for offline networks: `[{ "file": "fonts/My-Light.woff2", "weight": 300 }]`. When set, Google Fonts is not used. |
| `typography.titleWeight` | Weight of the large titles (300 = light). |
| `colors.accent` | Highlight colour for active macros, checkboxes and the search field. |
| `deviceImages` | Name of a folder in `image-packs/` to build in (for example `generic`). |
| `allowPrivatePacks` | Allow an image pack marked `private`. Off by default, so a shared build can't include pictures that aren't yours to share. |
| `defaultHubs` | Videohubs listed on first run. |
| `seedDemoMacros` | Adds two example macros on first run. |
| `about` | Optional. When present, the About card opens from Help > About in the desktop app (the app menu on macOS) and from the logo in the web app. It shows the version, `creator`, `company`, `license` (`name`, `summary`, `url`), `links` (`label`, `url`), `copyright` and `disclaimer`. Remove a link or leave its `url` empty to hide it. The version comes from the root `package.json`. |

## Replacing the logo

Replace `public/logo.svg` with your logo, or drop in a PNG/TIFF and change
`logo.file`.

## Device image packs

`deviceImages` names a folder in `image-packs/` (the public build uses
`generic`). See [image-packs/README.md](../image-packs/README.md) for making
your own pack and adding one to an installed app.

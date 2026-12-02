# Image packs

The pictures of each Videohub on the setup page come from an image pack, so
the look can be changed without touching the app.

- **Generic pack** (built in): clean drawings for the Videohub Mini 4x2, 6x2
  and 8x4, and the 10x10, 20x20, 40x40, 80x80 and 120x120.
- **Your own pack**: photos of your own racks, or any pictures you have the
  rights to use. Packs can be added to an installed app or a Docker server
  without rebuilding it.

## Making a pack

Create a folder in `image-packs/` with a `pack.json` and the pictures:

```json
{
  "name": "My studio",
  "images": [
    { "match": "videohub 40x40", "file": "40x40.png" },
    { "match": "videohub 20x20", "file": "20x20.png" }
  ],
  "fallback": "40x40.png"
}
```

- `match` is looked for in the model name the Videohub reports (case doesn't
  matter). The first match wins; `fallback` is used for anything else.
- Pictures can be SVG, PNG, JPEG, WebP or TIFF. A front view, cropped close,
  works best.
- Add `"private": true` for pictures you may use but not share. A brand only
  builds a private pack in if its `brand.json` has `"allowPrivatePacks": true`.

Then compile it to small WebP files:

```bash
pnpm build:image-pack <folder-name>
```

The result is in `dist/image-packs/<folder-name>/`.

## Installing a pack

Copy the compiled folder and name it `image-pack`:

| App | Where |
| --- | --- |
| Windows app | `%APPDATA%\Macros for Videohub\image-pack\`, or `image-pack\` next to `Macros for Videohub.exe` |
| Docker | Mount it at `/data/image-pack` (see `compose.yaml`) |
| Your own web server | `image-pack/` next to `index.html` |

Restart the app (or reload the page). Delete the folder to go back to the
built-in pictures.

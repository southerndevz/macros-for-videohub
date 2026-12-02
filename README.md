# Macros for Videohub

![Macros for Videohub on a Windows PC, a Mac and a tablet](docs/media/banner.png)

Macro and salvo controller for Videohub video routers. Save the current routing
as a macro, recall it with a press of a button, and observe state changes
even when the routing is changed from another panel or software.

- Live state: the macro that matches the router's current routing is highlighted.
- Duplicate guard: a macro identical to one you already have is not saved twice.
- Per-router macros: each Videohub keeps its own set, keyed by its unique ID.
- Import and export as plain, readable JSON.
- Layouts for desktop, tablet and phone.

## See it in action

![Recalling macros on the Videohub simulator](docs/media/demo.gif)

Recorded against the built-in simulator (`pnpm mock`). The highlight follows the
router's live routing, including the change made from another controller
halfway through. With Use TAKE on, the first press arms a macro and the second
sends it.

## Install

Downloads are on the [Releases](https://github.com/southerndevz/macros-for-videohub/releases)
page. The computer running the app needs to reach the Videohub on TCP port 9990.

### Windows

Run `Macros-for-Videohub-Setup-<version>.exe`. The installer isn't code-signed
yet, so Windows SmartScreen may warn the first time: choose More info, then Run
anyway.

### macOS

Download the `.dmg` for your Mac (`arm64` for Apple Silicon, `x64` for Intel)
and drag the app to Applications. The app isn't notarized by Apple yet, so the
first time:

- macOS 15 or later: open it once, then go to System Settings > Privacy &
  Security and choose Open Anyway.
- Earlier versions: right-click the app, choose Open, then Open again.

If macOS says the app is damaged, clear the download flag and try again:

```bash
xattr -cr "/Applications/Macros for Videohub.app"
```

### Docker (server for the whole network)

Run the server on any machine with Docker, then open `http://<server-ip>:8080`
from computers, tablets and phones on the network.

```bash
docker run -d --name macros-for-videohub --restart unless-stopped -p 8080:8080 -v macros-data:/data ghcr.io/southerndevz/macros-for-videohub:latest
```

Or with Compose, using the [compose.yaml](compose.yaml) from this repository:

```bash
docker compose up -d
```

To update to a newer version:

```bash
docker compose pull && docker compose up -d
```

The image works on x86 and ARM (including a Raspberry Pi 4 or 5 with a 64-bit
OS). For a machine without internet access, download
`macros-for-videohub-docker-amd64.tar.gz` from Releases, copy it over and load
it, then start it as above:

```bash
docker load -i macros-for-videohub-docker-amd64.tar.gz
```

#### Sign-in and shared macros

The server keeps the saved Videohubs and macro banks in `/data`, so every
device signed in to it sees the same list, and changes made on one device show
up on the others straight away. View settings such as grid or list and Use TAKE
stay per device.

The first sign-in uses the password `admin` (or `ADMIN_PASSWORD` if you set
one), and the app then asks you to choose a new one. It's stored as a salted
hash in `/data/auth.json`. Change it later from the gear menu; doing so signs
out every other device. Sessions last 30 days.

Forgot the password? Delete the password file and restart, which sets the
default password again and keeps your macros:

```bash
docker exec macros-for-videohub rm /data/auth.json
```

```bash
docker restart macros-for-videohub
```

To start completely fresh, remove the container and its volume (this deletes
all saved Videohubs and macros, so export them first):

```bash
docker compose down -v
```

Settings, all optional (`-e NAME=value`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | Port the app is served on |
| `ADMIN_PASSWORD` | `admin` | Password for the first sign-in |
| `REQUIRE_LOGIN` | `true` | Set to `false` to turn the sign-in off |
| `DATA_DIR` | `/data` | Where hubs, macros and the password are kept |
| `IMAGE_PACK_DIR` | `/data/image-pack` | Folder checked for an image pack |
| `VIDEOHUB_PORTS` | `9990` | TCP ports the server may connect to |
| `DISCOVERY` | `true` | Show Videohubs found on the network on the home page |

Finding Videohubs on the network uses multicast, which only reaches a container
run with `network_mode: host` (Linux). Adding a Videohub by IP address works
either way.

The desktop apps don't use any of this: they have no sign-in and keep their
hubs and macros on the computer itself.

## Image packs

The Videohub pictures come from swappable image packs. A generic pack is built
in, and you can add your own (for example, photos of your racks) to an
installed app or a Docker server without rebuilding. See
[image-packs/README.md](image-packs/README.md).

## Development

Needs Node.js 20 or later and pnpm.

```bash
pnpm install
pnpm build
pnpm dev
```

Open http://localhost:3000 and add your Videohub by IP address. Without a
router at hand, run the simulator in a second terminal and add `127.0.0.1`:

```bash
pnpm mock
```

| Command | What it does |
| --- | --- |
| `pnpm test` | Runs the test suite |
| `pnpm build:win` | Windows installer in `apps/desktop/release` |
| `pnpm build:mac` | macOS disk images in `apps/desktop/release` (runs on a Mac only) |
| `pnpm build:server` then `pnpm serve` | The Docker server, run directly on Node.js |
| `docker build -t macros-for-videohub .` | The Docker image |
| `pnpm build:image-pack <name>` | Compiles a device image pack from `image-packs/<name>` |
| `pnpm probe <ip>` | Prints the raw status dump of a Videohub |

All versions are the same web app plus a small server that talks to the
Videohub over TCP and serves the app; browsers can't open TCP connections
themselves. Branding (name, logo, fonts, colours) is set per build in
`brands/`; see [brands/README.md](brands/README.md).

### Releasing

Bump `version` in `package.json` and `apps/desktop/package.json`, then push a
tag:

```bash
git tag v1.0.0
```

```bash
git push origin v1.0.0
```

GitHub Actions builds the Windows installer, both Mac disk images and the
Docker image, publishes the image to `ghcr.io`, and creates a draft release
with the files attached. Check the draft, then publish it.

If a release run fails, fix the problem on `main`, then use Run workflow on the
Actions tab with the existing tag (for example `v1.0.0`) to release it again.

### Project layout

| Folder | Contents |
| --- | --- |
| `packages/protocol` | Parser and serializer for the Videohub Ethernet protocol |
| `packages/hub-core` | Connection, live state, macro matching, import/export |
| `packages/mock-videohub` | Videohub simulator for development and tests |
| `apps/desktop` | The app (React + Vite) |
| `apps/desktop/server` | Web server and WebSocket-to-TCP bridge (Docker, desktop) |
| `apps/desktop/electron` | Desktop app shell (Windows, macOS) |
| `image-packs/generic` | Unbranded device drawings |
| `docs/protocol-notes.md` | Videohub protocol notes |

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Copyright © 2026 Sibonelo Francis Gwala, trading as Southern Developers. Released under the
[MIT License with the Commons Clause](LICENSE): you may use, modify and share
it, including at work, but you may not sell it, or sell a product or service
whose value comes substantially from it. Contributions are accepted under the
same license.

## No warranty

This software is provided "as is", without warranty of any kind; see the
[LICENSE](LICENSE). Macros change live routing the moment they are recalled, so
test them before relying on them in a live production and keep another way to
control your router.

## Security and privacy

- The Docker server asks for a single shared admin password; the desktop apps
  only accept connections from the computer they run on. The sign-in is a
  simple guard, not hardened internet security, and it doesn't stop anyone
  talking to a Videohub directly, since the Videohub's own control protocol has
  no password. Run the server only on a trusted network, change the default
  password, and never expose it to the internet.
- There is no analytics or tracking. The Docker server keeps saved Videohubs
  and macros in its data folder; the desktop apps keep them on the computer.
- The app loads its typeface from Google Fonts, so Google receives a request
  (including your IP address) when it starts.

## Trademarks

Macros for Videohub is an independent project, not affiliated with or endorsed
by Blackmagic Design. Blackmagic Design and Videohub are trademarks of
Blackmagic Design Pty Ltd, used here only to identify compatible hardware.
Other product names are trademarks of their respective owners.

## Support

If you wish to support my development endeavours you are welcome to
[buy me a Ko-fi](https://ko-fi.com/southerndevz).

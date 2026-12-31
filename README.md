# Ferrosonic Web Control

Browser UI for managing a [ferrosonic-ng](https://github.com/dx616b/ferrosonic-ng) player daemon: transport, volume, seek, queue, repeat, and connection status.

Ferrosonic itself is a Rust Subsonic TUI/daemon. This app talks to `ferrosonicd` over its Unix-socket IPC (`u32` LE length-prefixed JSON frames). When no daemon socket is available, it runs a full interactive **demo mode** so the UI stays usable.

## Install

Ships as one executable, the same way Ferrosonic does. The machine that runs it does not need Node.js.

```bash
curl -sSf https://raw.githubusercontent.com/dx616b/ferrosonic-ui/main/install.sh | sh
```

That installs runtime dependencies (`mpv`, PipeWire, WirePlumber, D-Bus), the binary, links `ferrosonic`, and enables a user service that keeps the player and page on port 4317, all interfaces (`0.0.0.0`).

The install provides both commands from one binary:

```bash
ferrosonic                  # terminal UI
ferrosonic --daemon         # player daemon and web UI on port 4317, all interfaces
ferrosonic --daemon --no-ui # player daemon only
ferrosonic -c FILE -v       # same terminal flags as Ferrosonic
ferrosonic-ui               # web UI in the foreground
```

`--hostname` and `--port` choose where the page listens (`FERROSONIC_UI_HOST`, `FERROSONIC_UI_PORT`). Audio needs `mpv` (installed by the script).

Install a specific release (including a release candidate) by setting `FERROSONIC_VERSION`:

```bash
curl -sSf https://raw.githubusercontent.com/dx616b/ferrosonic-ui/main/install.sh | FERROSONIC_VERSION=0.4.21 sh
```

On an existing host, a side-by-side UI-only test install can use a separate directory, service, and port without starting another player:

```bash
curl -sSf https://raw.githubusercontent.com/dx616b/ferrosonic-ui/main/install.sh | env \
  FERROSONIC_VERSION=0.4.21 \
  FERROSONIC_INSTALL_DIR="$HOME/.local/share/ferrosonic-ui-test" \
  FERROSONIC_UNIT_NAME=ferrosonic-ui-test.service \
  FERROSONIC_UI_PORT=4318 \
  FERROSONIC_UI_ONLY=1 \
  FERROSONIC_SKIP_DEPENDENCIES=1 \
  sh
```

Restart or stop the default background service:

```bash
systemctl --user restart ferrosonic-ui.service
systemctl --user stop ferrosonic-ui.service
```

Build the binary yourself (needs Node.js and [Bun](https://bun.sh)).
The player backend is vendored in [`ferrosonic-ng/`](./ferrosonic-ng), so a normal checkout contains everything needed:

```bash
npm install
npm run build:exe
./dist/ferrosonic-ui
```

### Develop

```bash
npm install
npm run dev -- --port 4317 --hostname 127.0.0.1
```

### Live daemon

Point the Next.js server at your ferrosonic socket:

```bash
export FERROSONIC_SOCK="$XDG_RUNTIME_DIR/ferrosonic/ferrosonicd.sock"
# or: /tmp/ferrosonic-$(id -u)/ferrosonicd.sock
npm run dev -- --port 4317 --hostname 127.0.0.1
```

Force modes:

- `FERROSONIC_FORCE_DEMO=1` — always use the in-process demo player
- `FERROSONIC_FORCE_DAEMON=1` — always attempt the Unix socket

## What the UI controls

Library, Queue, Quick Play, Playlists, Server, and Settings. The player bar stays pinned while the page scrolls. Library, search, Quick Play lists, stars, playlist edits, cover art, and genre metadata query Navidrome directly, reusing Ferrosonic’s existing server login. Playback, queue, and player settings (including server setup) go through daemon IPC. Theme, cava, and desktop notifications stay in the terminal UI.

## Player backend

The full player backend lives in [`ferrosonic-ng/`](./ferrosonic-ng) and is maintained in this repository alongside the web UI. The upstream project is [dx616b/ferrosonic-ng](https://github.com/dx616b/ferrosonic-ng). Slim IPC reference sources remain under [`reference/ferrosonic-ng`](./reference/ferrosonic-ng).

## Stack

Next.js, TypeScript, and Tailwind CSS. The look follows Ferrosonic’s cyan/yellow-on-dark terminal.

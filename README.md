<p align="center">
  <img src="docs/banner.png" alt="Playdeck: ten classic games and one 4-letter code" width="880" />
</p>

<p align="center">
  <b>Ten classic browser games. Six for two players, four solo.</b><br />
  Share a four-letter code and play browser to browser with no account, no install, and no game server.
</p>

<p align="center">
  <a href="https://github.com/omsingh02/playdeck/actions/workflows/ci.yml"><img src="https://github.com/omsingh02/playdeck/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-522BEE" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/TypeScript-React%2018-3178C6" alt="TypeScript and React 18" />
  <img src="https://img.shields.io/badge/multiplayer-WebRTC%20(PeerJS)-FFC929" alt="WebRTC multiplayer via PeerJS" />
</p>

<p align="center">
  <a href="https://playdeck.omsingh.me"><strong>Play online</strong></a> &nbsp;·&nbsp;
  <a href="#the-games">The games</a> &nbsp;·&nbsp;
  <a href="#screenshots">Screenshots</a> &nbsp;·&nbsp;
  <a href="#how-two-players-connect">How it works</a> &nbsp;·&nbsp;
  <a href="#run-locally">Run locally</a>
</p>

<p align="center">
  <img src="docs/screenshots/hub.webp" alt="Playdeck hub showing filters and themed game tiles" width="880" />
</p>

## Why Playdeck

Playdeck opens straight onto the board without accounts, ads, or pop-ups.

- Share one four-letter code to play over WebRTC. Every two-player game also runs offline on one screen in Pass & Play.
- Each game has its own board theme, synthesized Web Audio sound effects, optional ambient music, and haptics. Settings and high scores live in `localStorage`.
- The app ships as a static bundle with no backend database and no analytics code. All ten font families are self-hosted Latin WOFF2 subsets under SIL OFL 1.1 (`public/fonts/LICENSES.md`).

## The games

| Game | Mode | Route | Notes |
|---|---|---|---|
| Battleship | 2 players / Pass & Play | `/play/battleship` | Online play uses protocol version 2 with SHA-256 fleet commitments verified after the round ends |
| Connect Four | 2 players / Pass & Play | `/play/connect-four` | Seven columns with validated drops, win detection, and keyboard play |
| Checkers | 2 players / Pass & Play | `/play/checkers` | Forced capture, multi-jump continuation, promotion ends turn, and a 40-move no-progress draw |
| Reversi | 2 players / Pass & Play | `/play/reversi` | Disc flipping, automatic pass when no legal move exists, and validated remote moves |
| Tic Tac Toe | 2 players / Pass & Play | `/play/tic-tac-toe` | Three in a row on a chalkboard with consent rematch and alternating first move |
| Dots & Boxes | 2 players / Pass & Play | `/play/dots-and-boxes` | Five-by-five dot grid with 24 px SVG hitboxes and keyboard line drawing |
| Snake | Solo | `/play/snake` | Twenty-by-twenty grid, two-step input queue, monotonic speed schedule, full-board win |
| Simon Says | Solo | `/play/simon-says` | Growing pad sequence with keyboard support and tracked timers |
| Minesweeper | Solo | `/play/minesweeper` | Nine-by-nine grid with 10 mines and a safe 3x3 opening click; flagged first click does not consume the opener |
| Whack-a-Mole | Solo | `/play/whack-a-mole` | Thirty seconds, nine holes, and combo breaks when an untouched mole expires |

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/lobby.webp" alt="Two-player room lobby with 4-letter code" /><br /><sub>Host lobby and 4-letter code</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/connect-four.webp" alt="Connect Four board" /><br /><sub>Connect Four</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/tictactoe.webp" alt="Chalkboard Tic Tac Toe" /><br /><sub>Tic Tac Toe</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/battleship.webp" alt="Battleship fleet placement grid" /><br /><sub>Battleship War Room</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/snake.webp" alt="Retro handheld Snake" /><br /><sub>Snake</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/minesweeper.webp" alt="Classic Minesweeper grid" /><br /><sub>Minesweeper</sub></td>
  </tr>
</table>

## How two players connect

```mermaid
flowchart LR
  H["Host browser<br/>creates playdeck-XXXX"] <-->|"1. Signaling (PeerJS)"| S["PeerJS server +<br/>Google STUN"]
  G["Guest browser<br/>enters 4-letter code"] <-->|"2. Offer / answer + ICE"| S
  H <==>|"3. Direct WebRTC DataChannel<br/>versioned envelopes"| G
```

The host registers a namespaced `playdeck-XXXX` room ID with PeerJS's signaling server (configurable via `VITE_PEER_*` variables in `.env.example`), and Google STUN servers assist ICE negotiation. After the handshake verifies game ID and protocol version, moves travel directly between the two browsers inside ordered, acknowledged envelopes (`src/lib/net/protocol.ts`, `src/lib/net/session.ts`). A room seats one guest and refuses additional joiners with `Room is full`. PeerJS loads lazily only when a lobby opens.

## Run locally

```sh
git clone https://github.com/omsingh02/playdeck
cd playdeck
npm install
npm run dev    # http://localhost:8080
```

The dev server binds to all interfaces (`vite.config.ts`) so a phone on the same Wi-Fi network can test two-player games.

| Command | Purpose |
|---|---|
| `npm test` | Run Vitest unit and component tests (44 files, 1229 tests) |
| `npm run typecheck` | Run `tsc -p tsconfig.app.json --noEmit` |
| `npm run lint` | Run ESLint with `--max-warnings 0` |
| `npm run build` | Build the static production bundle into `dist/` |
| `node scripts/check-size.mjs` | Check entry JS gzip size against the 125 KiB CI ceiling |
| `npm run build:e2e && npm run test:e2e` | Run Playwright E2E and axe checks against `scripts/peer-server.mjs` |

## Limits

- Strict NATs: two-player mode has no TURN relay configured by default, so devices behind symmetric or strict NATs can fall back to Pass & Play. You can supply `VITE_TURN_*` variables in `.env.example` if you run a relay.
- Public signaling: by default, signaling uses PeerJS's shared public server (`0.peerjs.com`). Override it with `VITE_PEER_HOST`, `VITE_PEER_PORT`, `VITE_PEER_PATH`, and `VITE_PEER_SECURE`.
- Battleship link drops: if the connection drops mid-round, Battleship holds the round on screen until the link returns; switching to Pass & Play starts a new game because the opponent's fleet stays on their device.
- Static hosting: direct visits to `/play/<slug>` require SPA fallback routing to `index.html`.
- TypeScript strictness: `tsconfig.app.json` currently keeps `strict: false` as tracked technical debt.
- Entry bundle: lazy-loading PeerJS reduced the entry JS chunk from 139.29 kB gzip to 113.16 KiB gzip (`scripts/check-size.mjs`), above the 100 kB target due to React, React Router, and Radix UI remaining in the entry bundle.

## License

[MIT](LICENSE), Copyright (c) 2026 Om Singh

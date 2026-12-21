<p align="center">
  <img src="docs/banner.png" alt="Playdeck — Ten classic games. One 4-letter code." width="880" />
</p>

<p align="center">
  <b>Ten classic browser games. Six for two players, four solo.</b><br />
  Share a four-letter code and play directly browser-to-browser — no account, no install, no game server.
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

Most browser game sites wrap a simple game in accounts, ads, and pop-ups before you can make a first move. Playdeck opens straight onto the board:

- **One 4-letter code to play together.** Host a room, share the invite link or 4-letter code, and connect over WebRTC. Every two-player game also works offline in **Pass & Play**.
- **Ten distinct themes, zero accounts.** Each game has its own board surface, palette, synthesized sound effects, optional ambient music, and haptics. Settings stay in your browser (`localStorage`).
- **Lightweight static app.** Runs entirely in the browser with no backend database or analytics code.

## The games

| Game | Mode | Route | What it is |
|---|---|---|---|
| **Battleship** | 2 players / Pass & Play | `/play/battleship` | Place your fleet, call coordinates, and sink your opponent's ships. Online, each fleet is locked in before the first shot and checked against it at the end |
| **Connect Four** | 2 players / Pass & Play | `/play/connect-four` | Drop discs into the rack and line up four in a row |
| **Checkers** | 2 players / Pass & Play | `/play/checkers` | Jump, capture, and crown kings on a wooden board |
| **Reversi** | 2 players / Pass & Play | `/play/reversi` | Sandwich and flip opponent discs to control the board |
| **Tic Tac Toe** | 2 players / Pass & Play | `/play/tic-tac-toe` | Three in a row on a schoolyard chalkboard |
| **Dots & Boxes** | 2 players / Pass & Play | `/play/dots-and-boxes` | Draw lines on notebook paper and close squares to score |
| **Snake** | Solo | `/play/snake` | Eat, grow, and avoid your tail as speed increases |
| **Simon Says** | Solo | `/play/simon-says` | Watch the tones and repeat longer sequences |
| **Minesweeper** | Solo | `/play/minesweeper` | Read the numbers, flag mines, and clear the grid |
| **Whack-a-Mole** | Solo | `/play/whack-a-mole` | Thirty seconds, nine holes, and a combo counter |

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/lobby.webp" alt="2-player room lobby with 4-letter code" /><br /><sub>Host lobby &amp; 4-letter code</sub></td>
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
  H["Host browser<br/>generates 4-letter code"] <-->|"1. Signaling (PeerJS)"| S["PeerJS server +<br/>Google STUN"]
  G["Guest browser<br/>enters code or opens link"] <-->|"2. Offer / answer + ICE"| S
  H <==>|"3. Direct WebRTC DataChannel<br/>moves &amp; state sync"| G
```

The host registers its four-letter code with PeerJS's public signaling server, and Google STUN servers help both browsers resolve their public addresses. Once the handshake completes, game moves flow directly between the two browsers over a WebRTC DataChannel.

## Run locally

```sh
git clone https://github.com/omsingh02/playdeck
cd playdeck
npm install
npm run dev    # http://localhost:8080
```

The dev server binds to all interfaces (`vite.config.ts`), so a phone on the same Wi-Fi network can open it directly to test two-player games.

| Command | Purpose |
|---|---|
| `npm test` | Run Vitest checks (`head.test.ts`, `registry.test.ts`) offline |
| `npx tsc -p tsconfig.app.json --noEmit` | Typecheck `src/` |
| `npm run build` | Build production static bundle into `dist/` |
| `npm run lint` | Run ESLint across the repository |

## Limits

- **Strict NATs:** Two-player mode requires internet access for signaling and STUN; no TURN relay is configured, so devices behind symmetric/strict NATs may fall back to **Pass & Play**.
- **Room codes:** A four-letter code is an invite, not an access token — connecting to an active room replaces the current guest (`setupConnection` in `src/hooks/usePeer.ts`).
- **Static hosting:** Direct visits to `/play/<slug>` require SPA fallback routing to `index.html`.
- **Fonts:** Web fonts load from Google Fonts in `index.html`.

## License

[MIT](LICENSE) — Copyright (c) 2026 Om Singh

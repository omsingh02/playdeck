# Playdeck

Ten classic browser games. Six are for two players: one hosts and shares a four-letter code, the other joins. Four are solo. No account, no analytics code.

    npm install && npm run dev    # http://localhost:8080

On this tree: 10 games (6 two-player, 4 solo), 16 runtime dependencies, 62 tracked files, 8,275 lines under `src/`. The commands at the end re-check each number.

## Develop

    npm test          # registry checks, no network
    npm run build     # static site in dist/
    npm run lint

The dev server listens on all interfaces (`vite.config.ts`), so a phone on the same network can open it to test two-player games.

## How two players connect

The host's browser registers its code with PeerJS's public signaling server. The guest asks the same server for that code, and the server introduces the two browsers. STUN servers run by Google let each browser learn its public address. After that, moves go browser to browser over WebRTC.

## Limits

- Needs internet for the signaling server and STUN. No TURN relay is configured, so two devices behind strict NATs may not connect.
- A room code is not a password: a new connection to a live code replaces the current guest (`setupConnection` in `src/hooks/usePeer.ts`).
- `/play/<slug>` URLs need a static host that falls back to `index.html`.
- Fonts load from Google Fonts (`src/index.css`).

## Re-check the numbers

    grep -c '^    id:' src/lib/games.ts                                    # 10
    grep -c 'solo: false' src/lib/games.ts                                 # 6
    node -p "Object.keys(require('./package.json').dependencies).length"  # 16
    git ls-files | wc -l                                                   # 62
    git ls-files src | grep -v '\.png$' | xargs cat | wc -l                # 8275

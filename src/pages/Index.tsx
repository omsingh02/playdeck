import { useCallback, useMemo, useState, lazy, Suspense, useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation, useNavigate } from "react-router-dom";
import { Users, User, Gamepad2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GameLobby } from "@/components/GameLobby";
import { ConnectionOverlay } from "@/components/ConnectionNotice";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { GameShell } from "@/components/GameShell";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { HubTile } from "@/components/hub/HubTile";
import { usePeer } from "@/hooks/usePeer";
import { GAMES, GAME_BY_SLUG, SITE_NAME, SITE_URL, type GameId } from "@/lib/games";

const TicTacToe = lazy(() => import("@/components/games/TicTacToe").then(m => ({ default: m.TicTacToe })));
const ConnectFour = lazy(() => import("@/components/games/ConnectFour").then(m => ({ default: m.ConnectFour })));
const Battleship = lazy(() => import("@/components/games/Battleship").then(m => ({ default: m.Battleship })));
const Reversi = lazy(() => import("@/components/games/Reversi").then(m => ({ default: m.Reversi })));
const Checkers = lazy(() => import("@/components/games/Checkers").then(m => ({ default: m.Checkers })));
const Minesweeper = lazy(() => import("@/components/games/Minesweeper").then(m => ({ default: m.Minesweeper })));
const Snake = lazy(() => import("@/components/games/Snake").then(m => ({ default: m.Snake })));
const SimonSays = lazy(() => import("@/components/games/SimonSays").then(m => ({ default: m.SimonSays })));
const WhackAMole = lazy(() => import("@/components/games/WhackAMole").then(m => ({ default: m.WhackAMole })));
const DotsAndBoxes = lazy(() => import("@/components/games/DotsAndBoxes").then(m => ({ default: m.DotsAndBoxes })));

type Filter = "all" | "duo" | "solo";

const Index = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const slug = location.pathname.startsWith("/play/")
    ? decodeURIComponent(location.pathname.slice("/play/".length).replace(/\/+$/, ""))
    : null;
  const game = slug ? GAME_BY_SLUG[slug] : null;
  const isKnownRoute = location.pathname === "/" || !!game;

  // "lobby" = choosing host/join, "live" = playing
  const [live, setLive] = useState(false);

  const handlePeerMessage = useCallback((data: unknown) => {
    if (data && typeof data === "object" && "type" in data) {
      if ((data as { type: string }).type === "start") setLive(true);
    }
  }, []);

  const peer = usePeer(handlePeerMessage, { game: game?.id });
  const { disconnect } = peer;

  // Set when a broken online game carries on as Pass & Play on this device.
  const [localFallback, setLocalFallback] = useState(false);

  // Solo games skip the lobby entirely; leaving a game resets peer state.
  useEffect(() => {
    setLocalFallback(false);
    if (!game) {
      setLive(false);
      return;
    }
    setLive(game.solo);
  }, [game]);

  const goHome = useCallback(() => {
    disconnect();
    navigate("/");
  }, [disconnect, navigate]);

  // From the lobby: drop any half-open connection and play Pass & Play.
  const startLocal = useCallback(() => {
    disconnect();
    setLive(true);
  }, [disconnect]);

  // From a broken online game: keep the board, stop talking to the network.
  const continueHere = useCallback(() => {
    disconnect();
    setLocalFallback(true);
  }, [disconnect]);

  // "reconnecting" still counts as online: the overlay blocks the board, and
  // anything sent meanwhile is replayed once the link is back.
  const linkUp = peer.status === "connected" || peer.status === "reconnecting";
  const isOnline = live && !game?.solo && !localFallback && linkUp;
  const onlineBroken = live && !!game && !game.solo && !localFallback;
  const commonProps = useMemo(
    () => ({
      onBack: goHome,
      isOnline,
      isHost: peer.isHost,
      sendData: isOnline ? peer.sendData : undefined,
      attach: peer.attach,
    }),
    [goHome, isOnline, peer.isHost, peer.sendData, peer.attach]
  );

  const renderGame = (id: GameId) => {
    switch (id) {
      case "tictactoe": return <TicTacToe {...commonProps} />;
      case "connectfour": return <ConnectFour {...commonProps} />;
      // A Battleship round cannot continue on one device, so "Play here" is a new game under a new key.
      case "battleship": return <Battleship key={localFallback ? "here" : "link"} {...commonProps} gaveUpOnline={localFallback} />;
      case "reversi": return <Reversi {...commonProps} />;
      case "checkers": return <Checkers {...commonProps} />;
      case "dotsandboxes": return <DotsAndBoxes {...commonProps} />;
      case "minesweeper": return <Minesweeper onBack={goHome} />;
      case "snake": return <Snake onBack={goHome} />;
      case "simon": return <SimonSays onBack={goHome} />;
      case "whackamole": return <WhackAMole onBack={goHome} />;
      default: return null;
    }
  };

  /* ---------------------------------------------------------------- 404 */
  if (!isKnownRoute) {
    return (
      <GameShell themeId="lobby">
        <Helmet>
          <title>Page not found — {SITE_NAME}</title>
          <meta name="robots" content="noindex" />
        </Helmet>
        <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-5 px-6 text-center">
          <p className="font-brand text-8xl font-bold text-primary">404</p>
          <h1 className="font-brand text-3xl font-bold">This page doesn't exist</h1>
          <p className="max-w-xs text-sm text-muted-foreground">
            The link may be mistyped, or the game was renamed.
          </p>
          <Button variant="sticker" size="lg" onClick={() => navigate("/")}>
            Back to all games
          </Button>
        </div>
      </GameShell>
    );
  }

  /* ------------------------------------------------------------- in game */
  if (game) {
    const head = (
      <Helmet>
        <title>{`Play ${game.title} online — ${SITE_NAME}`}</title>
        <meta name="description" content={game.description} />
        <link rel="canonical" href={`${SITE_URL}/play/${game.slug}`} />
        <meta property="og:title" content={`Play ${game.title} online — ${SITE_NAME}`} />
        <meta property="og:description" content={game.description} />
        <meta property="og:url" content={`${SITE_URL}/play/${game.slug}`} />
      </Helmet>
    );

    if (!live) {
      return (
        <GameShell themeId={game.id}>
          {head}
          <GameLobby
            gameName={game.title}
            onBack={goHome}
            onLocalPlay={startLocal}
            onGameStart={() => setLive(true)}
            peerId={peer.peerId}
            status={peer.status}
            lastError={peer.lastError}
            isHost={peer.isHost}
            hostGame={peer.hostGame}
            joinGame={peer.joinGame}
            sendData={peer.sendData}
            disconnect={peer.disconnect}
          />
        </GameShell>
      );
    }

    return (
      <GameShell themeId={game.id}>
        {head}
        <ErrorBoundary resetKey={slug} onBack={goHome}>
          <Suspense fallback={<LoadingScreen name={game.title} />}>{renderGame(game.id)}</Suspense>
        </ErrorBoundary>
        <ConnectionOverlay
          reconnecting={onlineBroken && peer.status === "reconnecting"}
          error={onlineBroken ? peer.lastError : null}
          onLeave={goHome}
          onPlayHere={continueHere}
        />
      </GameShell>
    );
  }

  /* ----------------------------------------------------------------- hub */
  return <Hub onSelect={(s) => navigate(`/play/${s}`)} />;
};

function Hub({ onSelect }: { onSelect: (slug: string) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const games = GAMES.filter(g =>
    filter === "all" ? true : filter === "solo" ? g.solo : !g.solo
  );

  return (
    <GameShell themeId="lobby">
      <Helmet>
        <title>{`${SITE_NAME} — ${GAMES.length} classic browser games, ${GAMES.filter((g) => !g.solo).length} for two players`}</title>
        <meta
          name="description"
          content="Battleship, Snake, Connect Four and more. Play solo, or share a 4-letter code and play a friend in the browser. No app, no account."
        />
        <link rel="canonical" href={`${SITE_URL}/`} />
      </Helmet>

      <div className="min-h-[100dvh] flex flex-col">
        <header
          className="sticky top-0 z-30 border-b-[3px] border-foreground bg-background"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between">
            <a
              href="/"
              onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0 }); }}
              className="flex items-center gap-2.5"
              aria-label={`${SITE_NAME} home`}
            >
              <img src="/favicon.svg" alt="" width={36} height={36} className="w-9 h-9" />
              <span className="font-brand text-2xl font-bold tracking-tight">{SITE_NAME}</span>
            </a>
            <SettingsDrawer />
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6">
          <section className="pt-10 pb-8 sm:pt-16 sm:pb-12">
            <h1 className="font-brand text-[2.75rem] leading-[1.05] sm:text-7xl font-bold tracking-tight">
              Ten games.
              <br />
              <span className="mt-2 inline-block -rotate-2 rounded-2xl border-[3px] border-foreground bg-accent px-3 text-accent-foreground sm:px-4">
                One code
              </span>{" "}
              to your friend.
            </h1>
            <p className="mt-5 max-w-lg text-base sm:text-lg leading-relaxed text-muted-foreground">
              Pick a game, share a four-letter code, and play together in the browser.
              Nothing to install, nothing to sign up for.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <FilterChip active={filter === "all"} onClick={() => setFilter("all")} icon={Gamepad2} label={`All ${GAMES.length}`} />
              <FilterChip active={filter === "duo"} onClick={() => setFilter("duo")} icon={Users} label="2 players" />
              <FilterChip active={filter === "solo"} onClick={() => setFilter("solo")} icon={User} label="Solo" />
            </div>
          </section>

          <section aria-label="Games">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-5 [grid-auto-flow:dense]">
              {games.map((g, i) => (
                <HubTile
                  key={g.id}
                  id={g.id}
                  title={g.title}
                  tagline={g.tagline}
                  players={g.players}
                  solo={g.solo}
                  size={filter === "all" ? g.size : g.size === "lg" ? "md" : g.size}
                  index={i}
                  href={`/play/${g.slug}`}
                  onSelect={() => onSelect(g.slug)}
                />
              ))}
            </div>
          </section>

          <section className="mt-14 sm:mt-20">
            <h2 className="font-brand text-2xl sm:text-3xl font-bold tracking-tight">
              How playing together works
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-3 sm:gap-5">
              <Step n="1" tone="bg-primary text-primary-foreground" title="Pick a game" body="Choose any two-player game from the deck." />
              <Step n="2" tone="bg-accent text-accent-foreground" title="Share the code" body="Your device creates a four-letter room code. Send it however you like." />
              <Step n="3" tone="bg-secondary text-secondary-foreground" title="Play in real time" body="Moves go straight between your two devices. A public server only introduces them." />
            </div>
          </section>
        </main>

        <footer className="mt-16 border-t-[3px] border-foreground">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <img src="/favicon.svg" alt="" width={28} height={28} loading="lazy" className="w-7 h-7" />
              <span className="font-brand text-lg font-bold">{SITE_NAME}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              No account · no analytics · peer-to-peer
            </p>
          </div>
        </footer>
      </div>
    </GameShell>
  );
}

function FilterChip({
  active, onClick, icon: Icon, label,
}: { active: boolean; onClick: () => void; icon: typeof Users; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={[
        "inline-flex items-center gap-2 h-11 px-5 rounded-full border-[3px] border-foreground text-sm font-semibold",
        "transition-[transform,box-shadow] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        active
          ? "bg-primary text-primary-foreground shadow-[3px_3px_0_hsl(var(--foreground))]"
          : "bg-card text-foreground hover:bg-secondary",
      ].join(" ")}
      style={{ touchAction: "manipulation" }}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );
}

function Step({ n, tone, title, body }: { n: string; tone: string; title: string; body: string }) {
  return (
    <div className="rounded-3xl border-[3px] border-foreground bg-card p-5 shadow-[4px_4px_0_hsl(var(--foreground))]">
      <span className={`grid h-10 w-10 place-items-center rounded-full border-[3px] border-foreground font-brand text-lg font-bold ${tone}`}>
        {n}
      </span>
      <h3 className="mt-3 font-brand text-xl font-bold">{title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

function LoadingScreen({ name }: { name: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4">
      <div className="w-9 h-9 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
      <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">Loading {name}</p>
    </div>
  );
}

export default Index;

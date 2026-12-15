import { useCallback, useMemo, useState, lazy, Suspense, useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation, useNavigate } from "react-router-dom";
import { Users, User, Sparkles, Link2, Wifi, Gamepad2 } from "lucide-react";
import { GameLobby } from "@/components/GameLobby";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { GameShell } from "@/components/GameShell";
import { HubTile } from "@/components/hub/HubTile";
import { usePeer } from "@/hooks/usePeer";
import { GAMES, GAME_BY_SLUG, SITE_NAME, SITE_URL, type GameId } from "@/lib/games";
import logo from "@/assets/logo.png";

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

  const peer = usePeer(handlePeerMessage);

  // Solo games skip the lobby entirely; leaving a game resets peer state.
  useEffect(() => {
    if (!game) {
      setLive(false);
      return;
    }
    setLive(game.solo);
  }, [game]);

  const goHome = useCallback(() => {
    peer.disconnect();
    navigate("/");
  }, [peer, navigate]);

  const isOnline = live && !game?.solo && peer.status === "connected";
  const commonProps = useMemo(
    () => ({
      onBack: goHome,
      isOnline,
      isHost: peer.isHost,
      sendData: isOnline ? peer.sendData : undefined,
      lastMessage: peer.lastMessage,
    }),
    [goHome, isOnline, peer.isHost, peer.sendData, peer.lastMessage]
  );

  const renderGame = (id: GameId) => {
    switch (id) {
      case "tictactoe": return <TicTacToe {...commonProps} />;
      case "connectfour": return <ConnectFour {...commonProps} />;
      case "battleship": return <Battleship {...commonProps} />;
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
        <div className="min-h-screen flex flex-col items-center justify-center gap-5 px-6 text-center">
          <p className="font-display text-6xl font-bold text-primary">404</p>
          <h1 className="font-display text-2xl font-semibold">This screen doesn't exist</h1>
          <p className="text-muted-foreground text-sm max-w-xs">
            The link may be mistyped or the game was renamed.
          </p>
          <button
            onClick={() => navigate("/")}
            className="h-12 px-6 rounded-xl bg-primary text-primary-foreground font-semibold"
          >
            Back to all games
          </button>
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
            onLocalPlay={() => setLive(true)}
            onGameStart={() => setLive(true)}
            peerId={peer.peerId}
            status={peer.status}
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
        <Suspense fallback={<LoadingScreen name={game.title} />}>{renderGame(game.id)}</Suspense>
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

      <div className="min-h-screen flex flex-col">
        {/* Top bar */}
        <header
          className="sticky top-0 z-30 border-b border-border/60 bg-background/70 backdrop-blur-xl"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between">
            <a
              href="/"
              onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0 }); }}
              className="flex items-center gap-2.5"
              aria-label={`${SITE_NAME} home`}
            >
              <img
                src={logo}
                alt=""
                width={36}
                height={36}
                className="w-9 h-9 rounded-xl ring-1 ring-border"
              />
              <span className="font-display text-lg font-bold tracking-tight">{SITE_NAME}</span>
            </a>
            <SettingsDrawer />
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6">
          {/* Hero */}
          <section className="pt-10 pb-8 sm:pt-16 sm:pb-12">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-[11px] font-medium tracking-wide text-muted-foreground">
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              Peer-to-peer · no account needed
            </span>
            <h1 className="mt-4 font-display text-[2.1rem] leading-[1.05] sm:text-6xl font-bold tracking-tight">
              Ten games.
              <br />
              <span className="text-primary">One code</span> to your friend.
            </h1>
            <p className="mt-4 max-w-lg text-[15px] sm:text-lg leading-relaxed text-muted-foreground">
              Pick a game, share a four-letter code, and play together in the browser.
              Nothing to install, nothing to sign up for.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-2">
              <FilterChip active={filter === "all"} onClick={() => setFilter("all")} icon={Gamepad2} label={`All ${GAMES.length}`} />
              <FilterChip active={filter === "duo"} onClick={() => setFilter("duo")} icon={Users} label="2 players" />
              <FilterChip active={filter === "solo"} onClick={() => setFilter("solo")} icon={User} label="Solo" />
            </div>
          </section>

          {/* Bento grid */}
          <section aria-label="Games">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 [grid-auto-flow:dense]">
              {games.map((g, i) => (
                <HubTile
                  key={g.id}
                  id={g.id}
                  title={g.title}
                  tagline={g.tagline}
                  players={g.players}
                  size={filter === "all" ? g.size : g.size === "lg" ? "md" : g.size}
                  index={i}
                  href={`/play/${g.slug}`}
                  onSelect={() => onSelect(g.slug)}
                />
              ))}
            </div>
          </section>

          {/* How it works */}
          <section className="mt-14 sm:mt-20">
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">
              How playing together works
            </h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <Step n="01" icon={Gamepad2} title="Pick a game" body="Choose any two-player game from the deck." />
              <Step n="02" icon={Link2} title="Share the code" body="Your device creates a four-letter room code. Send it however you like." />
              <Step n="03" icon={Wifi} title="Play in real time" body="Moves go straight between your two devices. A public server only introduces them." />
            </div>
          </section>
        </main>

        <footer className="mt-16 border-t border-border/60">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <img src={logo} alt="" width={24} height={24} loading="lazy" className="w-6 h-6 rounded-md" />
              <span className="font-display text-sm font-semibold">{SITE_NAME}</span>
            </div>
            <p className="text-xs text-muted-foreground">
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
        "inline-flex items-center gap-2 h-10 px-4 rounded-full text-sm font-medium transition-colors",
        "border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "bg-primary text-primary-foreground border-transparent"
          : "bg-card/60 text-muted-foreground border-border hover:text-foreground",
      ].join(" ")}
      style={{ touchAction: "manipulation" }}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );
}

function Step({ n, icon: Icon, title, body }: { n: string; icon: typeof Users; title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card/50 p-5">
      <div className="flex items-center gap-3">
        <span className="grid place-items-center w-9 h-9 rounded-xl bg-primary/15 text-primary">
          <Icon className="w-4.5 h-4.5" />
        </span>
        <span className="font-mono text-xs text-muted-foreground">{n}</span>
      </div>
      <h3 className="mt-3 font-display text-base font-semibold">{title}</h3>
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

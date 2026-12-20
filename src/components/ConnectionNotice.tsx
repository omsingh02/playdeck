import { useId } from "react";
import { AlertCircle, Loader2, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PLAY_HERE_LABEL, connectionTitle, type ConnectionError } from "@/lib/net/errors";

interface NoticeProps {
  error: ConnectionError;
  /** Switches to Pass & Play on this device. Leave out where it makes no sense. */
  onPlayHere?: () => void;
}

/** A failure shown in place, such as under the code box in the lobby. */
export function ConnectionNotice({ error, onPlayHere }: NoticeProps) {
  return (
    <div role="alert" className="rounded-2xl border-2 border-destructive/50 bg-destructive/10 p-4 text-left">
      <p className="flex items-start gap-2 text-sm">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <span>
          <span className="block font-semibold">{connectionTitle(error.reason)}</span>
          <span className="block text-muted-foreground">{error.message}</span>
        </span>
      </p>
      {onPlayHere && (
        <Button variant="outline" onClick={onPlayHere} className="mt-3 min-h-11 w-full">
          {PLAY_HERE_LABEL}
        </Button>
      )}
    </div>
  );
}

interface OverlayProps {
  /** "reconnecting" shows a wait screen; anything else needs an `error`. */
  reconnecting: boolean;
  error: ConnectionError | null;
  onLeave: () => void;
  onPlayHere: () => void;
}

/**
 * Covers an online game whose connection broke, so nobody keeps playing moves
 * the other side will never see. It sits above the board and takes focus.
 */
export function ConnectionOverlay({ reconnecting, error, onLeave, onPlayHere }: OverlayProps) {
  const titleId = useId();
  const bodyId = useId();
  if (!reconnecting && !error) return null;

  const title = reconnecting ? "Reconnecting…" : connectionTitle((error as ConnectionError).reason);
  const body = reconnecting
    ? "The link dropped. Hang tight while we get your friend back. Moves you make now will be sent once it's back."
    : (error as ConnectionError).message;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 px-6 backdrop-blur-sm">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="w-full max-w-sm space-y-5 rounded-3xl border-[3px] border-foreground bg-card p-6 text-center"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-destructive/40 bg-destructive/15">
          {reconnecting ? (
            <Loader2 className="h-7 w-7 animate-spin text-destructive motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <WifiOff className="h-7 w-7 text-destructive" aria-hidden="true" />
          )}
        </div>
        <div>
          <h2 id={titleId} className="font-display text-2xl font-bold">
            {title}
          </h2>
          <p id={bodyId} className="mt-1.5 text-sm text-muted-foreground">
            {body}
          </p>
        </div>
        <div className="space-y-2">
          {!reconnecting && (
            <Button onClick={onPlayHere} className="min-h-12 w-full" autoFocus>
              {PLAY_HERE_LABEL}
            </Button>
          )}
          <Button variant={reconnecting ? "default" : "ghost"} onClick={onLeave} className="min-h-12 w-full" autoFocus={reconnecting}>
            {reconnecting ? "Leave game" : "Back to games"}
          </Button>
        </div>
      </div>
    </div>
  );
}

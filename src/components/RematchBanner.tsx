import { Button } from "@/components/ui/button";
import type { RematchState } from "@/hooks/useDuoSession";

interface RematchBannerProps {
  rematch: RematchState;
  /** Say yes to the other player's request. */
  onAccept: () => void;
  /** Say no to their request, or take back your own. */
  onDecline: () => void;
  /** Close the "they passed" notice. */
  onDismiss: () => void;
}

/**
 * A rematch online needs both players to say yes. This shows where that stands and
 * offers the one next step, and renders nothing when nobody has asked.
 */
export function RematchBanner({ rematch, onAccept, onDecline, onDismiss }: RematchBannerProps) {
  if (rematch === "none") return null;

  const copy = {
    asked: "Waiting for your opponent to say yes…",
    offered: "Your opponent wants a rematch.",
    declined: "Your opponent passed on a rematch.",
  }[rematch];

  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-white/15 bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg"
    >
      <span>{copy}</span>
      <span className="flex shrink-0 items-center gap-2">
        {rematch === "offered" && (
          <>
            <Button size="sm" onClick={onAccept}>
              Accept
            </Button>
            <Button size="sm" variant="ghost" onClick={onDecline} className="text-slate-100 hover:bg-white/10 hover:text-white">
              No thanks
            </Button>
          </>
        )}
        {rematch === "asked" && (
          <Button size="sm" variant="ghost" onClick={onDecline} className="text-slate-100 hover:bg-white/10 hover:text-white">
            Cancel
          </Button>
        )}
        {rematch === "declined" && (
          <Button size="sm" variant="ghost" onClick={onDismiss} className="text-slate-100 hover:bg-white/10 hover:text-white">
            OK
          </Button>
        )}
      </span>
    </div>
  );
}

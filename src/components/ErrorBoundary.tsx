import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface Props {
  children: ReactNode;
  /** When this value changes the boundary clears its error and tries again. */
  resetKey?: unknown;
  /** Called by "Back to hub". Defaults to a full navigation to "/". */
  onBack?: () => void;
}

interface State {
  error: Error | null;
}

/**
 * Catches render errors below it so a bug in one game shows a way out
 * instead of a blank page. Event-handler and async errors are not caught by
 * React boundaries; those are handled where they happen.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Playdeck render error:", error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private back = () => {
    if (this.props.onBack) {
      this.setState({ error: null });
      this.props.onBack();
    } else {
      // Full navigation: re-rendering the crashed tree first could throw again.
      window.location.assign("/");
    }
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className="min-h-[100dvh] flex flex-col items-center justify-center gap-5 px-6 text-center bg-background text-foreground"
      >
        <h1 className="font-brand text-3xl font-bold">Something went wrong</h1>
        <p className="max-w-xs text-sm text-muted-foreground">
          This game hit an error and stopped. Your other games are fine.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="sticker" size="lg" onClick={this.back}>
            Back to hub
          </Button>
          <Button variant="outline" size="lg" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      </div>
    );
  }
}

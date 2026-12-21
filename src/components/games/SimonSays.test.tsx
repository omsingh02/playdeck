// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { SimonSays } from "./SimonSays";

const wrap = (node: React.ReactNode) => render(<SettingsProvider>{node}</SettingsProvider>);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("SimonSays", () => {
  it("plays a sequence, accepts the matching pad, advances score, and saves high score", () => {
    vi.spyOn(Math, "random").mockReturnValue(0); // always green (index 0)
    wrap(<SimonSays onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "START" }));
    expect(screen.getByText("Watching…")).toBeTruthy();

    // Initial delay 600 + flash 408 + gap 130.
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.getByText("Your Turn")).toBeTruthy();

    fireEvent.pointerDown(screen.getByLabelText("green"));
    expect(screen.getAllByText("01")).toHaveLength(2);
    expect(localStorage.getItem("simon-highscore")).toBe("1");

    // Next round starts after 700 ms + sequence playback.
    act(() => {
      vi.advanceTimersByTime(750);
    });
    expect(screen.getByText("Watching…")).toBeTruthy();
  });

  it("shows Game Over on a wrong pad and preserves a higher stored score", () => {
    localStorage.setItem("simon-highscore", "5");
    vi.spyOn(Math, "random").mockReturnValue(0); // green
    wrap(<SimonSays onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "START" }));
    act(() => {
      vi.advanceTimersByTime(1200);
    });

    fireEvent.pointerDown(screen.getByLabelText("red"));
    expect(screen.getByText(/Game Over — Score 0/i)).toBeTruthy();
    expect(localStorage.getItem("simon-highscore")).toBe("5");
  });

  it("cancels all pending timers on restart and unmount", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { unmount } = wrap(<SimonSays onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "START" }));
    fireEvent.click(screen.getByRole("button", { name: "RESTART" }));
    // Only the latest sequence's initial timer should remain.
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

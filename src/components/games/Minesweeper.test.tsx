// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { Minesweeper } from "./Minesweeper";

const wrap = (node: React.ReactNode) => render(<SettingsProvider>{node}</SettingsProvider>);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Minesweeper", () => {
  it("C11: revealing a flagged cell on click 1 does nothing and keeps the timer stopped", () => {
    wrap(<Minesweeper onBack={vi.fn()} />);
    const cells = screen.getAllByRole("button", { name: "hidden" });
    expect(cells).toHaveLength(81);

    // Flag the first cell via right-click, then click it to try revealing.
    fireEvent.contextMenu(cells[0]);
    fireEvent.pointerDown(cells[0]);
    fireEvent.pointerUp(cells[0]);

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    // Mines counter dropped to 009; timer is still 000 because game did not start.
    expect(screen.getByText("009")).toBeTruthy();
    expect(screen.getByText("000")).toBeTruthy();

    // Unflag and reveal: now the first click executes safely and the timer starts.
    // Note: use a non-zero Math.random so the first click stays in "playing" or check mine counter reset.
    vi.spyOn(Math, "random").mockReturnValue(0.42);
    fireEvent.contextMenu(cells[0]);
    fireEvent.pointerDown(cells[0]);
    fireEvent.pointerUp(cells[0]);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByText("010")).toBeTruthy();
    expect(screen.queryByText("000")).toBeNull();
  });

  it("supports flag mode toggle and cancels long-press timers on unmount", () => {
    const { unmount } = wrap(<Minesweeper onBack={vi.fn()} />);
    const toggle = screen.getByRole("button", { name: /Tap = Reveal/i });
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: /FLAG MODE/i })).toBeTruthy();

    const cells = screen.getAllByRole("button", { name: "hidden" });
    fireEvent.pointerDown(cells[0]);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

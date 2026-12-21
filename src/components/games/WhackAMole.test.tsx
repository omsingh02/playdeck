// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { WhackAMole } from "./WhackAMole";

const wrap = (node: React.ReactNode) => render(<SettingsProvider>{node}</SettingsProvider>);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("WhackAMole", () => {
  it("spawns moles after START (regression for stale state closure in spawnLoop)", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    wrap(<WhackAMole onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "START" }));
    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(screen.getAllByRole("button", { name: "mole" })).toHaveLength(1);
  });

  it("builds combo on hits and breaks combo when an untouched mole expires", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    wrap(<WhackAMole onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "START" }));
    // Hit 3 moles in a row to display the combo badge.
    for (let i = 0; i < 3; i++) {
      act(() => {
        vi.advanceTimersByTime(i === 0 ? 600 : 1100);
      });
      const mole = screen.getAllByRole("button", { name: "mole" })[0];
      fireEvent.pointerDown(mole);
    }
    expect(screen.getByText(/3× COMBO/)).toBeTruthy();

    // Let the next mole spawn and duck back down untouched -> combo clears.
    act(() => {
      vi.advanceTimersByTime(2200);
    });
    expect(screen.queryByText(/COMBO/)).toBeNull();
  });

  it("ends after 30 s, saves high score without overwriting a better one, and clears timers", () => {
    localStorage.setItem("whackamole-highscore", "10");
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { unmount } = wrap(<WhackAMole onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "START" }));
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.pointerDown(screen.getAllByRole("button", { name: "mole" })[0]);

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByText("FINAL SCORE")).toBeTruthy();
    expect(localStorage.getItem("whackamole-highscore")).toBe("10");
    expect(vi.getTimerCount()).toBe(0);

    // Start a fresh round and unmount mid-game: zero timers left behind.
    fireEvent.click(screen.getByRole("button", { name: "PLAY AGAIN" }));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

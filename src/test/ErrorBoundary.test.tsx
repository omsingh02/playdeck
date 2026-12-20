// @vitest-environment jsdom
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/ErrorBoundary";

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error("boom");
  return <p>safe child</p>;
}

beforeEach(() => {
  // React and the boundary both log the caught error; keep test output clean.
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("ErrorBoundary", () => {
  it("renders children when nothing throws", () => {
    render(
      <ErrorBoundary>
        <Bomb explode={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText("safe child")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a recoverable screen instead of a blank page when a child throws", () => {
    render(
      <ErrorBoundary>
        <Bomb explode />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to hub" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    expect(screen.queryByText("safe child")).toBeNull();
  });

  it("stays on the fallback when the resetKey does not change", () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="a">
        <Bomb explode />
      </ErrorBoundary>,
    );
    rerender(
      <ErrorBoundary resetKey="a">
        <Bomb explode={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("recovers when the resetKey changes", () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="a">
        <Bomb explode />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    rerender(
      <ErrorBoundary resetKey="b">
        <Bomb explode={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText("safe child")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Back to hub calls onBack and clears the error", () => {
    const onBack = vi.fn();
    function Harness() {
      const [explode, setExplode] = useState(true);
      return (
        <ErrorBoundary
          onBack={() => {
            onBack();
            setExplode(false);
          }}
        >
          <Bomb explode={explode} />
        </ErrorBoundary>
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Back to hub" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByText("safe child")).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAY_HERE_LABEL, connectionError } from "@/lib/net/errors";
import { ConnectionNotice, ConnectionOverlay } from "./ConnectionNotice";

afterEach(cleanup);

/** The text an element's aria-describedby points at. */
function description(el: HTMLElement): string {
  const id = el.getAttribute("aria-describedby");
  return (id && document.getElementById(id)?.textContent) || "";
}

describe("ConnectionNotice", () => {
  it("says what went wrong, in the shared wording, as an alert", () => {
    const error = connectionError("room_full");
    render(<ConnectionNotice error={error} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Room is full");
    expect(alert.textContent).toContain(error.message);
  });

  it("offers Pass & Play only when the caller can switch", () => {
    const onPlayHere = vi.fn();
    const { rerender } = render(<ConnectionNotice error={connectionError("link_failed")} />);
    expect(screen.queryByRole("button")).toBeNull();

    rerender(<ConnectionNotice error={connectionError("link_failed")} onPlayHere={onPlayHere} />);
    fireEvent.click(screen.getByRole("button", { name: PLAY_HERE_LABEL }));
    expect(onPlayHere).toHaveBeenCalledTimes(1);
  });

});

describe("ConnectionOverlay", () => {
  const handlers = () => ({ onLeave: vi.fn(), onPlayHere: vi.fn() });

  it("renders nothing while the connection is fine", () => {
    const { container } = render(<ConnectionOverlay reconnecting={false} error={null} {...handlers()} />);
    expect(container.innerHTML).toBe("");
  });

  it("blocks the board with a modal dialog while reconnecting, with a way out", () => {
    const h = handlers();
    render(<ConnectionOverlay reconnecting error={null} {...h} />);
    const dialog = screen.getByRole("alertdialog", { name: "Reconnecting…" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(description(dialog)).toMatch(/get your friend back/i);
    // No Pass & Play while the link might still come back.
    expect(screen.queryByRole("button", { name: PLAY_HERE_LABEL })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Leave game" }));
    expect(h.onLeave).toHaveBeenCalledTimes(1);
    expect(h.onPlayHere).not.toHaveBeenCalled();
  });

  it("explains a broken game and offers both exits", () => {
    const h = handlers();
    render(<ConnectionOverlay reconnecting={false} error={connectionError("peer_left")} {...h} />);
    const dialog = screen.getByRole("alertdialog", { name: "Your friend left" });
    expect(description(dialog)).toBe(connectionError("peer_left").message);

    fireEvent.click(screen.getByRole("button", { name: PLAY_HERE_LABEL }));
    expect(h.onPlayHere).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(h.onLeave).toHaveBeenCalledTimes(1);
  });

  it("puts keyboard focus inside the dialog so the board behind it is not driven", () => {
    render(<ConnectionOverlay reconnecting={false} error={connectionError("connection_lost")} {...handlers()} />);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("prefers reconnecting over a stale error", () => {
    render(<ConnectionOverlay reconnecting error={connectionError("peer_left")} {...handlers()} />);
    expect(screen.getByRole("alertdialog", { name: "Reconnecting…" })).toBeTruthy();
    expect(screen.queryByRole("alertdialog", { name: "Your friend left" })).toBeNull();
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RematchBanner } from "@/components/RematchBanner";
import type { RematchState } from "@/hooks/useDuoSession";

afterEach(cleanup);

function setup(rematch: RematchState) {
  const handlers = { onAccept: vi.fn(), onDecline: vi.fn(), onDismiss: vi.fn() };
  const view = render(<RematchBanner rematch={rematch} {...handlers} />);
  return { ...handlers, view };
}

describe("RematchBanner", () => {
  it("renders nothing while nobody has asked", () => {
    const { view } = setup("none");
    expect(view.container.innerHTML).toBe("");
  });

  it("offers accept and no-thanks when the other player asked", () => {
    const { onAccept, onDecline, onDismiss } = setup("offered");
    expect(screen.getByRole("status").textContent).toContain("Your opponent wants a rematch.");

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onAccept).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("lets a waiting player take the request back, and nothing else", () => {
    const { onAccept, onDecline } = setup("asked");
    expect(screen.getByRole("status").textContent).toContain("Waiting for your opponent");
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(onAccept).not.toHaveBeenCalled();
  });

  it("only lets a declined player close the notice", () => {
    const { onAccept, onDecline, onDismiss } = setup("declined");
    expect(screen.getByRole("status").textContent).toContain("passed on a rematch");
    expect(screen.getAllByRole("button")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onAccept).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { PLAY_HERE_LABEL, connectionError } from "@/lib/net/errors";
import { installFakeAudio, stubVibrate, type FakeAudioHandle } from "@/test/fakeAudio";
import { GameLobby } from "./GameLobby";

type Props = ComponentProps<typeof GameLobby>;

let audio: FakeAudioHandle;
let vib: ReturnType<typeof stubVibrate>;

beforeEach(() => {
  audio = installFakeAudio();
  vib = stubVibrate();
});

afterEach(() => {
  cleanup();
  audio.dispose();
  vib.restore();
  vi.unstubAllGlobals();
});

function setup(overrides: Partial<Props> = {}) {
  const calls: string[] = [];
  const props: Props = {
    gameName: "Tic Tac Toe",
    onGameStart: vi.fn(),
    onBack: vi.fn(),
    onLocalPlay: vi.fn(() => void calls.push("localPlay")),
    peerId: null,
    status: "disconnected",
    lastError: null,
    isHost: false,
    hostGame: vi.fn(),
    joinGame: vi.fn(),
    sendData: vi.fn(),
    disconnect: vi.fn(() => void calls.push("disconnect")),
    ...overrides,
  };
  const ui = (next: Partial<Props> = {}) => (
    <SettingsProvider>
      <GameLobby {...props} {...next} />
    </SettingsProvider>
  );
  const view = render(ui());
  return { props, calls, view, update: (next: Partial<Props>) => view.rerender(ui(next)) };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("choosing how to play", () => {
  it("starts Pass & Play only after dropping any half-open connection", () => {
    const { props, calls } = setup();
    click(/Pass & Play/);
    expect(calls).toEqual(["disconnect", "localPlay"]);
    expect(props.onLocalPlay).toHaveBeenCalledTimes(1);
  });
});

describe("hosting", () => {
  it("shows why a room could not be made, offers a retry and Pass & Play", () => {
    const { props, calls, update } = setup();
    click(/^Host Game/);
    expect(props.hostGame).toHaveBeenCalledTimes(1);

    update({ status: "connecting" });
    update({ status: "disconnected", lastError: connectionError("server_unreachable") });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Can't reach the server");
    expect(alert.textContent).toContain(connectionError("server_unreachable").message);

    click("Try again");
    expect(props.hostGame).toHaveBeenCalledTimes(2);

    click(PLAY_HERE_LABEL);
    expect(calls).toEqual(["disconnect", "localPlay"]);
  });

  it("goes back to the choices from a failed host without leaving a stale error behind", () => {
    const { props, update } = setup();
    click(/^Host Game/);
    update({ status: "disconnected", lastError: connectionError("no_room_code") });
    click("Back");
    expect(props.disconnect).toHaveBeenCalledTimes(1);
    update({ lastError: null });
    expect(screen.getByRole("button", { name: /^Host Game/ })).toBeTruthy();
  });

  it("shows the code while waiting, and says so when the friend leaves", () => {
    const { update } = setup();
    click(/^Host Game/);
    update({ status: "hosting", isHost: true, peerId: "K7QD" });
    expect(screen.getByRole("button", { name: "Share game code K7QD" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    update({ status: "hosting", isHost: true, peerId: "K7QD", lastError: connectionError("peer_left") });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Your friend left");
    // The room is still open, so no Pass & Play prompt inside this notice.
    expect(within(alert).queryByRole("button")).toBeNull();
    expect(screen.getByText("Waiting for player…")).toBeTruthy();
  });
});

describe("joining", () => {
  const openJoin = () => click(/^Join Game/);
  const codeBox = () => screen.getByLabelText("Game code") as HTMLInputElement;

  it("cleans what is typed or pasted down to a valid code", () => {
    setup();
    openJoin();
    fireEvent.change(codeBox(), { target: { value: "o0i1 ab-c" } });
    // O, 0, I and 1 are not in the alphabet, so they are dropped, not guessed at.
    expect(codeBox().value).toBe("ABC");
    fireEvent.change(codeBox(), { target: { value: "k7qd9z" } });
    expect(codeBox().value).toBe("K7QD");
  });

  it("only lets a full code be sent", () => {
    const { props } = setup();
    openJoin();
    fireEvent.change(codeBox(), { target: { value: "K7Q" } });
    const join = screen.getByRole("button", { name: "Join Game" }) as HTMLButtonElement;
    expect(join.disabled).toBe(true);
    fireEvent.change(codeBox(), { target: { value: "K7QD" } });
    expect(join.disabled).toBe(false);
    fireEvent.click(join);
    expect(props.joinGame).toHaveBeenCalledWith("K7QD");
  });

  it("keeps the typed code and explains a wrong one in place", () => {
    const { update } = setup();
    openJoin();
    fireEvent.change(codeBox(), { target: { value: "ZZZZ" } });
    click("Join Game");

    update({ status: "connecting" });
    update({ status: "disconnected", lastError: connectionError("room_not_found") });

    expect(codeBox().value).toBe("ZZZZ");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("No room with that code");
  });

  it("gives each refusal its own reason", () => {
    const reasons = ["room_full", "other_game", "version_mismatch", "timeout", "link_failed"] as const;
    for (const reason of reasons) {
      const { update } = setup();
      openJoin();
      update({ status: "disconnected", lastError: connectionError(reason) });
      expect(screen.getByRole("alert").textContent, reason).toContain(connectionError(reason).message);
      cleanup();
    }
  });

  it("offers Pass & Play from a failed join, and drops the connection first", () => {
    const { props, calls, update } = setup();
    openJoin();
    update({ status: "disconnected", lastError: connectionError("link_failed") });
    click(PLAY_HERE_LABEL);
    expect(calls).toEqual(["disconnect", "localPlay"]);
    expect(props.onLocalPlay).toHaveBeenCalledTimes(1);
  });

  it("tells a waiting guest when the host leaves", () => {
    const { update } = setup();
    openJoin();
    update({ status: "connected", peerId: "K7QD" });
    expect(screen.getByText("Waiting for host to start…")).toBeTruthy();
    update({ status: "disconnected", peerId: null, lastError: connectionError("peer_left") });
    expect(screen.getByRole("alert").textContent).toContain("Your friend left");
  });
});

describe("a live link", () => {
  it("lets only the host start, and says when the link is being restored", () => {
    const { props, update } = setup();
    update({ status: "connected", isHost: true, peerId: "K7QD" });
    click("Start Game");
    expect(props.sendData).toHaveBeenCalledWith({ type: "start" });
    expect(props.onGameStart).toHaveBeenCalledTimes(1);

    update({ status: "reconnecting", isHost: true, peerId: "K7QD" });
    expect((screen.getByRole("button", { name: "Start Game" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Reconnecting…")).toBeTruthy();
  });
});

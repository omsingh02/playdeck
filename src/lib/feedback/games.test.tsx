// @vitest-environment jsdom
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { ConnectFour } from "@/components/games/ConnectFour";
import { DotsAndBoxes } from "@/components/games/DotsAndBoxes";
import { installFakeAudio, stubVibrate, type FakeAudioHandle } from "@/test/fakeAudio";

/**
 * Real games, real settings. Before the shared feedback layer, Connect Four and
 * Dots & Boxes (and Simon and Whack-a-Mole) ignored the Sound setting entirely.
 */

const KEY = "party-games-settings";

function stubSettings(sound: boolean, haptic: boolean) {
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (k === KEY ? JSON.stringify({ soundEnabled: sound, hapticEnabled: haptic, musicEnabled: false }) : null),
    setItem: vi.fn(),
  });
}

const wrap = (node: ReactNode) => render(<SettingsProvider>{node}</SettingsProvider>);

/** An undrawn Dots & Boxes edge: a transparent SVG stroke with a pointer handler. */
const firstEdge = (container: HTMLElement) => {
  const edge = container.querySelector('line[stroke="transparent"]');
  if (!edge) throw new Error("no undrawn edge found");
  return edge;
};

let audio: FakeAudioHandle;
let vib: ReturnType<typeof stubVibrate>;

beforeEach(() => {
  audio = installFakeAudio();
  vib = stubVibrate();
});

afterEach(() => {
  audio.dispose();
  vib.restore();
  vi.unstubAllGlobals();
});

describe("Connect Four", () => {
  it("is silent when Sound is off", () => {
    stubSettings(false, true);
    wrap(<ConnectFour onBack={() => {}} />);
    fireEvent.pointerDown(screen.getByLabelText("Drop in column 1"));
    expect(audio.oscillators()).toBe(0);
    expect(audio.instances).toHaveLength(0);
  });

  it("clacks when Sound is on", () => {
    stubSettings(true, true);
    wrap(<ConnectFour onBack={() => {}} />);
    fireEvent.pointerDown(screen.getByLabelText("Drop in column 1"));
    expect(audio.oscillators()).toBeGreaterThan(0);
  });
});

describe("Dots and Boxes", () => {
  it("is silent and still when Sound and Haptics are off", () => {
    stubSettings(false, false);
    const { container } = wrap(<DotsAndBoxes onBack={() => {}} />);
    fireEvent.pointerDown(firstEdge(container));
    expect(audio.oscillators()).toBe(0);
    expect(vib.spy).not.toHaveBeenCalled();
  });

  it("vibrates but stays silent when only Haptics is on", () => {
    stubSettings(false, true);
    const { container } = wrap(<DotsAndBoxes onBack={() => {}} />);
    fireEvent.pointerDown(firstEdge(container));
    expect(audio.oscillators()).toBe(0);
    expect(vib.spy).toHaveBeenCalledTimes(1);
  });

  it("plays a tone but does not vibrate when only Sound is on", () => {
    stubSettings(true, false);
    const { container } = wrap(<DotsAndBoxes onBack={() => {}} />);
    fireEvent.pointerDown(firstEdge(container));
    expect(audio.oscillators()).toBe(1);
    expect(vib.spy).not.toHaveBeenCalled();
  });

  it("does not vibrate for an opponent's move that arrives over the network", () => {
    stubSettings(true, true);
    const move = { type: "move", line: { type: "h", row: 0, col: 0 } };
    const { rerender } = wrap(<DotsAndBoxes onBack={() => {}} isOnline isHost={false} sendData={() => {}} lastMessage={null} />);
    rerender(
      <SettingsProvider>
        <DotsAndBoxes onBack={() => {}} isOnline isHost={false} sendData={() => {}} lastMessage={move} />
      </SettingsProvider>,
    );
    // The tone proves the opponent's move was applied; the guard under test is that it does not buzz.
    expect(audio.oscillators()).toBe(1);
    expect(vib.spy).not.toHaveBeenCalled();
  });
});

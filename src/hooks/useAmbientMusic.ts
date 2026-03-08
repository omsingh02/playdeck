import { useCallback, useEffect, useRef } from "react";
import { useSettings } from "@/contexts/SettingsContext";

/**
 * Synthesized ambient music using Web Audio API.
 * Generates a slow, evolving pad with layered oscillators and filters.
 */
export function useAmbientMusic(active: boolean) {
  const { musicEnabled } = useSettings();
  const ctxRef = useRef<AudioContext | null>(null);
  const nodesRef = useRef<{
    oscillators: OscillatorNode[];
    gains: GainNode[];
    masterGain: GainNode;
    lfo: OscillatorNode;
    filter: BiquadFilterNode;
  } | null>(null);
  const isPlayingRef = useRef(false);

  const start = useCallback(() => {
    if (isPlayingRef.current) return;

    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    ctxRef.current = ctx;

    // Master gain
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 2);

    // Low-pass filter for warmth
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(800, ctx.currentTime);
    filter.Q.setValueAtTime(1, ctx.currentTime);

    // LFO for slow filter sweep
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(0.08, ctx.currentTime);
    lfoGain.gain.setValueAtTime(300, ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Pad notes — ambient chord (Cmaj7 voicing spread across octaves)
    const frequencies = [130.81, 164.81, 196.0, 246.94, 329.63];
    const oscillators: OscillatorNode[] = [];
    const gains: GainNode[] = [];

    frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      // Mix of sine and triangle for texture
      osc.type = i % 2 === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, ctx.currentTime);

      // Slight detune for richness
      osc.detune.setValueAtTime((i - 2) * 4, ctx.currentTime);

      // Individual voice levels
      gain.gain.setValueAtTime(0.06 - i * 0.008, ctx.currentTime);

      osc.connect(gain);
      gain.connect(filter);
      osc.start();

      oscillators.push(osc);
      gains.push(gain);
    });

    // Slow chord evolution — modulate detune over time
    const evolve = () => {
      if (!isPlayingRef.current || !ctxRef.current) return;
      const t = ctxRef.current.currentTime;
      oscillators.forEach((osc, i) => {
        const drift = Math.sin(t * 0.1 + i * 1.5) * 8;
        osc.detune.setTargetAtTime((i - 2) * 4 + drift, t, 0.5);
      });
      setTimeout(evolve, 2000);
    };
    evolve();

    nodesRef.current = { oscillators, gains, masterGain, lfo, filter };
    isPlayingRef.current = true;
  }, []);

  const stop = useCallback(() => {
    if (!isPlayingRef.current || !ctxRef.current || !nodesRef.current) return;

    const ctx = ctxRef.current;
    const { masterGain, oscillators, lfo } = nodesRef.current;

    // Fade out over 1.5s
    masterGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.5);

    setTimeout(() => {
      oscillators.forEach((osc) => {
        try { osc.stop(); } catch {}
      });
      try { lfo.stop(); } catch {}
      try { ctx.close(); } catch {}
      nodesRef.current = null;
      ctxRef.current = null;
      isPlayingRef.current = false;
    }, 1600);
  }, []);

  // Auto-start/stop based on active prop and musicEnabled setting
  useEffect(() => {
    if (active && musicEnabled) {
      start();
    } else {
      stop();
    }
    return () => {
      stop();
    };
  }, [active, musicEnabled, start, stop]);

  return { isPlaying: isPlayingRef.current };
}

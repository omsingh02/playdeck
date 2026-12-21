import { useCallback, useEffect, useRef } from "react";
import { useSettings } from "@/hooks/useSettings";
import { getAudioContext } from "@/lib/feedback/audioContext";

export type MusicMood = "chill" | "tense" | "strategic" | "upbeat";

interface MoodConfig {
  frequencies: number[];
  oscTypes: OscillatorType[];
  filterFreq: number;
  filterQ: number;
  lfoRate: number;
  lfoDepth: number;
  masterVol: number;
  detuneSpread: number;
  driftAmount: number;
  driftSpeed: number;
  evolveInterval: number;
}

const MOOD_CONFIGS: Record<MusicMood, MoodConfig> = {
  // Tic Tac Toe — warm, relaxed Cmaj7
  chill: {
    frequencies: [130.81, 164.81, 196.0, 246.94, 329.63],
    oscTypes: ["sine", "triangle", "sine", "triangle", "sine"],
    filterFreq: 800,
    filterQ: 0.8,
    lfoRate: 0.06,
    lfoDepth: 250,
    masterVol: 0.11,
    detuneSpread: 4,
    driftAmount: 8,
    driftSpeed: 0.08,
    evolveInterval: 2500,
  },
  // Battleship — dark, suspenseful Dm cluster
  tense: {
    frequencies: [73.42, 110.0, 146.83, 174.61, 220.0, 293.66],
    oscTypes: ["sawtooth", "sine", "triangle", "sine", "sawtooth", "sine"],
    filterFreq: 500,
    filterQ: 2.5,
    lfoRate: 0.15,
    lfoDepth: 200,
    masterVol: 0.09,
    detuneSpread: 6,
    driftAmount: 15,
    driftSpeed: 0.18,
    evolveInterval: 1500,
  },
  // Reversi — thoughtful, contemplative Am9
  strategic: {
    frequencies: [110.0, 164.81, 196.0, 246.94, 329.63, 369.99],
    oscTypes: ["triangle", "sine", "triangle", "sine", "triangle", "sine"],
    filterFreq: 650,
    filterQ: 1.2,
    lfoRate: 0.04,
    lfoDepth: 180,
    masterVol: 0.10,
    detuneSpread: 3,
    driftAmount: 6,
    driftSpeed: 0.06,
    evolveInterval: 3000,
  },
  // Connect Four — bright, playful Fmaj7
  upbeat: {
    frequencies: [174.61, 220.0, 261.63, 329.63, 415.30],
    oscTypes: ["triangle", "sine", "triangle", "sine", "triangle"],
    filterFreq: 1000,
    filterQ: 0.6,
    lfoRate: 0.12,
    lfoDepth: 350,
    masterVol: 0.10,
    detuneSpread: 5,
    driftAmount: 10,
    driftSpeed: 0.12,
    evolveInterval: 2000,
  },
};

/**
 * Synthesized ambient music using Web Audio API.
 * Each mood produces a distinct sonic character.
 */
export function useAmbientMusic(active: boolean, mood: MusicMood = "chill") {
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
  const moodRef = useRef(mood);
  moodRef.current = mood;

  const start = useCallback(() => {
    if (isPlayingRef.current) return;
    const config = MOOD_CONFIGS[moodRef.current];

    const ctx = getAudioContext();
    if (!ctx) return;
    ctxRef.current = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(config.masterVol, ctx.currentTime + 2);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(config.filterFreq, ctx.currentTime);
    filter.Q.setValueAtTime(config.filterQ, ctx.currentTime);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(config.lfoRate, ctx.currentTime);
    lfoGain.gain.setValueAtTime(config.lfoDepth, ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    const oscillators: OscillatorNode[] = [];
    const gains: GainNode[] = [];
    const mid = Math.floor(config.frequencies.length / 2);

    config.frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = config.oscTypes[i] || "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.detune.setValueAtTime((i - mid) * config.detuneSpread, ctx.currentTime);

      // Taper volume for outer voices
      const voiceVol = Math.max(0.015, 0.055 - Math.abs(i - mid) * 0.008);
      gain.gain.setValueAtTime(voiceVol, ctx.currentTime);

      osc.connect(gain);
      gain.connect(filter);
      osc.start();

      oscillators.push(osc);
      gains.push(gain);
    });

    const evolve = () => {
      if (!isPlayingRef.current || !ctxRef.current) return;
      const c = MOOD_CONFIGS[moodRef.current];
      const t = ctxRef.current.currentTime;
      oscillators.forEach((osc, i) => {
        const drift = Math.sin(t * c.driftSpeed + i * 1.5) * c.driftAmount;
        osc.detune.setTargetAtTime((i - mid) * c.detuneSpread + drift, t, 0.5);
      });
      setTimeout(evolve, c.evolveInterval);
    };
    evolve();

    nodesRef.current = { oscillators, gains, masterGain, lfo, filter };
    isPlayingRef.current = true;
  }, []);

  const stop = useCallback(() => {
    if (!isPlayingRef.current || !ctxRef.current || !nodesRef.current) return;

    const ctx = ctxRef.current;
    const { masterGain, oscillators, lfo } = nodesRef.current;

    masterGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.5);

    setTimeout(() => {
      oscillators.forEach((osc) => { try { osc.stop(); } catch { /* already stopped */ } });
      try { lfo.stop(); } catch { /* already stopped */ }
      // Disconnect instead of closing: the AudioContext is shared across games.
      try { masterGain.disconnect(); } catch { /* already disconnected */ }
      nodesRef.current = null;
      ctxRef.current = null;
      isPlayingRef.current = false;
    }, 1600);
  }, []);

  useEffect(() => {
    if (active && musicEnabled) {
      start();
    } else {
      stop();
    }
    return () => { stop(); };
  }, [active, musicEnabled, start, stop]);

  return { isPlaying: isPlayingRef.current };
}

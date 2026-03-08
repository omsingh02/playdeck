import { useCallback, useRef } from "react";
import { useSettings } from "@/contexts/SettingsContext";

type SoundType = "move" | "win" | "lose" | "draw" | "click" | "error" | "connect";

interface UseGameEffectsReturn {
  playSound: (type: SoundType) => void;
  vibrate: (pattern: number | number[]) => void;
  playMove: () => void;
  playWin: () => void;
  playLose: () => void;
  playDraw: () => void;
  playClick: () => void;
  playError: () => void;
  playConnect: () => void;
}

// Sound configurations using Web Audio API synthesis
const SOUND_CONFIGS: Record<SoundType, { frequencies: number[]; durations: number[]; type: OscillatorType; gain: number }> = {
  move: {
    frequencies: [440, 520],
    durations: [50, 50],
    type: "sine",
    gain: 0.15,
  },
  win: {
    frequencies: [523, 659, 784, 1047],
    durations: [100, 100, 100, 200],
    type: "sine",
    gain: 0.2,
  },
  lose: {
    frequencies: [392, 349, 330, 262],
    durations: [150, 150, 150, 300],
    type: "sine",
    gain: 0.15,
  },
  draw: {
    frequencies: [440, 440],
    durations: [150, 150],
    type: "triangle",
    gain: 0.12,
  },
  click: {
    frequencies: [800],
    durations: [30],
    type: "square",
    gain: 0.08,
  },
  error: {
    frequencies: [200, 150],
    durations: [100, 150],
    type: "sawtooth",
    gain: 0.1,
  },
  connect: {
    frequencies: [440, 554, 659],
    durations: [80, 80, 120],
    type: "sine",
    gain: 0.15,
  },
};

// Haptic patterns (in milliseconds)
const HAPTIC_PATTERNS: Record<SoundType, number | number[]> = {
  move: 10,
  win: [50, 30, 50, 30, 100],
  lose: [100, 50, 100],
  draw: [50, 50, 50],
  click: 5,
  error: [30, 20, 30],
  connect: [20, 20, 50],
};

export function useGameEffects(): UseGameEffectsReturn {
  const { soundEnabled, hapticEnabled } = useSettings();
  const audioContextRef = useRef<AudioContext | null>(null);

  // Get or create AudioContext (lazy initialization)
  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    }
    
    // Resume if suspended (required for autoplay policies)
    if (audioContextRef.current.state === "suspended") {
      audioContextRef.current.resume();
    }
    
    return audioContextRef.current;
  }, []);

  // Play synthesized sound
  const playSound = useCallback((type: SoundType) => {
    if (!soundEnabled) return;
    try {
      const ctx = getAudioContext();
      const config = SOUND_CONFIGS[type];
      
      let startTime = ctx.currentTime;
      
      config.frequencies.forEach((freq, i) => {
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();
        
        oscillator.type = config.type;
        oscillator.frequency.setValueAtTime(freq, startTime);
        
        // Envelope for smooth sound
        const duration = config.durations[i] / 1000;
        gainNode.gain.setValueAtTime(0, startTime);
        gainNode.gain.linearRampToValueAtTime(config.gain, startTime + 0.01);
        gainNode.gain.linearRampToValueAtTime(config.gain * 0.7, startTime + duration * 0.7);
        gainNode.gain.linearRampToValueAtTime(0, startTime + duration);
        
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        oscillator.start(startTime);
        oscillator.stop(startTime + duration);
        
        startTime += duration;
      });
    } catch (e) {
      // Silently fail if audio isn't available
      console.warn("Audio playback failed:", e);
    }
  }, [getAudioContext, soundEnabled]);

  // Trigger haptic feedback
  const vibrate = useCallback((pattern: number | number[]) => {
    if (!hapticEnabled) return;
    try {
      if ("vibrate" in navigator) {
        navigator.vibrate(pattern);
      }
    } catch (e) {
      // Silently fail if vibration isn't available
    }
  }, [hapticEnabled]);

  // Combined sound + haptic helpers
  const playMove = useCallback(() => {
    playSound("move");
    vibrate(HAPTIC_PATTERNS.move);
  }, [playSound, vibrate]);

  const playWin = useCallback(() => {
    playSound("win");
    vibrate(HAPTIC_PATTERNS.win);
  }, [playSound, vibrate]);

  const playLose = useCallback(() => {
    playSound("lose");
    vibrate(HAPTIC_PATTERNS.lose);
  }, [playSound, vibrate]);

  const playDraw = useCallback(() => {
    playSound("draw");
    vibrate(HAPTIC_PATTERNS.draw);
  }, [playSound, vibrate]);

  const playClick = useCallback(() => {
    playSound("click");
    vibrate(HAPTIC_PATTERNS.click);
  }, [playSound, vibrate]);

  const playError = useCallback(() => {
    playSound("error");
    vibrate(HAPTIC_PATTERNS.error);
  }, [playSound, vibrate]);

  const playConnect = useCallback(() => {
    playSound("connect");
    vibrate(HAPTIC_PATTERNS.connect);
  }, [playSound, vibrate]);

  return {
    playSound,
    vibrate,
    playMove,
    playWin,
    playLose,
    playDraw,
    playClick,
    playError,
    playConnect,
  };
}

import { useState, useCallback, type ReactNode } from "react";
import { safeGet, safeSet } from "@/lib/storage";
import { SettingsContext, type Settings } from "@/hooks/useSettings";

// Legacy key from the project's first name. Renaming it would reset every
// existing player's settings, so it stays.
const STORAGE_KEY = "party-games-settings";
const DEFAULTS: Settings = { soundEnabled: true, hapticEnabled: true, musicEnabled: false };

function pick(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function loadSettings(): Settings {
  const raw = safeGet(STORAGE_KEY);
  if (!raw) return DEFAULTS;
  try {
    const saved = JSON.parse(raw) as Partial<Record<keyof Settings, unknown>> | null;
    return {
      soundEnabled: pick(saved?.soundEnabled, DEFAULTS.soundEnabled),
      hapticEnabled: pick(saved?.hapticEnabled, DEFAULTS.hapticEnabled),
      musicEnabled: pick(saved?.musicEnabled, DEFAULTS.musicEnabled),
    };
  } catch {
    // Corrupt JSON: fall back to defaults; the next toggle overwrites it.
    return DEFAULTS;
  }
}

// Runs inside a state updater, so it must never throw (see safeSet).
function saveSettings(s: Settings) {
  safeSet(STORAGE_KEY, JSON.stringify(s));
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);

  const toggle = useCallback((key: keyof Settings) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveSettings(next);
      return next;
    });
  }, []);

  const toggleSound = useCallback(() => toggle("soundEnabled"), [toggle]);
  const toggleHaptic = useCallback(() => toggle("hapticEnabled"), [toggle]);
  const toggleMusic = useCallback(() => toggle("musicEnabled"), [toggle]);

  return (
    <SettingsContext.Provider value={{ ...settings, toggleSound, toggleHaptic, toggleMusic }}>
      {children}
    </SettingsContext.Provider>
  );
}

import { createContext, useContext, useState, useCallback, type ReactNode } from "react";

interface Settings {
  soundEnabled: boolean;
  hapticEnabled: boolean;
}

interface SettingsContextType extends Settings {
  toggleSound: () => void;
  toggleHaptic: () => void;
}

const STORAGE_KEY = "party-games-settings";

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { soundEnabled: true, hapticEnabled: true };
}

function saveSettings(s: Settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

const SettingsContext = createContext<SettingsContextType | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);

  const toggleSound = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, soundEnabled: !prev.soundEnabled };
      saveSettings(next);
      return next;
    });
  }, []);

  const toggleHaptic = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, hapticEnabled: !prev.hapticEnabled };
      saveSettings(next);
      return next;
    });
  }, []);

  return (
    <SettingsContext.Provider value={{ ...settings, toggleSound, toggleHaptic }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}

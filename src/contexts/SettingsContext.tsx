import { createContext, useContext, useState, useCallback, type ReactNode } from "react";

interface Settings {
  soundEnabled: boolean;
  hapticEnabled: boolean;
  musicEnabled: boolean;
}

interface SettingsContextType extends Settings {
  toggleSound: () => void;
  toggleHaptic: () => void;
  toggleMusic: () => void;
}

const STORAGE_KEY = "party-games-settings";
const DEFAULTS: Settings = { soundEnabled: true, hapticEnabled: true, musicEnabled: false };

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const { soundEnabled, hapticEnabled, musicEnabled } = JSON.parse(raw);
      return {
        soundEnabled: soundEnabled ?? DEFAULTS.soundEnabled,
        hapticEnabled: hapticEnabled ?? DEFAULTS.hapticEnabled,
        musicEnabled: musicEnabled ?? DEFAULTS.musicEnabled,
      };
    }
  } catch {}
  return DEFAULTS;
}

// setItem throws when storage is blocked or full; it runs inside a state
// updater, so an uncaught throw would unmount the whole app.
function saveSettings(s: Settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch { /* settings last for this tab only */ }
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

  const toggleMusic = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, musicEnabled: !prev.musicEnabled };
      saveSettings(next);
      return next;
    });
  }, []);

  return (
    <SettingsContext.Provider value={{ ...settings, toggleSound, toggleHaptic, toggleMusic }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}

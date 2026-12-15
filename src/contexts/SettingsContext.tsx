import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from "react";

interface Settings {
  soundEnabled: boolean;
  hapticEnabled: boolean;
  musicEnabled: boolean;
  themeColor: string;
}

interface SettingsContextType extends Settings {
  toggleSound: () => void;
  toggleHaptic: () => void;
  toggleMusic: () => void;
  setThemeColor: (color: string) => void;
}

const STORAGE_KEY = "party-games-settings";
const DEFAULT_THEME = "180 100% 50%";

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { soundEnabled: true, hapticEnabled: true, musicEnabled: false, themeColor: DEFAULT_THEME, ...parsed };
    }
  } catch {}
  return { soundEnabled: true, hapticEnabled: true, musicEnabled: false, themeColor: DEFAULT_THEME };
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

  // Apply theme color to CSS variables
  useEffect(() => {
    document.documentElement.style.setProperty("--primary", settings.themeColor);
    document.documentElement.style.setProperty("--ring", settings.themeColor);
    const glowValue = `0 0 20px hsl(${settings.themeColor} / 0.4)`;
    document.documentElement.style.setProperty("--glow-primary", glowValue);
  }, [settings.themeColor]);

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

  const setThemeColor = useCallback((color: string) => {
    setSettings((prev) => {
      const next = { ...prev, themeColor: color };
      saveSettings(next);
      return next;
    });
  }, []);

  return (
    <SettingsContext.Provider value={{ ...settings, toggleSound, toggleHaptic, toggleMusic, setThemeColor }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}

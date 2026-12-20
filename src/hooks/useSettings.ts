import { createContext, useContext } from "react";

export interface Settings {
  soundEnabled: boolean;
  hapticEnabled: boolean;
  musicEnabled: boolean;
}

export interface SettingsContextType extends Settings {
  toggleSound: () => void;
  toggleHaptic: () => void;
  toggleMusic: () => void;
}

export const SettingsContext = createContext<SettingsContextType | null>(null);

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}

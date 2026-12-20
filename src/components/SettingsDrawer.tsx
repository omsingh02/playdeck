import type { CSSProperties } from "react";
import { Settings, Volume2, VolumeX, Smartphone, Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { useSettings } from "@/hooks/useSettings";
import { getTheme } from "@/lib/gameThemes";
import { cn } from "@/lib/utils";

// The drawer renders in a portal, outside the themed page wrapper, so it
// carries the lobby palette itself.
const LOBBY_VARS = getTheme("lobby").vars as CSSProperties;

export function SettingsDrawer() {
  const { soundEnabled, hapticEnabled, musicEnabled, toggleSound, toggleHaptic, toggleMusic } = useSettings();

  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open settings" className="min-h-11 min-w-11 text-muted-foreground hover:text-foreground">
          <Settings className="w-5 h-5" />
        </Button>
      </DrawerTrigger>
      <DrawerContent style={LOBBY_VARS} className="border-t-[3px] border-foreground text-foreground">
        <DrawerHeader>
          <DrawerTitle className="font-brand text-2xl font-bold text-foreground">Settings</DrawerTitle>
          <DrawerDescription className="sr-only">
            Choose whether games play sounds, vibrate, and play background music.
          </DrawerDescription>
        </DrawerHeader>
        <div className="px-4 pb-6 space-y-5">
          {/* Sound */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {soundEnabled ? (
                <Volume2 className="w-5 h-5 text-primary" />
              ) : (
                <VolumeX className="w-5 h-5 text-muted-foreground" />
              )}
              <Label htmlFor="sound-toggle" className="text-foreground cursor-pointer">
                Sound Effects
              </Label>
            </div>
            <Switch id="sound-toggle" checked={soundEnabled} onCheckedChange={toggleSound} />
          </div>

          {/* Music */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Music className={cn("w-5 h-5", musicEnabled ? "text-primary" : "text-muted-foreground")} />
              <div>
                <Label htmlFor="music-toggle" className="text-foreground cursor-pointer">
                  Ambient Music
                </Label>
                <p className="text-xs text-muted-foreground">Plays during gameplay</p>
              </div>
            </div>
            <Switch id="music-toggle" checked={musicEnabled} onCheckedChange={toggleMusic} />
          </div>

          {/* Haptic */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Smartphone className={cn("w-5 h-5", hapticEnabled ? "text-primary" : "text-muted-foreground")} />
              <Label htmlFor="haptic-toggle" className="text-foreground cursor-pointer">
                Haptic Feedback
              </Label>
            </div>
            <Switch id="haptic-toggle" checked={hapticEnabled} onCheckedChange={toggleHaptic} />
          </div>
        </div>
        <div className="px-4 pb-4">
          <DrawerClose asChild>
            <Button variant="sticker" className="w-full">Done</Button>
          </DrawerClose>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

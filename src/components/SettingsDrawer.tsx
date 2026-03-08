import { Settings, Volume2, VolumeX, Smartphone, Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { useSettings } from "@/contexts/SettingsContext";
import { cn } from "@/lib/utils";

const THEME_COLORS = [
  { name: "Cyan", value: "180 100% 50%" },
  { name: "Purple", value: "270 100% 65%" },
  { name: "Green", value: "142 72% 45%" },
  { name: "Pink", value: "330 100% 60%" },
  { name: "Blue", value: "217 100% 60%" },
] as const;

export function SettingsDrawer() {
  const { soundEnabled, hapticEnabled, musicEnabled, toggleSound, toggleHaptic, toggleMusic, themeColor, setThemeColor } = useSettings();

  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
          <Settings className="w-5 h-5" />
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle className="text-foreground">Settings</DrawerTitle>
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
                <p className="text-[10px] text-muted-foreground">Plays during gameplay</p>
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

          <Separator className="bg-border" />

          {/* Theme Color */}
          <div>
            <Label className="text-foreground text-sm mb-3 block">Accent Color</Label>
            <div className="flex gap-3">
              {THEME_COLORS.map((color) => (
                <button
                  key={color.name}
                  onClick={() => setThemeColor(color.value)}
                  className={cn(
                    "w-9 h-9 rounded-full border-2 transition-all duration-200",
                    "hover:scale-110 active:scale-95",
                    themeColor === color.value
                      ? "border-foreground scale-110 shadow-[0_0_12px_hsl(" + color.value + "/0.5)]"
                      : "border-transparent"
                  )}
                  style={{ backgroundColor: `hsl(${color.value})` }}
                  title={color.name}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="px-4 pb-4">
          <DrawerClose asChild>
            <Button variant="secondary" className="w-full">Done</Button>
          </DrawerClose>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

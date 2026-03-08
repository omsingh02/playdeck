import { Settings, Volume2, VolumeX, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { useSettings } from "@/contexts/SettingsContext";

export function SettingsDrawer() {
  const { soundEnabled, hapticEnabled, toggleSound, toggleHaptic } = useSettings();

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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Smartphone className={`w-5 h-5 ${hapticEnabled ? "text-primary" : "text-muted-foreground"}`} />
              <Label htmlFor="haptic-toggle" className="text-foreground cursor-pointer">
                Haptic Feedback
              </Label>
            </div>
            <Switch id="haptic-toggle" checked={hapticEnabled} onCheckedChange={toggleHaptic} />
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

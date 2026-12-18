import type { CSSProperties } from "react";
import { useToast } from "@/hooks/use-toast";
import { getTheme } from "@/lib/gameThemes";
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "@/components/ui/toast";

// Toasts render at the app root, outside any themed wrapper.
const LOBBY_VARS = getTheme("lobby").vars as CSSProperties;

export function Toaster() {
  const { toasts } = useToast();

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && <ToastDescription>{description}</ToastDescription>}
            </div>
            {action}
            <ToastClose />
          </Toast>
        );
      })}
      <ToastViewport style={LOBBY_VARS} />
    </ToastProvider>
  );
}

import { getCurrentWindow } from "@tauri-apps/api/window";

function detectOverlayWindow() {
  try {
    return getCurrentWindow().label === "overlay";
  } catch {
    return false;
  }
}

export const isOverlayWindow = detectOverlayWindow();

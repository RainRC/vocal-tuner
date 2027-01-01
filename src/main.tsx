import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { isOverlayWindow } from "./window";

if (isOverlayWindow) {
  document.documentElement.classList.add("overlay-window");
  document.body.classList.add("overlay-window");
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

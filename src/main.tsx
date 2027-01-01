import { StrictMode, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import "./main.css";
import { Lobby } from "./ui/Lobby";
import { Room } from "./ui/Room";

// Old invite links looked like /app/dice/abc12. Those rooms are gone; the lobby is not.
if (window.location.pathname.startsWith("/app")) history.replaceState(null, "", "/rooms");

const onHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

// eslint-disable-next-line react-refresh/only-export-components
function App() {
  const code = useSyncExternalStore(onHash, () => window.location.hash.slice(1).toUpperCase());
  return /^[A-Z]{4}$/.test(code) ? <Room key={code} code={code} /> : <Lobby />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

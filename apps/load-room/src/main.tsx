import { createRoot } from "react-dom/client";
import "@fontsource-variable/ibm-plex-sans";
import { App } from "./App";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing load room root");
createRoot(root).render(<App />);

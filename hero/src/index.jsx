import { createRoot } from "react-dom/client";
import Scene from "./Scene.jsx";
import "./hero.css";

const roots = new Map();
window.PQHero = {
  mount(el) { if (roots.has(el)) return; const r = createRoot(el); roots.set(el, r); r.render(<Scene />); },
  unmountAll() { roots.forEach((r) => r.unmount()); roots.clear(); },
};
window.dispatchEvent(new Event("pqhero"));

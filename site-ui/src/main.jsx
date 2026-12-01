import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { AssetPage, ChainPage, ProtocolPage, VaultPage } from "./pages.jsx";

let root = null;
const Page = ({ kind, id, D }) => {
  useEffect(() => { window.scrollTo(0, 0); }, [kind, id]);
  const P = { protocol: ProtocolPage, chain: ChainPage, asset: AssetPage, vault: VaultPage }[kind];
  return <div className="u-page" key={`${kind}:${id}`}><P id={id} D={D} /></div>;
};

window.UI = {
  render(el, kind, id, D) {
    if (root) { try { root.unmount(); } catch { /* container was replaced */ } root = null; }
    el.innerHTML = '<div id="ui-root"></div>';
    root = createRoot(el.firstChild);
    root.render(<Page kind={kind} id={id} D={D} />);
  },
  unmount() { if (root) { try { root.unmount(); } catch { /* ignore */ } root = null; } },
};

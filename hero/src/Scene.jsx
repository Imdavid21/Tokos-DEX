import { useMemo, useRef } from "react";
import { Atom01, Cube01, CpuChip01, Key01, Server01, ShieldTick, Zap } from "@untitledui/icons"; // Untitled UI icons
import { AnimatedBeam } from "@/components/magicui/animated-beam"; // Magic UI
import { BorderBeam } from "@/components/magicui/border-beam"; // Magic UI
import LetterGlitch from "@/components/reactbits/LetterGlitch"; // React Bits

const AGENTS = [Zap, CpuChip01, Atom01, Cube01, Key01, Server01];
const reduce = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// The poster: AI agents (chips) fire dotted laser beams at the firewall shield, in front of a glitching red wall.
export default function Scene() {
  const calm = useMemo(reduce, []);
  const container = useRef(null), shield = useRef(null);
  const refs = useMemo(() => AGENTS.map(() => ({ current: null })), []);
  return (
    <div className="pq-scene" ref={container}>
      <div className="pq-wall">
        <LetterGlitch
          glitchColors={["#ff4d6d", "#00e5ff", "#ffffff"]} baseColor="#ff7a93" baseOpacity={0.5} glitchAmount={0.8} density={1}
          fontSize={15} speed={calm ? 0 : 1} intro={!calm} flow={0.6} edgeFade={0}
        />
      </div>
      <div className="pq-agents">
        {AGENTS.map((Icon, i) => (
          <div key={i} className="pq-chip" ref={(el) => { refs[i].current = el; }}><Icon width={18} height={18} /></div>
        ))}
      </div>
      <div className="pq-shield" ref={shield}>
        <ShieldTick width={26} height={26} />
        <BorderBeam size={46} duration={4} colorFrom="#00e5ff" colorTo="#ff003c" borderWidth={2} />
      </div>
      {refs.map((r, i) => (
        <AnimatedBeam
          key={i} containerRef={container} fromRef={r} toRef={shield} curvature={(i - 2.5) * 26} duration={3.2 + (i % 3) * 0.7} delay={i * 0.45}
          repeat={calm ? 0 : Infinity} pathColor="#0a0a0a" pathOpacity={0.5} pathWidth={2} pathDash="1.5 9"
          gradientStartColor="#00e5ff" gradientStopColor="#0a0a0a" endXOffset={-12}
        />
      ))}
    </div>
  );
}

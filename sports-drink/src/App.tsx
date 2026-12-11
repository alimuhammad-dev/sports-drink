import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUpRight,
  ArrowUp,
  ChevronRight,
} from "lucide-react";
import "./App.css";

gsap.registerPlugin(useGSAP, ScrollTrigger);
// The semantic page and packshot stay mounted if the optional 3D bundle cannot load.
const ProductScene = lazy(() =>
  import("./scene/ProductScene").catch(() => ({ default: () => <></> })),
);
const chapters = [
  ["start", "Introduction"],
  ["explore", "The bottle"],
  ["anatomy", "Anatomy"],
  ["liquid", "Inside the drink"],
  ["pour", "The pour"],
  ["flavors", "Flavor worlds"],
  ["finish", "Finish line"],
] as const;
const flavors = [
  {
    name: "Yuzu Lime",
    file: "yuzu-lime",
    color: "#d2fa39",
    notes: "Floral yuzu peel meets the sharp edge of lime.",
  },
  {
    name: "Blood Orange",
    file: "blood-orange",
    color: "#ff8653",
    notes: "Deep orange citrus with a bittersweet finish.",
  },
  {
    name: "Blackcurrant",
    file: "blackcurrant",
    color: "#c39aee",
    notes: "Dark berry flavor with a bright, tart finish.",
  },
];
function Mark() {
  return (
    <svg viewBox="0 0 46 32" fill="currentColor" aria-hidden="true">
      <path d="M1 29 17 3h10L11 29zm15 0L32 3h12L28 29z" />
    </svg>
  );
}
function App() {
  const scope = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const [chapter, setChapter] = useState(0);
  const [flavor, setFlavor] = useState(0);
  const [ready, setReady] = useState(false);
  const [render3D, setRender3D] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onFailure = useCallback(() => {
    setReady(false);
    setRender3D(false);
  }, []);
  const choice = flavors[flavor];
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    // Probe once per mount so unsupported devices never download the renderer.
    let support: boolean | undefined;
    function change() {
      setReady(false);
      if (media.matches) {
        setRender3D(false);
        return;
      }
      if (support === undefined) {
        const context = document.createElement("canvas").getContext("webgl2");
        support = Boolean(context);
        context?.getExtension("WEBGL_lose_context")?.loseContext();
      }
      setRender3D(support);
    }
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useGSAP(
    () => {
      const sections = Array.from(
        scope.current!.querySelectorAll<HTMLElement>("main section"),
      );
      const track = { value: 0 };
      let offsets: number[] = [];
      const measure = () => {
        offsets = sections.map((section) => section.offsetTop);
      };
      measure();
      let active = -1;
      const root = scope.current!;
      const progressEvent = new Event("paceform:progress");
      const motion = matchMedia("(prefers-reduced-motion: reduce)");
      const environment = scope.current!.querySelector<HTMLElement>(".set")!;
      const fade = (from: number, to: number, value: number) => {
        const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
        return t * t * (3 - 2 * t);
      };
      const update = () => {
        const y = track.value;
        let i = offsets.findLastIndex((offset) => offset <= y);
        i = Math.max(0, i);
        const value =
          offsets[i + 1] !== undefined
            ? i + (y - offsets[i]) / (offsets[i + 1] - offsets[i])
            : i;
        progress.current = Math.min(6, Math.max(0, value));
        const p = progress.current;
        // The interface and environment share continuous, reversible light levels.
        const editorial = fade(0.2, 0.84, p) * (1 - fade(2.23, 2.8, p));
        const flavorLight = fade(3.22, 3.85, p) * (1 - fade(5.3, 5.94, p));
        root.style.setProperty("--theme-light", `${Math.max(editorial, flavorLight) * 100}%`);
        environment.style.setProperty(
          "--track-opacity",
          String(1 - fade(0.2, 0.84, p) + fade(5.3, 5.94, p)),
        );
        environment.style.setProperty(
          "--editorial-opacity",
          String(editorial),
        );
        environment.style.setProperty(
          "--flavor-opacity",
          String(flavorLight),
        );
        window.dispatchEvent(progressEvent);
        const next = Math.round(progress.current);
        if (next !== active) {
          active = next;
          setChapter(next);
        }
      };
      const timeline = gsap.timeline({
        scrollTrigger: {
          trigger: scope.current,
          start: "top top",
          end: "max",
          scrub: motion.matches ? true : 0.35,
          invalidateOnRefresh: true,
          onRefreshInit: measure,
        },
      });
      timeline.fromTo(
        track,
        { value: 0 },
        {
          value: () => ScrollTrigger.maxScroll(window),
          ease: "none",
          onUpdate: update,
        },
      );
      return () => {
        timeline.kill();
        root.style.removeProperty("--theme-light");
      };
    },
    { scope },
  );
  const styles = { "--flavor": choice.color } as CSSProperties;
  return (
    <div className={"experience chapter-" + chapter} ref={scope} style={styles}>
      <a className="skip-link" href="#story">
        Skip to the experience
      </a>
      <div className="set" aria-hidden="true">
        <div className="editorial-light" />
        <div className="flavor-light" />
        <div className="track-layer">
          <div className="track-photo" />
          <div className="set-wash" />
        </div>
      </div>
      <div
        className={"product-stage" + (ready ? " is-live" : "")}
        aria-hidden="true"
      >
        <img
          className="packshot"
          src={"/product/" + choice.file + ".webp"}
          width="660"
          height="840"
          alt=""
          fetchPriority="high"
        />
        {render3D && (
          <Suspense fallback={null}>
            <ProductScene
              flavor={flavor}
              progress={progress}
              onReady={onReady}
              onFailure={onFailure}
            />
          </Suspense>
        )}
      </div>
      <header className="mast">
        <a className="wordmark" href="#start" aria-label="Paceform home">
          <Mark />
          PACEFORM
        </a>
        <nav aria-label="Main navigation">
          <a href="#explore">The bottle</a>
          <a href="#pour">The pour</a>
          <a className="nav-flavor" href="#flavors">
            Explore flavors <ArrowUpRight size={15} />
          </a>
        </nav>
      </header>
      <main id="story" tabIndex={-1}>
        <section className="panel hero" id="start" aria-labelledby="hero-title">
          <div className="copy hero-copy">
            <p className="kicker">
              <span className="speed-bars" aria-hidden="true" />
              Electrolyte hydration
            </p>
            <h1 id="hero-title">
              HYDRATION
              <br />
              <em>IN MOTION.</em>
            </h1>
            <p className="lead">
              Electrolyte hydration for athletes and everyday workouts.
              From track sessions to gym sets, keep PACEFORM within reach.
            </p>
            <a className="action" href="#explore">
              Enter the experience <ArrowDownRight size={19} />
            </a>
          </div>
          <div className="flavor-tag">
            <i /> {choice.name}
          </div>
        </section>
        <section id="explore" className="panel">
          <div className="copy">
            <p className="kicker">The bottle</p>
            <h2>
              FORM IN
              <br />
              <em>FOCUS.</em>
            </h2>
            <p className="lead">
              A ribbed twist cap, sculpted grip and narrow neck.
              Made for a quick drink between sets, at the track or on the move.
            </p>
            <a className="text-link" href="#anatomy">
              Look under the label <ArrowDownRight />
            </a>
          </div>
        </section>
        <section id="anatomy" className="panel">
          <div className="copy">
            <p className="kicker">Product anatomy</p>
            <h2>
              UNDER
              <br />
              <em>WRAPS.</em>
            </h2>
            <dl className="annotations">
              <div>
                <dt>01 / Closure</dt>
                <dd>Ribbed twist cap</dd>
              </div>
              <div>
                <dt>02 / Wrap</dt>
                <dd>Printed flavor sleeve</dd>
              </div>
              <div>
                <dt>03 / Flavor notes</dt>
                <dd>{choice.name}</dd>
              </div>
            </dl>
          </div>
        </section>
        <section id="liquid" className="panel">
          <div className="copy">
            <p className="kicker">Electrolytes inside</p>
            <h2>
              BELOW THE
              <br />
              <em>SURFACE.</em>
            </h2>
            <p className="lead">
              Sweat carries away water and electrolytes. PACEFORM is an
              electrolyte sports drink made for your training routine,
              with {choice.name.toLowerCase()} flavor in every sip.
            </p>
          </div>
        </section>
        <section id="pour" className="panel">
          <div className="copy">
            <p className="kicker">Make time to hydrate</p>
            <h2>
              LET IT
              <br />
              <em>FLOW.</em>
            </h2>
            <p className="lead">
              {ready
                ? "A hydration break between efforts. Scroll to fill the glass, then scroll back to reverse the pour."
                : "A hydration break between efforts. Pour a glass and make room for a moment to refresh."}
            </p>
          </div>
        </section>
        <section id="flavors" className="panel">
          <div className="copy">
            <p className="kicker">Flavor worlds</p>
            <h2>
              PICK YOUR
              <br />
              <em>FLAVOR.</em>
            </h2>
            <div
              className="flavor-choices"
              role="group"
              aria-label="Choose a flavor"
            >
              {flavors.map((f, i) => (
                <button
                  key={f.file}
                  aria-pressed={i === flavor}
                  onClick={() => setFlavor(i)}
                >
                  <i style={{ background: f.color }} />
                  {f.name}
                </button>
              ))}
            </div>
            <p className="lead flavor-notes" aria-live="polite">
              {choice.notes}
            </p>
          </div>
        </section>
        <section id="finish" className="panel">
          <div className="copy">
            <p className="kicker">The finish line</p>
            <h2>
              ONE MORE
              <br />
              <em>LAP.</em>
            </h2>
            <p className="lead">
              From the warm-up to the final set, bring hydration into your
              workout routine. Finish with {choice.name}, or find your next flavor.
            </p>
            <a className="action" href="#flavors">
              Choose your flavor <ArrowUpRight />
            </a>
          </div>
        </section>
      </main>
      <aside className="chapter-rail" aria-label="Story chapters">
        {chapters.map(([id, name], i) => (
          <a
            key={id}
            href={"#" + id}
            aria-label={name}
            aria-current={chapter === i ? "step" : undefined}
          >
            <span />
            {chapter === i && <small>{String(i + 1).padStart(2, "0")}</small>}
          </a>
        ))}
      </aside>
      <footer className="transport">
        <a
          className="scroll-cue"
          href={"#" + chapters[chapter === 6 ? 0 : chapter + 1][0]}
        >
          {chapter === 6 ? <ArrowUp /> : <ArrowDown />}
          <span>{chapter === 6 ? "Back to start" : "Scroll to explore"}</span>
        </a>
        <div className="chapter-count">
          <b>{String(chapter + 1).padStart(2, "0")}</b>
          <span>/ 07</span>
          <i />
          {chapters[chapter][1]}
        </div>
        <a className="next" href={"#" + chapters[(chapter + 1) % 7][0]}>
          {chapters[(chapter + 1) % 7][1]}
          <ChevronRight size={15} />
        </a>
      </footer>
    </div>
  );
}
export default App;

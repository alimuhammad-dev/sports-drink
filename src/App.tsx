import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  List,
} from "lucide-react";
import "./App.css";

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
    color: "#cdff38",
    night: "#10170b",
    notes: "Floral yuzu peel meets the sharp edge of lime.",
  },
  {
    name: "Blood Orange",
    file: "blood-orange",
    color: "#ff783e",
    night: "#210e09",
    notes: "Deep orange citrus with a bittersweet finish.",
  },
  {
    name: "Blackcurrant",
    file: "blackcurrant",
    color: "#b780fa",
    night: "#110d20",
    notes: "Dark berry flavor with a bright, tart finish.",
  },
];
const serial = (index: number) => String(index + 1).padStart(2, "0");
function ramp(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}
function Mark() {
  return (
    <svg viewBox="0 0 46 32" fill="currentColor" aria-hidden="true">
      <path d="M1 29 17 3h10L11 29zm15 0L32 3h12L28 29z" />
    </svg>
  );
}
function Eyebrow({ index, children }: { index: number; children: string }) {
  return (
    <p className="kicker">
      <span>{serial(index)} / 07</span>
      {children}
    </p>
  );
}
function Title({ first, second }: { first: string; second: string }) {
  return (
    <h2>
      {first}
      <br />
      <em>{second}</em>
    </h2>
  );
}
function App() {
  const scope = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const meter = useRef<HTMLOutputElement>(null);
  const indexMenu = useRef<HTMLDialogElement>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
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
    let support: boolean | undefined;
    function change() {
      setReady(false);
      if (media.matches) {
        setRender3D(false);
        return;
      }
      if (support === undefined) {
        try {
          const context = document.createElement("canvas").getContext("webgl2");
          support = Boolean(context);
          context?.getExtension("WEBGL_lose_context")?.loseContext();
        } catch {
          support = false;
        }
      }
      setRender3D(support);
    }
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  useLayoutEffect(
    () => {
      const root = scope.current!;
      const sections = Array.from(
        root.querySelectorAll<HTMLElement>("main section"),
      );
      const mast = root.querySelector<HTMLElement>(".mast")!;
      const transport = root.querySelector<HTMLElement>(".transport")!;
      const stage = root.querySelector<HTMLElement>(".product-stage")!;
      const stackedMotion = matchMedia(
        "(max-width: 760px) and (min-height: 501px) and (prefers-reduced-motion: no-preference)",
      );
      let offsets: number[] = [];
      const copies = sections.map((section) => section.querySelector<HTMLElement>(".copy")!);
      let bounds: Array<{ top: number; bottom: number }> = [];
      let topLimit = 0;
      let bottomLimit = 0;
      let pinCopy = false;
      let active = -1;
      const event = new Event("paceform:progress");
      const measure = () => {
        topLimit = mast.getBoundingClientRect().bottom + 4;
        bottomLimit = transport.getBoundingClientRect().top - 4;
        const copyTop = stage.getBoundingClientRect().bottom + 12;
        pinCopy = stackedMotion.matches &&
          copies.every((copy) => copyTop + copy.getBoundingClientRect().height <= bottomLimit);
        root.toggleAttribute("data-pinned-copy", pinCopy);
        offsets = sections.map((section) => section.offsetTop);
        if (!pinCopy) {
          bounds = copies.map((copy) => {
            const rect = copy.getBoundingClientRect();
            return { top: rect.top + scrollY, bottom: rect.bottom + scrollY };
          });
        }
        active = -1;
      };
      const update = () => {
        const y = window.scrollY;
        const i = Math.max(
          0,
          offsets.findLastIndex((offset) => offset <= y),
        );
        const next = offsets[i + 1];
        const p =
          next === undefined
            ? 6
            : Math.max(0, i + (y - offsets[i]) / (next - offsets[i]));
        if (p === progress.current && active >= 0) return;
        progress.current = p;
        const nearest = Math.round(p);
        if (pinCopy) {
          // CSS fixes the copy to the viewport so it can stay put between scroll events.
          if (nearest !== active) {
            copies.forEach((copy, index) => {
              copy.style.clipPath = index === nearest ? "" : "inset(100%)";
            });
          }
        } else {
          bounds.forEach(({ top, bottom }, index) => {
            const above = Math.max(0, topLimit + y - top);
            const below = Math.max(0, bottom - y - bottomLimit);
            const shape = above + below >= bottom - top ? "inset(100%)" : above || below ? `inset(${above}px -8px ${below}px -8px)` : "";
            if (copies[index].style.clipPath !== shape) copies[index].style.clipPath = shape;
          });
        }
        if (meter.current)
          meter.current.value =
            p.toFixed(3) + " / " + chapters[Math.round(p)][1];
        const paper = ramp(0.35, 0.83, p) * (1 - ramp(2.22, 2.7, p));
        root.style.setProperty("--paper", String(paper));
        root.style.setProperty("--theme-light", paper >= 0.44 ? "100%" : "0%");
        root.toggleAttribute("data-theme-transition", paper > 0.25 && paper < 0.75);
        root.style.setProperty(
          "--track",
          String(1 - ramp(0.16, 0.85, p) + ramp(5.35, 5.94, p)),
        );
        root.style.setProperty("--progress", String(p / 6));
        window.dispatchEvent(event);
        if (nearest !== active) {
          active = nearest;
          setChapter(nearest);
        }
      };
      const refresh = () => {
        measure();
        update();
      };
      refresh();
      window.addEventListener("scroll", update, { passive: true });
      window.addEventListener("resize", refresh);
      stackedMotion.addEventListener("change", refresh);
      const revealFocusedCopy = (event: FocusEvent) => {
        if (!pinCopy || !(event.target instanceof HTMLElement)) return;
        const copy = event.target.closest(".copy");
        if (!copy || !event.target.matches(":focus-visible")) return;
        const index = copies.indexOf(copy as HTMLElement);
        if (index < 0 || index === active) return;
        sections[index].scrollIntoView({ block: "start", behavior: "instant" });
        update();
      };
      root.addEventListener("focusin", revealFocusedCopy);
      const observer = new ResizeObserver(refresh);
      [mast, transport, ...sections, ...copies].forEach((element) => observer.observe(element));
      // A reload can restore the old viewport's scroll offset after React mounts.
      const initialSection = sections.find(section => "#" + section.id === location.hash);
      const navigation = new AbortController();
      let frame = 0;
      if (initialSection) {
        const restoreChapter = () => {
          frame = requestAnimationFrame(() => {
            if (!navigation.signal.aborted && location.hash === "#" + initialSection.id) {
              initialSection.scrollIntoView({ block: "start", behavior: "instant" });
              refresh();
            }
            navigation.abort();
          });
        };
        const cancel = () => navigation.abort();
        for (const type of ["pointerdown", "wheel", "keydown", "hashchange"]) {
          window.addEventListener(type, cancel, { passive: true, signal: navigation.signal });
        }
        if (document.readyState === "complete") restoreChapter();
        else window.addEventListener("pageshow", restoreChapter, { once: true, signal: navigation.signal });
      }
      return () => {
        navigation.abort();
        cancelAnimationFrame(frame);
        observer.disconnect();
        root.removeAttribute("data-pinned-copy");
        window.removeEventListener("scroll", update);
        window.removeEventListener("resize", refresh);
        stackedMotion.removeEventListener("change", refresh);
        root.removeEventListener("focusin", revealFocusedCopy);
      };
    },
    [],
  );

  const styles = {
    "--flavor": choice.color,
    "--night": choice.night,
  } as CSSProperties;
  return (
    <div ref={scope} className={"experience chapter-" + chapter} style={styles}>
      <a className="skip-link" href="#story">
        Skip to the experience
      </a>
      <div className="set" aria-hidden="true">
        <div className="track-photo" />
        <div className="editorial-light" />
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
          <button
            ref={menuToggle}
            className="index-toggle"
            onClick={() => indexMenu.current?.showModal()}
            aria-haspopup="dialog"
          >
            <List size={15} /> Chapter index
          </button>
          <a href="#explore">The bottle</a>
          <a href="#pour">The pour</a>
          <a className="nav-flavor" href="#flavors">
            Explore flavors <ArrowUpRight size={15} />
          </a>
        </nav>
      </header>
      <dialog
        ref={indexMenu}
        className="chapter-menu"
        aria-labelledby="index-title"
        onClose={() => menuToggle.current?.focus({ preventScroll: true })}
        onClick={(e) => {
          if (e.target === e.currentTarget) indexMenu.current?.close();
        }}
      >
        <div className="menu-inner">
          <div className="menu-title">
            <h2 id="index-title">Chapter index</h2>
            <button onClick={() => indexMenu.current?.close()}>Close</button>
          </div>
          {chapters.map(([id, name], i) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={chapter === i ? "step" : undefined}
              onClick={() => indexMenu.current?.close()}
            >
              <span>{serial(i)}</span>
              {name}
              <ArrowUpRight size={16} />
            </a>
          ))}
        </div>
      </dialog>
      <main id="story" tabIndex={-1}>
        <section className="panel hero" id="start" aria-labelledby="hero-title">
          <div className="copy hero-copy">
            <Eyebrow index={0}>Hydration in motion</Eyebrow>
            <h1 id="hero-title">
              <span>
                <b>LIQUID</b>
              </span>{" "}
              <span>
                <em>VELOCITY.</em>
              </span>
            </h1>
            <p className="lead">
              Electrolyte hydration for the track, the gym, and every lap in
              between.
            </p>
            <a className="action" href="#explore">
              Start exploring <ArrowDownRight />
            </a>
          </div>
          <a href="#flavors" className="flavor-tag">
            <span>
              <small>Featured flavor</small>
              <strong>{choice.name}</strong>
            </span>
            <ArrowUpRight size={14} />
          </a>
        </section>
        <section id="explore" className="panel">
          <div className="copy">
            <Eyebrow index={1}>The bottle</Eyebrow>
            <Title first="FORM IN" second="FOCUS." />
            <p className="lead">
              Follow the ridges of the twist cap down to the sculpted grip. One
              continuous contour, from neck to base.
            </p>
            <a className="text-link" href="#anatomy">
              Look under the label <ArrowDownRight />
            </a>
          </div>
        </section>
        <section id="anatomy" className="panel">
          <div className="copy">
            <Eyebrow index={2}>Product anatomy</Eyebrow>
            <Title first="UNDER" second="WRAPS." />
            <dl className="annotations">
              <div>
                <dt>Closure</dt>
                <dd>Ribbed twist cap</dd>
              </div>
              <div>
                <dt>Surface</dt>
                <dd>Printed flavor sleeve</dd>
              </div>
              <div>
                <dt>Edition</dt>
                <dd>{choice.name}</dd>
              </div>
            </dl>
          </div>
        </section>
        <section id="liquid" className="panel">
          <div className="copy">
            <Eyebrow index={3}>Inside the drink</Eyebrow>
            <Title first="BELOW THE" second="SURFACE." />
            <p className="lead">
              Light catches the fill line at the shoulder. Inside, electrolyte
              hydration with the bright edge of {choice.name.toLowerCase()}.
            </p>
          </div>
        </section>
        <section id="pour" className="panel">
          <div className="copy">
            <Eyebrow index={4}>The pour</Eyebrow>
            <Title first="LET IT" second="FLOW." />
            <p className="lead">
              {ready
                ? "Follow the pour as the bottle tips. Scroll back to trace the stream to its source."
                : "Take a break between efforts. Twist the cap and pour a glass of " +
                  choice.name +
                  "."}
            </p>
          </div>
        </section>
        <section id="flavors" className="panel">
          <div className="copy">
            <Eyebrow index={5}>Flavor worlds</Eyebrow>
            <Title first="PICK YOUR" second="FLAVOR." />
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
                  {i === flavor && <Check size={13} aria-hidden="true" />}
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
            <Eyebrow index={6}>The finish line</Eyebrow>
            <Title first="ONE MORE" second="LAP." />
            <p className="lead">
              The lights stay on for one more lap. Finish with {choice.name}, or
              head back for a different flavor.
            </p>
            <a className="action" href="#flavors">
              Choose your flavor <ArrowUpRight />
            </a>
          </div>
        </section>
      </main>
      {import.meta.env.DEV &&
        new URLSearchParams(location.search).has("debug") && (
          <output ref={meter} className="debug-meter" aria-hidden="true" />
        )}
      <footer className="transport">
        <a className="scroll-cue" href={"#" + chapters[(chapter + 1) % 7][0]}>
          {chapter === 6 ? <ArrowUp /> : <ArrowDown />}
          <span>{chapter === 6 ? "Back to start" : "Scroll to explore"}</span>
        </a>
        <aside className="chapter-rail" aria-label="Story chapters">
          {chapters.map(([id, name], i) => (
            <a
              key={id}
              href={"#" + id}
              aria-label={name}
              title={name}
              aria-current={chapter === i ? "step" : undefined}
            >
              <span />
            </a>
          ))}
        </aside>
        <a className="next" href={"#" + chapters[(chapter + 1) % 7][0]}>
          <small>Up next</small>
          {chapters[(chapter + 1) % 7][1]}
          <ArrowRight size={15} />
        </a>
      </footer>
    </div>
  );
}
export default App;

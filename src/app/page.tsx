import Link from "next/link";
import type { CSSProperties } from "react";
import TicketCard from "@/components/TicketCard";

type Shape =
  | { t: "path"; d: string }
  | { t: "circle"; cx: number; cy: number; r: number }
  | { t: "rect"; x: number; y: number; w: number; h: number; rx: number };

type Step = {
  label: string;
  note: string;
  tone: "gold" | "mint";
  shapes: Shape[];
};

const steps: Step[] = [
  {
    label: "Back early",
    note: "Plant a small amount",
    tone: "mint",
    shapes: [
      { t: "path", d: "M32 54V32" },
      { t: "path", d: "M32 38C32 28 25 23 16 23C16 31 22 38 32 38Z" },
      { t: "path", d: "M32 31C32 23 39 17 49 17C49 26 42 31 32 31Z" },
      { t: "path", d: "M18 54H46" },
    ],
  },
  {
    label: "Held in escrow",
    note: "Safe until proven",
    tone: "gold",
    shapes: [
      { t: "rect", x: 16, y: 28, w: 32, h: 24, rx: 5 },
      { t: "path", d: "M22 28V22a10 10 0 0 1 20 0V28" },
      { t: "circle", cx: 32, cy: 39, r: 3 },
      { t: "path", d: "M32 42V46" },
    ],
  },
  {
    label: "Prove progress",
    note: "Milestones release funds",
    tone: "mint",
    shapes: [
      { t: "path", d: "M20 54V12" },
      { t: "path", d: "M20 14H46L40 24L46 34H20" },
    ],
  },
  {
    label: "Share earnings",
    note: "Split by what you put in",
    tone: "gold",
    shapes: [
      { t: "circle", cx: 32, cy: 18, r: 9 },
      { t: "path", d: "M32 27V36" },
      { t: "path", d: "M32 36L18 46" },
      { t: "path", d: "M32 36L46 46" },
      { t: "circle", cx: 16, cy: 52, r: 5 },
      { t: "circle", cx: 48, cy: 52, r: 5 },
    ],
  },
  {
    label: "Watch it grow",
    note: "Until the cap is reached",
    tone: "mint",
    shapes: [
      { t: "path", d: "M12 52H54" },
      { t: "path", d: "M12 52V12" },
      { t: "path", d: "M18 44L29 33L37 40L52 20" },
      { t: "path", d: "M43 20H52V29" },
    ],
  },
  {
    label: "Every rupee tracked",
    note: "A ledger you can read",
    tone: "gold",
    shapes: [
      { t: "rect", x: 14, y: 10, w: 36, h: 44, rx: 4 },
      { t: "path", d: "M22 22H42" },
      { t: "path", d: "M22 30H42" },
      { t: "path", d: "M22 38H34" },
    ],
  },
];

const facts = [
  {
    title: "Integer paise",
    text: "Money is stored as whole numbers, so there are no rounding errors.",
  },
  {
    title: "Double-entry",
    text: "Every movement is recorded twice, and debits always equal credits.",
  },
  {
    title: "Idempotent",
    text: "A double-click or retry can never charge you twice.",
  },
  {
    title: "Escrow",
    text: "Funds are released only when milestones are approved.",
  },
];

function Glyph({ shapes, animated }: { shapes: Shape[]; animated?: boolean }) {
  const cls = animated ? "d" : undefined;
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes.map((s, k) => {
        if (s.t === "path") {
          return <path key={k} className={cls} pathLength={1} d={s.d} />;
        }
        if (s.t === "circle") {
          return (
            <circle
              key={k}
              className={cls}
              pathLength={1}
              cx={s.cx}
              cy={s.cy}
              r={s.r}
            />
          );
        }
        return (
          <rect
            key={k}
            className={cls}
            pathLength={1}
            x={s.x}
            y={s.y}
            width={s.w}
            height={s.h}
            rx={s.rx}
          />
        );
      })}
    </svg>
  );
}

const rv = (n: number) => ({ "--r": n }) as CSSProperties;

export default function Home() {
  return (
    <>
      {/* Opening animation: six icons rise and draw, then this screen slides up */}
      <div className="intro" aria-hidden="true">
        <div className="intro-row">
          {steps.map((step, i) => (
            <div
              key={step.label}
              className={`intro-icon tone-${step.tone}`}
              style={{ "--i": i } as CSSProperties}
            >
              <Glyph shapes={step.shapes} animated />
            </div>
          ))}
        </div>
        <div className="intro-brand">
          Seed<span>Ledger</span>
        </div>
      </div>

      <main className="wrap">
        <nav className="nav reveal" style={rv(0)}>
          <Link href="/" className="brand">
            Seed<span>Ledger</span>
          </Link>
          <div className="nav-links">
            <Link href="/login" className="btn">
              Log in
            </Link>
            <Link href="/signup" className="btn btn-primary">
              Get started
            </Link>
          </div>
        </nav>

        <section className="hero hero-split">
          <div>
            <span className="tag reveal" style={rv(1)}>
              Demo with simulated money
            </span>
            <h1 className="reveal" style={rv(2)}>
              Back creators early. <em>Share in what they earn.</em>
            </h1>
            <p className="lead reveal" style={rv(3)}>
              Fund a creator before they are famous. Your money waits safely in
              escrow, is released as they hit milestones, and you get a share of
              their earnings until you have received 1.5x back.
            </p>
            <div className="cta reveal" style={rv(4)}>
              <Link href="/signup" className="btn btn-primary">
                Start backing
              </Link>
              <Link href="/login" className="btn">
                I already have an account
              </Link>
            </div>
          </div>

          <div className="reveal" style={rv(3)}>
            <TicketCard />
          </div>
        </section>

        <section className="reveal how" style={rv(6)}>
          <h2 className="section-title">How it works</h2>
          <p className="section-sub">
            Six steps from a small bet to a shared return.
          </p>
          <div className="story">
            {steps.map((step) => (
              <div key={step.label} className="story-item">
                <div className={`icon-box tone-${step.tone}`}>
                  <Glyph shapes={step.shapes} />
                </div>
                <div className="step-label">{step.label}</div>
                <div className="step-note">{step.note}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="facts reveal" style={rv(7)}>
          {facts.map((f) => (
            <div key={f.title} className="fact">
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          ))}
        </section>

        <p className="footer-note">
          SeedLedger is a portfolio demo. All money is simulated. It is not a
          real financial product.
        </p>
      </main>
    </>
  );
}

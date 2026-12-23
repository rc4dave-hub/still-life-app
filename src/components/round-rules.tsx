import { Flashlight, Package } from "lucide-react";

export const HUNTER_RULES = [
  "The hunter's goal is to capture the props by touching them.",
  "You will be unable to capture a prop when it is in disguise and not moving.",
  "A moving prop, in disguise or not, can be captured.",
  "When activating the capture still ability, the hunter can capture a prop moving or not, but it has a 20 second cooldown, so use it wisely.",
  "Capturing a prop awards 100 points, whether the prop is disguised or not.",
] as const;

export const PROP_RULES = [
  "The prop can move 10 percent faster than the hunter when not disguised.",
  "A prop's movement speed decreases when in disguise, and moves slower the larger the object they are disguised as.",
  "When not in disguise, a prop does not earn points. The larger the object a prop is disguised as, the faster they gain points.",
  "A prop needs to stop moving for a minimum of 0.5 seconds to drop a disguise.",
] as const;

export const ROUND_BASICS = [
  "Still Life is a prop hunt. Props hide as furniture and other objects around the room. The hunter searches with a flashlight and tries to capture them before time runs out.",
  "A round lasts 4 minutes, or until every prop is caught. Props only score while they are disguised. After the round, everyone votes for the next hunter. The match ends when someone reaches the host's score.",
] as const;

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="inline-flex h-11 items-center self-start rounded-full border border-line bg-surface px-4 text-sm font-semibold text-fg"
    >
      Back
    </button>
  );
}

function RuleList({ items }: { items: readonly string[] }) {
  return (
    <ol className="grid gap-3">
      {items.map((item, index) => (
        <li key={item} className="flex gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-semibold text-amber">
            {index + 1}
          </span>
          <p className="text-sm leading-relaxed text-fg">{item}</p>
        </li>
      ))}
    </ol>
  );
}

export function RoundRulesScreen({
  onBack,
  onHunter,
  onProp,
}: {
  onBack: () => void;
  onHunter: () => void;
  onProp: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col gap-5">
      <BackButton onBack={onBack} />
      <div>
        <p className="text-xs tracking-widest text-amber uppercase">Rules</p>
        <h1 className="font-display mt-2 text-5xl leading-none">How a round works</h1>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onHunter}
          className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-amber text-lg font-semibold text-amber-ink"
        >
          <Flashlight className="size-5" />
          Hunter
        </button>
        <button
          type="button"
          onClick={onProp}
          className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-teal text-lg font-semibold text-teal-ink"
        >
          <Package className="size-5" />
          Prop
        </button>
      </div>
      <section className="rounded-3xl border border-line bg-surface p-5">
        <h2 className="font-display text-3xl leading-none">The basics</h2>
        <div className="mt-4 grid gap-3 text-sm leading-relaxed text-muted">
          {ROUND_BASICS.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>
    </div>
  );
}

export function HunterRulesScreen({ onBack, onProp }: { onBack: () => void; onProp: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <BackButton onBack={onBack} />
        <button
          type="button"
          onClick={onProp}
          className="inline-flex h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-teal"
        >
          Prop
        </button>
      </div>
      <div>
        <p className="text-xs tracking-widest text-amber uppercase">Hunter</p>
        <h1 className="font-display mt-2 text-5xl leading-none">Catch the props</h1>
      </div>
      <RuleList items={HUNTER_RULES} />
    </div>
  );
}

export function PropRulesScreen({ onBack, onHunter }: { onBack: () => void; onHunter: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <BackButton onBack={onBack} />
        <button
          type="button"
          onClick={onHunter}
          className="inline-flex h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-amber"
        >
          Hunter
        </button>
      </div>
      <div>
        <p className="text-xs tracking-widest text-teal uppercase">Prop</p>
        <h1 className="font-display mt-2 text-5xl leading-none">Hide and score</h1>
      </div>
      <RuleList items={PROP_RULES} />
    </div>
  );
}

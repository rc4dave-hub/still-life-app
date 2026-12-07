import { Minus, Plus } from "lucide-react";
import { AREAS, MAX_PLAYERS, type AreaId, type Settings } from "@/game/types";

export function Stepper({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="font-medium">{label}</div>
        <div className="text-sm text-muted">{hint}</div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex size-11 items-center justify-center rounded-full border border-line bg-surface-2 text-fg disabled:opacity-40"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Fewer ${label.toLowerCase()}`}
        >
          <Minus className="size-4" />
        </button>
        <span className="w-6 text-center text-lg font-semibold tabular-nums">{value}</span>
        <button
          type="button"
          className="flex size-11 items-center justify-center rounded-full border border-line bg-surface-2 text-fg disabled:opacity-40"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`More ${label.toLowerCase()}`}
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function applyHunterCount(settings: Settings, hunters: number): Settings {
  const next = Math.max(1, Math.min(3, hunters));
  const props = Math.min(settings.props, MAX_PLAYERS - next);
  return { ...settings, hunters: next, props: Math.max(1, props) };
}

export function applyPropCount(settings: Settings, props: number): Settings {
  const cap = MAX_PLAYERS - settings.hunters;
  return { ...settings, props: Math.max(1, Math.min(cap, props)) };
}

export function AreaPicker({ value, onChange }: { value: AreaId; onChange: (area: AreaId) => void }) {
  return (
    <div>
      <div className="font-medium">Map</div>
      <div className="text-sm text-muted">Which kind of place this round is</div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {AREAS.map((area) => {
          const on = area.id === value;
          return (
            <button
              key={area.id}
              type="button"
              onClick={() => onChange(area.id)}
              className={`rounded-2xl border px-3 py-3 text-left ${on ? "border-amber bg-surface-2" : "border-line"}`}
            >
              <span className="block font-medium">{area.label}</span>
              <span className="block text-xs text-muted">{area.hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

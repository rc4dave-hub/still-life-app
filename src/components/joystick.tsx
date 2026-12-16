import { useRef } from "react";

export function Joystick({
  label,
  tone,
  onChange,
}: {
  label: string;
  tone: "amber" | "teal";
  onChange: (x: number, y: number) => void;
}) {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);

  function place(clientX: number, clientY: number) {
    const base = baseRef.current;
    const knob = knobRef.current;
    if (!base || !knob) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const max = rect.width / 2 - 18;
    const len = Math.hypot(dx, dy) || 1;
    const clamped = Math.min(len, Math.max(8, max));
    dx = (dx / len) * clamped;
    dy = (dy / len) * clamped;
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    let nx = dx / max;
    let ny = dy / max;
    const mag = Math.hypot(nx, ny);
    if (mag < 0.18) {
      onChange(0, 0);
      return;
    }
    const scaled = (mag - 0.18) / 0.82;
    onChange((nx / mag) * scaled, (ny / mag) * scaled);
  }

  function release() {
    const knob = knobRef.current;
    if (knob) knob.style.transform = "translate(-50%, -50%)";
    onChange(0, 0);
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={baseRef}
        className="stick relative touch-none rounded-full border border-line bg-surface"
        onPointerDown={(e) => {
          if (pointer.current != null) return;
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          place(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointer.current !== e.pointerId) return;
          place(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointer.current !== e.pointerId) return;
          pointer.current = null;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          release();
        }}
        onPointerCancel={(e) => {
          if (pointer.current !== e.pointerId) return;
          pointer.current = null;
          release();
        }}
        role="slider"
        aria-label={label}
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={0}
      >
        <div
          ref={knobRef}
          className={`absolute top-1/2 left-1/2 size-12 rounded-full ${tone === "amber" ? "bg-amber" : "bg-teal"}`}
          style={{ transform: "translate(-50%, -50%)" }}
        />
      </div>
      <span className="text-xs font-medium tracking-widest text-muted uppercase">{label}</span>
    </div>
  );
}

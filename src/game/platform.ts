/** Phones keep the sticks. Computers use the keyboard and mouse, even if they loaded a phone's page. */
export function prefersTouch(): boolean {
  if (typeof navigator === "undefined") return true;
  if (/Android/i.test(navigator.userAgent)) return true;
  const fine = window.matchMedia?.("(pointer: fine)")?.matches ?? false;
  const hover = window.matchMedia?.("(hover: hover)")?.matches ?? false;
  return !(fine && hover);
}

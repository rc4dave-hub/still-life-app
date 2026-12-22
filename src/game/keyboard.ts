/**
 * Keys the match claims while the player is not typing.
 * Space and the arrows also scroll the page, so they are cancelled only then.
 */
export const GAME_BLOCKED_KEYS = new Set([
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
]);

type KeyboardNode = {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  parentElement?: KeyboardNode | null;
};

function asNode(target: EventTarget | null): KeyboardNode | null {
  if (!target || typeof target !== "object") return null;
  if ("tagName" in target || "isContentEditable" in target || "parentElement" in target) {
    return target as KeyboardNode;
  }
  return null;
}

function isFormControl(node: KeyboardNode): boolean {
  const tag = node.tagName?.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function isTextRole(node: KeyboardNode): boolean {
  const role = node.getAttribute?.("role");
  return role === "textbox" || role === "searchbox" || role === "combobox";
}

/**
 * True when the event is aimed at a field the player can type or edit in:
 * input, textarea, select, contenteditable, or an ARIA textbox.
 * A `contenteditable="false"` island stays false even inside an editable parent.
 */
export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  let node = asNode(target);
  const seen = new Set<KeyboardNode>();
  while (node && !seen.has(node)) {
    seen.add(node);
    if (isFormControl(node) || isTextRole(node)) return true;
    const ce = node.getAttribute?.("contenteditable");
    if (ce === "false") return false;
    if (node.isContentEditable) return true;
    if (ce != null && ce !== "inherit") return true;
    node = node.parentElement ?? null;
  }
  return false;
}

/**
 * Record a keydown for the match. Returns whether the page's default action
 * (typing a letter, moving a caret, changing a select) must be cancelled.
 * Editable fields are left alone, including WASD, Space, and the arrows.
 */
export function captureGameKeyDown(
  keys: Set<string>,
  event: { code: string; target: EventTarget | null; active?: EventTarget | null },
): boolean {
  if (isEditableKeyboardTarget(event.target) || isEditableKeyboardTarget(event.active ?? null)) {
    return false;
  }
  keys.add(event.code);
  return GAME_BLOCKED_KEYS.has(event.code);
}

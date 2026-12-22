import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { captureGameKeyDown, isEditableKeyboardTarget } from "./keyboard.ts";

type Fake = {
  tagName?: string;
  isContentEditable?: boolean;
  attrs?: Record<string, string>;
  parentElement?: Fake | null;
  getAttribute?: (name: string) => string | null;
};

function el(
  tag: string,
  opts: { editable?: boolean; attrs?: Record<string, string>; parent?: Fake | null } = {},
): Fake {
  const attrs = opts.attrs ?? {};
  const node: Fake = {
    tagName: tag,
    isContentEditable: opts.editable ?? false,
    attrs,
    parentElement: opts.parent ?? null,
  };
  node.getAttribute = (name) => (name in attrs ? attrs[name] : null);
  return node;
}

describe("isEditableKeyboardTarget", () => {
  it("treats inputs, textareas, and selects as editable", () => {
    assert.equal(isEditableKeyboardTarget(el("input") as EventTarget), true);
    assert.equal(isEditableKeyboardTarget(el("INPUT") as EventTarget), true);
    assert.equal(isEditableKeyboardTarget(el("textarea") as EventTarget), true);
    assert.equal(isEditableKeyboardTarget(el("select") as EventTarget), true);
  });

  it("walks up to an editable ancestor", () => {
    const field = el("textarea");
    const nested = el("span", { parent: field });
    assert.equal(isEditableKeyboardTarget(nested as EventTarget), true);
  });

  it("accepts contenteditable and text roles", () => {
    assert.equal(isEditableKeyboardTarget(el("div", { editable: true }) as EventTarget), true);
    assert.equal(
      isEditableKeyboardTarget(el("div", { attrs: { contenteditable: "true" } }) as EventTarget),
      true,
    );
    assert.equal(
      isEditableKeyboardTarget(el("div", { attrs: { contenteditable: "" } }) as EventTarget),
      true,
    );
    assert.equal(
      isEditableKeyboardTarget(el("div", { attrs: { role: "textbox" } }) as EventTarget),
      true,
    );
    const box = el("div", { attrs: { role: "searchbox" } });
    assert.equal(isEditableKeyboardTarget(el("span", { parent: box }) as EventTarget), true);
  });

  it("does not treat a contenteditable=false island as editable", () => {
    const parent = el("div", { attrs: { contenteditable: "true" }, editable: true });
    const island = el("div", { attrs: { contenteditable: "false" }, parent });
    assert.equal(isEditableKeyboardTarget(island as EventTarget), false);
  });

  it("ignores plain elements, buttons, and empty targets", () => {
    assert.equal(isEditableKeyboardTarget(el("div") as EventTarget), false);
    assert.equal(isEditableKeyboardTarget(el("button") as EventTarget), false);
    assert.equal(isEditableKeyboardTarget(null), false);
    assert.equal(isEditableKeyboardTarget({} as EventTarget), false);
  });
});

describe("captureGameKeyDown", () => {
  it("lets WASD, space, and arrows type in the host name field", () => {
    const keys = new Set<string>();
    const input = el("input") as EventTarget;
    for (const code of ["KeyW", "KeyA", "KeyS", "KeyD", "Space", "ArrowLeft", "ArrowRight"]) {
      assert.equal(captureGameKeyDown(keys, { code, target: input }), false, code);
    }
    assert.equal(keys.size, 0);
  });

  it("does not hijack other game hotkeys while a field is focused", () => {
    const keys = new Set<string>();
    const input = el("textarea") as EventTarget;
    for (const code of ["KeyE", "KeyR", "KeyF"]) {
      assert.equal(captureGameKeyDown(keys, { code, target: input }), false);
    }
    assert.equal(keys.size, 0);
  });

  it("still captures movement keys outside a field", () => {
    const keys = new Set<string>();
    const body = el("div") as EventTarget;
    assert.equal(captureGameKeyDown(keys, { code: "KeyW", target: body }), true);
    assert.equal(captureGameKeyDown(keys, { code: "KeyA", target: body }), true);
    assert.equal(captureGameKeyDown(keys, { code: "KeyE", target: body }), false);
    assert.equal(captureGameKeyDown(keys, { code: "KeyF", target: body }), false);
    assert.deepEqual([...keys].sort(), ["KeyA", "KeyE", "KeyF", "KeyW"]);
  });

  it("defers to the active element when the event target is not the field", () => {
    const keys = new Set<string>(["KeyW"]);
    const blocked = captureGameKeyDown(keys, {
      code: "KeyA",
      target: el("div") as EventTarget,
      active: el("input") as EventTarget,
    });
    assert.equal(blocked, false);
    assert.deepEqual([...keys], ["KeyW"]);
  });
});

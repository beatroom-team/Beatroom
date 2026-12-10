import { describe, expect, it } from "vitest";
import { canUseSpaceShortcut } from "./shortcuts";

function el(html: string): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;
  return wrapper.firstElementChild as HTMLElement;
}

describe("canUseSpaceShortcut", () => {
  it("allows Space on the page body and plain elements", () => {
    expect(canUseSpaceShortcut(document.body)).toBe(true);
    expect(canUseSpaceShortcut(el("<div>text</div>"))).toBe(true);
    expect(canUseSpaceShortcut(null)).toBe(true);
  });

  it("blocks Space on controls that use it themselves", () => {
    expect(canUseSpaceShortcut(el("<button>Play</button>"))).toBe(false);
    expect(canUseSpaceShortcut(el("<input />"))).toBe(false);
    expect(canUseSpaceShortcut(el("<textarea></textarea>"))).toBe(false);
    expect(canUseSpaceShortcut(el("<select></select>"))).toBe(false);
    expect(canUseSpaceShortcut(el('<a href="/">link</a>'))).toBe(false);
  });

  it("blocks Space on ARIA widgets like knobs", () => {
    expect(canUseSpaceShortcut(el('<div role="slider" tabindex="0"></div>'))).toBe(false);
    expect(canUseSpaceShortcut(el('<div role="switch" tabindex="0"></div>'))).toBe(false);
  });

  it("blocks Space in editable text", () => {
    const editable = el('<div contenteditable="true"></div>');
    // jsdom doesn't compute isContentEditable from the attribute.
    Object.defineProperty(editable, "isContentEditable", { value: true });
    expect(canUseSpaceShortcut(editable)).toBe(false);
  });
});

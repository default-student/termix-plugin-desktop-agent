/**
 * Turns what an AI tool asks for (a click, text, ctrl+c) into the Guacamole
 * mouse and key events the engine takes. Pure, so it is easy to test.
 */

export interface InputEvent {
  opcode: "mouse" | "key";
  args: string[];
}

export const BUTTON_MASK: Record<string, number> = {
  none: 0,
  left: 1,
  middle: 2,
  right: 4,
};
const SCROLL_UP = 8;
const SCROLL_DOWN = 16;

const NAMED_KEYS: Record<string, number> = {
  ctrl: 0xffe3,
  control: 0xffe3,
  alt: 0xffe9,
  altgr: 0xfe03,
  shift: 0xffe1,
  win: 0xffeb,
  super: 0xffeb,
  meta: 0xffeb,
  cmd: 0xffeb,
  enter: 0xff0d,
  return: 0xff0d,
  tab: 0xff09,
  esc: 0xff1b,
  escape: 0xff1b,
  backspace: 0xff08,
  delete: 0xffff,
  del: 0xffff,
  insert: 0xff63,
  home: 0xff50,
  end: 0xff57,
  pageup: 0xff55,
  pagedown: 0xff56,
  left: 0xff51,
  up: 0xff52,
  right: 0xff53,
  down: 0xff54,
  space: 0x20,
  printscreen: 0xff61,
  menu: 0xff67,
  capslock: 0xffe5,
};

/** The X11 keysym Guacamole uses for one character. */
export function charKeysym(char: string): number {
  const code = char.codePointAt(0);
  if (code === undefined) throw new Error("Empty character");
  if (char === "\n" || char === "\r") return 0xff0d;
  if (char === "\t") return 0xff09;
  if (code >= 0x20 && code <= 0x7e) return code;
  if (code >= 0xa0 && code <= 0xff) return code;
  return 0x01000000 + code;
}

/** One key name: a named key, f1 to f24, or a single character. */
export function keysymOf(name: string): number {
  const lower = name.toLowerCase();
  if (lower in NAMED_KEYS) return NAMED_KEYS[lower];
  const f = /^f([1-9]|1\d|2[0-4])$/.exec(lower);
  if (f) return 0xffbe + Number(f[1]) - 1;
  if ([...name].length === 1) return charKeysym(name);
  throw new Error(`Unknown key ${name}`);
}

const key = (keysym: number, pressed: boolean): InputEvent => ({
  opcode: "key",
  args: [String(keysym), pressed ? "1" : "0"],
});

/** "ctrl+c alt+f4" presses each combination in turn. */
export function keyEvents(keys: string): InputEvent[] {
  const combos = keys.trim().split(/\s+/).filter(Boolean);
  if (combos.length === 0) throw new Error("No keys given");
  const events: InputEvent[] = [];
  for (const combo of combos) {
    const names = combo === "+" ? ["+"] : combo.split("+").filter(Boolean);
    const syms = names.map(keysymOf);
    for (const sym of syms) events.push(key(sym, true));
    for (const sym of [...syms].reverse()) events.push(key(sym, false));
  }
  return events;
}

export function typeEvents(text: string): InputEvent[] {
  const events: InputEvent[] = [];
  for (const char of text) {
    if (char === "\r") continue;
    const sym = charKeysym(char);
    events.push(key(sym, true), key(sym, false));
  }
  return events;
}

const mouse = (x: number, y: number, mask: number): InputEvent => ({
  opcode: "mouse",
  args: [String(x), String(y), String(mask)],
});

export function clickEvents(
  x: number,
  y: number,
  button: string,
  clicks: number,
): InputEvent[] {
  const mask = BUTTON_MASK[button];
  if (mask === undefined) throw new Error(`Unknown button ${button}`);
  const events = [mouse(x, y, 0)];
  if (mask === 0) return events;
  for (let i = 0; i < clicks; i++) {
    events.push(mouse(x, y, mask), mouse(x, y, 0));
  }
  return events;
}

/** Negative amounts scroll up, positive down, one wheel step each. */
export function scrollEvents(
  x: number,
  y: number,
  amount: number,
): InputEvent[] {
  const mask = amount < 0 ? SCROLL_UP : SCROLL_DOWN;
  const events = [mouse(x, y, 0)];
  for (let i = 0; i < Math.abs(Math.trunc(amount)); i++) {
    events.push(mouse(x, y, mask), mouse(x, y, 0));
  }
  return events;
}

/** Maps a point in a scaled screenshot back to the desktop's pixels. */
export function toDesktop(
  x: number,
  y: number,
  scale: number,
  width: number,
  height: number,
): { x: number; y: number } {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error("x and y must be numbers");
  }
  const dx = Math.round(x / scale);
  const dy = Math.round(y / scale);
  if (dx < 0 || dy < 0 || dx >= width || dy >= height) {
    throw new Error(
      `x ${x}, y ${y} is outside the last screenshot (${Math.round(width * scale)} x ${Math.round(height * scale)})`,
    );
  }
  return { x: dx, y: dy };
}

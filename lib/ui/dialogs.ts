// lib/ui/dialogs.ts — promise-based replacements for the browser's confirm() and prompt() pop-ups.
//   if (!(await askConfirm("Delete this player?"))) return;
//   const reason = await askText("Reason for rejection", "");   // null when cancelled
// A <DialogHost /> mounted once in the root layout shows them. Without a host (tests, server) they fall back to the browser's own.

export interface DialogRequest { id: number; kind: "confirm" | "text"; message: string; initial: string; resolve: (v: boolean | string | null) => void }
type Listener = (r: DialogRequest | null) => void;

let listener: Listener | null = null;
let nextId = 1;
const queue: DialogRequest[] = [];
let showing: DialogRequest | null = null;

export function registerDialogHost(l: Listener | null): void {
  listener = l;
  if (l) pump();
}
function pump(): void {
  if (!listener || showing) return;
  showing = queue.shift() ?? null;
  listener(showing);
}
/** Called by the host when the person answers. */
export function answerDialog(id: number, value: boolean | string | null): void {
  if (!showing || showing.id !== id) return;
  const r = showing; showing = null;
  r.resolve(value);
  if (listener) listener(null);
  pump();
}

function ask(kind: "confirm" | "text", message: string, initial = ""): Promise<boolean | string | null> {
  if (!listener) {
    if (typeof window === "undefined") return Promise.resolve(kind === "confirm" ? false : null);
    return Promise.resolve(kind === "confirm" ? window.confirm(message) : window.prompt(message, initial));
  }
  return new Promise((resolve) => { queue.push({ id: nextId++, kind, message, initial, resolve }); pump(); });
}

export const askConfirm = (message: string): Promise<boolean> => ask("confirm", String(message)) as Promise<boolean>;
export const askText = (message: string, initial = ""): Promise<string | null> => ask("text", String(message), initial) as Promise<string | null>;

/** Wording that earns the red button. */
export const isDangerous = (message: string): boolean => /delete|remove|permanent|cannot be undone|can't be undone|withdraw|reject|cancel|discard|erase|close/i.test(message);

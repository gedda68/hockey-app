// Fallback for bullets / numbering when the browser's own list command does nothing
// (common with loose text directly in the editor, or a selection that sits between blocks).
import { blocksInRange } from "@/lib/public/indent";

const li = (n: Node | null, root: HTMLElement) => {
  const el = n ? (n.nodeType === 1 ? (n as Element) : n.parentElement) : null;
  const found = el?.closest("li");
  return found && root.contains(found) ? found : null;
};

/** True when the caret is inside a list of the wanted kind. */
export const inListOfKind = (node: Node | null, root: HTMLElement, ordered: boolean) =>
  li(node, root)?.parentElement?.tagName === (ordered ? "OL" : "UL");

/** Turn the selected paragraphs (or loose text) into a list. Returns true if it changed anything. */
export function makeList(range: Range, root: HTMLElement, ordered: boolean): boolean {
  const list = document.createElement(ordered ? "ol" : "ul");
  const blocks = blocksInRange(range, root);
  if (blocks.length) {
    blocks[0].before(list);
    for (const b of blocks) {
      const item = document.createElement("li");
      while (b.firstChild) item.appendChild(b.firstChild);
      list.appendChild(item);
      b.remove();
    }
    return true;
  }
  if (!root.contains(range.commonAncestorContainer)) return false;
  const item = document.createElement("li");
  if (range.collapsed) {
    // Loose text: take the whole line (up to the neighbouring blocks) into one item.
    let start: Node = range.startContainer;
    while (start.parentNode && start.parentNode !== root) start = start.parentNode;
    if (start === root) { item.appendChild(document.createElement("br")); root.appendChild(list); list.appendChild(item); return true; }
    const run: Node[] = [start];
    for (let p = start.previousSibling; p && !(p.nodeType === 1 && /^(P|DIV|H\d|UL|OL|TABLE|BLOCKQUOTE)$/.test((p as Element).tagName)) && p.nodeName !== "BR"; p = p.previousSibling) run.unshift(p);
    for (let n = start.nextSibling; n && !(n.nodeType === 1 && /^(P|DIV|H\d|UL|OL|TABLE|BLOCKQUOTE)$/.test((n as Element).tagName)) && n.nodeName !== "BR"; n = n.nextSibling) run.push(n);
    run[0].parentNode!.insertBefore(list, run[0]);
    run.forEach((n) => item.appendChild(n));
  } else {
    item.appendChild(range.extractContents());
    range.insertNode(list);
  }
  list.appendChild(item);
  return true;
}

// Indenting paragraphs and headings in the page editor (list items use the browser's own nesting, which makes sub-lists).

export const INDENT_STEP = 32; // px per level
export const MAX_INDENT = 8;
const BLOCKS = "p,div,h1,h2,h3,h4,blockquote,pre";

export const indentLevel = (el: HTMLElement) => Math.min(MAX_INDENT, Math.max(0, Math.round((parseFloat(el.style.marginLeft) || 0) / INDENT_STEP)));

/** Move a block one step right (+1) or left (-1). Returns the new level. */
export function indentBlock(el: HTMLElement, delta: 1 | -1): number {
  const level = Math.min(MAX_INDENT, Math.max(0, indentLevel(el) + delta));
  if (level === 0) { el.style.removeProperty("margin-left"); if (!el.getAttribute("style")) el.removeAttribute("style"); }
  else el.style.marginLeft = `${level * INDENT_STEP}px`;
  return level;
}

/** Paragraph-like blocks a selection touches (outside lists and tables), within `root`. */
export function blocksInRange(range: Range, root: HTMLElement): HTMLElement[] {
  const hit = Array.from(root.querySelectorAll<HTMLElement>(BLOCKS)).filter((b) => range.intersectsNode(b) && !b.closest("li,td,th") && !b.querySelector(BLOCKS));
  if (hit.length) return hit;
  // Plain text sitting directly in the editor: the block is the editor's own paragraph, which we cannot indent.
  return [];
}

export const inListItem = (node: Node | null, root: HTMLElement): boolean => {
  const el = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null;
  const li = el?.closest("li");
  return !!li && root.contains(li);
};

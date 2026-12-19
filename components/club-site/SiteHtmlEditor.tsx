"use client";

// Rich-text editor for club website pages: headings, bold/italic/underline, lists, alignment, colour, links, tables,
// images (uploaded) and documents (uploaded, inserted as download links). The server sanitises whatever is saved.

import { askText } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { mapHtml } from "@/lib/public/mapEmbed";
import { videoHtml } from "@/lib/public/videoEmbed";
import { LIST_STYLE, TABLE_STYLE } from "@/components/clubs/ClubRichText";
import { inListOfKind, makeList } from "@/lib/public/listOps";
import { blocksInRange, indentBlock, inListItem } from "@/lib/public/indent";
import { FONT_FAMILIES, FONT_SIZES, PALETTE, cleanColor, WEB_FONTS_URL, applyTextStyle, describeText, pillHtml, readableOn, styleCells, type TextStyle } from "@/lib/public/textStyle";
import { cellsFor, cellsInRange, colourList, type CellScope } from "@/lib/public/tableOps";
import { tableFromClipboard } from "@/lib/public/pasteTable";
import { mergeColumn, mergeDown, mergeRight, mergeRow, unmerge } from "@/lib/public/tableOps";
import { addColumn, addRow, buildTable, cellOf, deleteColumn, deleteRow, hasHeader, hasSubHeader, neighbourCell, toggleHeader, toggleSubHeader } from "@/lib/public/tableOps";
import { LINK_TYPES, cleanLinkUrl, linkHtml, linkTypeOf, withLinkType, type LinkTypeId } from "@/lib/public/linkHtml";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, FileUp, Film, ImagePlus, IndentDecrease, IndentIncrease, Italic, Link2, List, MapPin, ListOrdered, Minus, Redo2,
  RemoveFormatting, Strikethrough, Table, Underline, Undo2,
} from "lucide-react";

type Props = {
  value: string;
  onChange: (html: string) => void;
  /** Upload folder for pasted/inserted images, e.g. `clubs/{id}/site` or `associations/{id}`. Undefined: images disabled. */
  imageCategory?: string;
  minHeight?: number;
};

const btn = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-slate-700 hover:bg-slate-200 disabled:opacity-40";

/** Colour choices: a row of swatches plus a custom colour. Clicking never steals the cursor from the text. */
function Swatches({ label, value, onPick, onClear }: { label: string; value?: string | null; onPick: (c: string) => void; onClear?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      <span className="mr-1 text-xs font-bold text-slate-600">{label}</span>
      {PALETTE.map((c) => (
        <button key={c} type="button" title={c} aria-label={`${label} ${c}`} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c)}
          className={"h-6 w-6 rounded-full ring-1 ring-slate-300 " + (cleanColor(value) === c ? "outline outline-2 outline-offset-1 outline-slate-900" : "")} style={{ backgroundColor: c }} />
      ))}
      <label title="Custom colour" className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,aqua,blue,magenta,red)] ring-1 ring-slate-300">
        <input type="color" aria-label={`${label}: custom colour`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={cleanColor(value) ?? "#000000"} onChange={(e) => onPick(e.target.value)} />
      </label>
      {onClear && <button type="button" className="ml-1 rounded-lg px-2 py-1 text-xs font-bold ring-1 ring-slate-300 hover:bg-slate-100" onMouseDown={(e) => e.preventDefault()} onClick={onClear}>None</button>}
    </div>
  );
}

export default function SiteHtmlEditor({ value, onChange, imageCategory, minHeight = 320 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [inTable, setInTable] = useState<{ header: boolean; sub: boolean } | null>(null);
  const [fmt, setFmt] = useState<{ family: string; size: number }>({ family: "", size: 0 }); // what the selected text looks like now
  const [panel, setPanel] = useState<"" | "colour" | "pill">("");
  const [pill, setPill] = useState({ text: "", bg: "#dbeafe", fg: "#1e3a8a" });
  // Cells picked with Select cell/row/column/table: colours, fonts and sizes apply to these until the user clicks into the text.
  const picked = useRef<HTMLTableCellElement[]>([]);
  const [pickedInfo, setPickedInfo] = useState<{ scope: CellScope; n: number } | null>(null);
  const [tdlg, setTdlg] = useState<{ rows: number; cols: number; header: boolean } | null>(null);

  // Load the starting HTML once per page being edited (the parent remounts the editor with a key).
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = value || "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = useCallback(() => { if (ref.current) onChange(ref.current.innerHTML.replace(/ data-picked="1"/g, "")); }, [onChange]);
  const clearPicked = () => { for (const c of picked.current) c.removeAttribute("data-picked"); picked.current = []; setPickedInfo(null); };

  const remember = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) {
      saved.current = sel.getRangeAt(0).cloneRange();
      const n = sel.anchorNode;
      const el = n ? (n.nodeType === 1 ? (n as Element) : n.parentElement) : null;
      if (el && ref.current?.contains(el)) setFmt(describeText(el));
      const c = cellOf(sel.anchorNode);
      setInTable(c && ref.current?.contains(c) ? { header: hasHeader(c.closest("table") as HTMLTableElement), sub: hasSubHeader(c.closest("table") as HTMLTableElement) } : null);
    }
  };
  // Remember the selection whenever it changes inside the editor (including drags that end outside it), so a font, size
  // or colour choice always applies to the words that are highlighted.
  useEffect(() => {
    const onChange = () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode) && ref.current.contains(sel.focusNode)) remember();
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, []);

  const restore = () => {
    ref.current?.focus();
    const sel = window.getSelection();
    if (sel && saved.current) { sel.removeAllRanges(); sel.addRange(saved.current); }
  };
  const exec = (cmd: string, arg?: string) => { restore(); document.execCommand("styleWithCSS", false, "true"); document.execCommand(cmd, false, arg); emit(); remember(); };

  const upload = async (file: File, kind: "image" | "document") => {
    if (kind === "image" && !imageCategory) { toast.error("Choose the club or association first, then add images."); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (kind === "image" && imageCategory) fd.append("category", imageCategory);
      const res = await fetch(kind === "image" ? "/api/admin/upload/image" : "/api/admin/upload/document", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || "Upload failed");
      const name = String(file.name).replace(/[<>&"]/g, "");
      if (kind === "image") exec("insertHTML", `<img src="${data.url}" alt="${name}" style="max-width:100%">`);
      else exec("insertHTML", `<a href="${data.url}" target="_blank" rel="noopener noreferrer" download>${name}</a>&nbsp;`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  // Link dialog: display text, address and "open in a new page". Editing an existing link changes it in place.
  const [dlg, setDlg] = useState<{ text: string; url: string; newPage: boolean; el: HTMLAnchorElement | null } | null>(null);
  const link = () => {
    remember();
    const range = saved.current;
    const node = range?.startContainer ?? null;
    const el = (node && (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest("a")) as HTMLAnchorElement | null;
    const inEditor = el && ref.current?.contains(el) ? el : null;
    setDlg(inEditor
      ? { text: inEditor.textContent ?? "", url: inEditor.getAttribute("href") ?? "", newPage: inEditor.getAttribute("target") === "_blank", el: inEditor }
      : { text: range?.toString() ?? "", url: "https://", newPage: false, el: null });
  };
  const applyLink = () => {
    if (!dlg) return;
    const html = linkHtml(dlg);
    if (!html || !cleanLinkUrl(dlg.url)) { toast.error("Links must start with https://, http://, mailto: or tel:"); return; }
    if (dlg.el) {
      const a = dlg.el;
      a.setAttribute("href", cleanLinkUrl(dlg.url)!);
      a.textContent = dlg.text.trim() || cleanLinkUrl(dlg.url)!;
      if (dlg.newPage) { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener noreferrer"); } else { a.removeAttribute("target"); a.removeAttribute("rel"); }
      emit();
    } else exec("insertHTML", html + "&nbsp;");
    setDlg(null);
  };
  const removeLink = () => {
    if (!dlg?.el) return;
    dlg.el.replaceWith(document.createTextNode(dlg.el.textContent ?? ""));
    emit(); setDlg(null);
  };
  const video = async () => {
    const url = (await askText("Video address: a YouTube or Vimeo link, or a direct https link to an .mp4/.webm file"));
    if (!url) return;
    const html = videoHtml(url);
    if (html) exec("insertHTML", html); else toast.error("Use an https YouTube or Vimeo link, or a direct .mp4/.webm link");
  };
  const map = async () => {
    const a = (await askText("Address or place name (e.g. Commercial Hockey Club, Brisbane), or paste a Google Maps link / embed code"));
    if (!a) return;
    const html = mapHtml(a);
    if (html) exec("insertHTML", html); else toast.error("Type an address or place name, or paste a Google Maps link");
  };
  // Font, size and colour style the selected text in place (only values from our allow-list) and leave it selected.
  const applyText = (s: TextStyle) => {
    if (picked.current.length) { styleCells(picked.current, s); emit(); return; }
    restore();
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) { toast.error("Select some text first (or pick a row, column or table)"); return; }
    const again = applyTextStyle(sel.getRangeAt(0), s);
    if (!again) return;
    // Keep the same words selected so font, size and colour can be changed one after another.
    sel.removeAllRanges();
    sel.addRange(again);
    saved.current = again.cloneRange();
    emit();
    remember(); // refresh the font and size boxes for the selection
  };
  // Bullets / numbering: use the browser command, and build the list ourselves if it did nothing.
  const toggleList = (ordered: boolean) => {
    restore();
    const root = ref.current;
    const sel = window.getSelection();
    if (!root || !sel || !sel.rangeCount) { toast.error("Click in the text first"); return; }
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(ordered ? "insertOrderedList" : "insertUnorderedList", false);
    const s2 = window.getSelection();
    const nowIn = s2 && s2.rangeCount && inListOfKind(s2.anchorNode, root, ordered);
    const wasIn = saved.current && inListOfKind(saved.current.startContainer, root, ordered);
    if (!nowIn && !wasIn && s2 && s2.rangeCount) makeList(s2.getRangeAt(0), root, ordered);
    emit(); remember();
  };
  // Indent / outdent: list items nest into sub-lists (browser behaviour); paragraphs and headings move in 32px steps.
  const indent = (delta: 1 | -1) => {
    restore();
    const sel = window.getSelection();
    const root = ref.current;
    if (!sel || !sel.rangeCount || !root) return;
    if (inListItem(sel.anchorNode, root)) { exec(delta > 0 ? "indent" : "outdent"); return; }
    const blocks = blocksInRange(sel.getRangeAt(0), root);
    if (!blocks.length) { toast.error("Click in a paragraph, heading or list item to indent it"); return; }
    for (const b of blocks) indentBlock(b, delta);
    emit();
  };
  // Move between table cells: Tab / Shift+Tab always; arrow keys when the caret is at the edge of the cell's text.
  const goTo = (cell: HTMLTableCellElement, mode: "all" | "start" | "end") => {
    const r = document.createRange();
    r.selectNodeContents(cell);
    if (mode !== "all") r.collapse(mode === "start");
    const sel = window.getSelection();
    sel?.removeAllRanges(); sel?.addRange(r);
    saved.current = r.cloneRange();
    cell.scrollIntoView({ block: "nearest" });
    remember();
  };
  const cellKey = (e: React.KeyboardEvent, here: HTMLTableCellElement, sel: Selection | null): boolean => {
    const k = e.key;
    if (k === "Tab") {
      e.preventDefault();
      let to = neighbourCell(here, e.shiftKey ? "prev" : "next");
      if (!to && !e.shiftKey) { addRow(here, "below"); emit(); to = neighbourCell(here, "next"); }
      if (to) goTo(to, "all");
      return true;
    }
    if (e.shiftKey || !sel || !sel.rangeCount || !sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    const edge = (which: "start" | "end") => {
      const r = document.createRange();
      r.selectNodeContents(here);
      if (which === "start") r.setEnd(range.startContainer, range.startOffset); else r.setStart(range.endContainer, range.endOffset);
      return !r.toString() && !r.cloneContents().querySelector("img,iframe,video,br");
    };
    // Up / Down: only when the caret is on the first / last line of the cell.
    const line = () => {
      const rects = range.getClientRects();
      const rect = rects[0] ?? range.startContainer.parentElement?.getBoundingClientRect();
      const box = here.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(here).lineHeight) || 20;
      return rect ? { first: rect.top - box.top < lh + 12, last: box.bottom - rect.bottom < lh + 12 } : { first: true, last: true };
    };
    const move = (dir: "up" | "down" | "left" | "right", mode: "start" | "end") => {
      const to = neighbourCell(here, dir);
      if (!to) return false;
      e.preventDefault(); goTo(to, mode); return true;
    };
    if (k === "ArrowLeft" && edge("start")) return move("left", "end");
    if (k === "ArrowRight" && edge("end")) return move("right", "start");
    if (k === "ArrowUp" && line().first) return move("up", "start");
    if (k === "ArrowDown" && line().last) return move("down", "start");
    return false;
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const sel = window.getSelection();
    const here = cellOf(sel?.anchorNode ?? null);
    if (here && ref.current?.contains(here)) { if (cellKey(e, here, sel)) return; }
    if (e.key !== "Tab") return;
    if (here) { e.preventDefault(); return; }
    e.preventDefault();
    indent(e.shiftKey ? -1 : 1);
  };
  const openPill = () => { remember(); setPill((p) => ({ ...p, text: saved.current?.toString() || p.text })); setPanel("pill"); };
  const insertPill = () => {
    const html = pillHtml(pill.text, pill.bg, pill.fg);
    if (!html) { toast.error("Type the pill text and choose its colours"); return; }
    exec("insertHTML", html);
    setPanel("");
  };
  const pickCells = (scope: CellScope) => tableAct((cell) => {
    clearPicked();
    const cells = cellsFor(cell, scope);
    for (const c of cells) c.setAttribute("data-picked", "1");
    picked.current = cells;
    setPickedInfo({ scope, n: cells.length });
  });
  // Colours go to the picked cells, else to every cell a drag-selection touches, else to the cell the cursor is in.
  const colourTable = (c: { background?: string | null; text?: string | null }) => tableAct((cell) => {
    const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
    const dragged = range && !range.collapsed ? cellsInRange(range, cell.closest("table") as HTMLTableElement) : [];
    colourList(picked.current.length ? picked.current : dragged.length > 1 ? dragged : [cell], c);
  });
  // Pasting a table from Excel, Google Sheets, Word or Google Docs makes a clean table instead of messy formatting.
  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const html = tableFromClipboard(e.clipboardData.getData("text/html"), e.clipboardData.getData("text/plain"));
    if (!html) return;
    e.preventDefault();
    const sel = window.getSelection();
    if (cellOf(sel?.anchorNode ?? null)) { exec("insertText", e.clipboardData.getData("text/plain")); return; } // no table inside a table cell
    exec("insertHTML", html);
    toast.success("Table pasted. Use the Table tools to add a header row or colours.");
  };
  const table = () => { remember(); setTdlg({ rows: 3, cols: 3, header: true }); };
  const insertTable = () => { if (tdlg) { exec("insertHTML", buildTable(tdlg.rows, tdlg.cols, tdlg.header)); setTdlg(null); } };
  // Act on the table the cursor is in, then tell the page about the change.
  const tableAct = (fn: (cell: HTMLTableCellElement) => void) => {
    restore();
    const sel = window.getSelection();
    const cell = cellOf(sel?.anchorNode ?? null);
    if (!cell || !ref.current?.contains(cell)) return;
    fn(cell);
    emit();
    const still = cellOf(sel?.anchorNode ?? null);
    setInTable(still && ref.current?.contains(still) ? { header: hasHeader(still.closest("table") as HTMLTableElement), sub: hasSubHeader(still.closest("table") as HTMLTableElement) } : null);
  };

  const B = ({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) => (
    <button type="button" title={title} aria-label={title} className={btn} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
  );

  return (
    <div className="rounded-2xl border border-slate-300 bg-white">
      <link rel="stylesheet" href={WEB_FONTS_URL} precedence="default" />
      {/* Toolbar and its panels stay in view while scrolling a long page */}
      <div className="sticky top-[var(--admin-header-h,4rem)] z-30 max-h-[70vh] overflow-y-auto rounded-t-2xl bg-white shadow-sm" data-testid="editor-sticky-bar">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 p-1.5" role="toolbar" aria-label="Formatting">
        <select
          aria-label="Text style" className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold"
          defaultValue="P" onMouseDown={() => remember()} onChange={(e) => { exec("formatBlock", e.target.value); e.target.value = "P"; }}
        >
          <option value="P">Paragraph</option><option value="H2">Heading</option><option value="H3">Sub-heading</option><option value="BLOCKQUOTE">Quote</option>
        </select>
        <select aria-label="Font" title="Font of the selected text" className="h-8 max-w-[8.5rem] rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold" value={fmt.family} onMouseDown={() => remember()}
          onChange={(e) => { if (e.target.value) applyText({ fontFamily: e.target.value }); }}>
          <option value="">Default font</option>
          {FONT_FAMILIES.filter((f) => f.value).map((f) => <option key={f.label} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>)}
        </select>
        <select aria-label="Size" title="Size of the selected text" className="h-8 w-[4.5rem] rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold" value={fmt.size || ""} onMouseDown={() => remember()}
          onChange={(e) => { const v = Number(e.target.value); if (v) applyText({ fontSize: v }); }}>
          {fmt.size && !(FONT_SIZES as readonly number[]).includes(fmt.size) ? <option value={fmt.size}>{fmt.size}</option> : null}
          {!fmt.size && <option value="">Size</option>}
          {FONT_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <B title="Bold" onClick={() => exec("bold")}><Bold size={15} /></B>
        <B title="Italic" onClick={() => exec("italic")}><Italic size={15} /></B>
        <B title="Underline" onClick={() => exec("underline")}><Underline size={15} /></B>
        <B title="Strikethrough" onClick={() => exec("strikeThrough")}><Strikethrough size={15} /></B>
        <B title="Text colour" onClick={() => { remember(); setPanel(panel === "colour" ? "" : "colour"); }}><span className="text-xs font-black underline decoration-red-500 decoration-2">A</span></B>
        <B title="Pill: a small rounded label with its own colours" onClick={openPill}><span className="rounded-full bg-slate-200 px-1.5 text-[10px] font-black">Pill</span></B>
        <span className="mx-1 h-5 w-px bg-slate-300" />
        <B title="Bulleted list" onClick={() => toggleList(false)}><List size={15} /></B>
        <B title="Numbered list" onClick={() => toggleList(true)}><ListOrdered size={15} /></B>
        <B title="Outdent (Shift+Tab): move left or out of a sub-list" onClick={() => indent(-1)}><IndentDecrease size={15} /></B>
        <B title="Indent (Tab): move right, or make a sub-list" onClick={() => indent(1)}><IndentIncrease size={15} /></B>
        <B title="Align left" onClick={() => exec("justifyLeft")}><AlignLeft size={15} /></B>
        <B title="Centre" onClick={() => exec("justifyCenter")}><AlignCenter size={15} /></B>
        <B title="Align right" onClick={() => exec("justifyRight")}><AlignRight size={15} /></B>
        <span className="mx-1 h-5 w-px bg-slate-300" />
        <B title="Link (display text, address, open in a new page)" onClick={link}><Link2 size={15} /></B>
        <B title="Insert image" onClick={() => { remember(); imageInput.current?.click(); }}><ImagePlus size={15} /></B>
        <B title="Insert a map (type an address)" onClick={() => { remember(); map(); }}><MapPin size={15} /></B>
        <B title="Insert video (YouTube, Vimeo or .mp4 link)" onClick={() => { remember(); video(); }}><Film size={15} /></B>
        <B title="Attach document (PDF, Word, Excel…)" onClick={() => { remember(); docInput.current?.click(); }}><FileUp size={15} /></B>
        <B title="Table" onClick={table}><Table size={15} /></B>
        <B title="Divider line" onClick={() => exec("insertHorizontalRule")}><Minus size={15} /></B>
        <B title="Clear formatting" onClick={() => exec("removeFormat")}><RemoveFormatting size={15} /></B>
        <span className="mx-1 h-5 w-px bg-slate-300" />
        <B title="Undo" onClick={() => exec("undo")}><Undo2 size={15} /></B>
        <B title="Redo" onClick={() => exec("redo")}><Redo2 size={15} /></B>
        {busy && <span className="ml-2 text-xs font-bold text-slate-500">Uploading…</span>}
        <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f, "image"); }} />
        <input ref={docInput} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f, "document"); }} />
      </div>
      {panel === "colour" && (
        <div className="space-y-2 border-b border-slate-200 bg-sky-50 p-3" role="group" aria-label="Text colour">
          <Swatches label="Text colour" onPick={(c) => applyText({ color: c })} />
          <p className="text-xs text-slate-500">Select the words first, then choose a colour.</p>
        </div>
      )}
      {panel === "pill" && (
        <div className="space-y-2 border-b border-slate-200 bg-sky-50 p-3" role="group" aria-label="Pill">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-bold text-slate-600">Pill text<input autoFocus className="mt-1 block w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" placeholder="e.g. New, Seniors, Sold out" value={pill.text} onChange={(e) => setPill({ ...pill, text: e.target.value })} /></label>
            <span className="rounded-full px-3 py-0.5 text-sm font-semibold" style={{ backgroundColor: pill.bg, color: pill.fg }}>{pill.text || "Preview"}</span>
          </div>
          <Swatches label="Background" value={pill.bg} onPick={(c) => setPill({ ...pill, bg: c, fg: readableOn(c) })} />
          <Swatches label="Text" value={pill.fg} onPick={(c) => setPill({ ...pill, fg: c })} />
          <div className="flex gap-2">
            <button type="button" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-black uppercase text-white" onClick={insertPill}>Insert pill</button>
            <button type="button" className="rounded-lg px-4 py-2 text-xs font-bold ring-1 ring-slate-300" onClick={() => setPanel("")}>Cancel</button>
          </div>
        </div>
      )}
      {tdlg && (
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 bg-sky-50 p-3 text-sm" role="group" aria-label="Insert table">
          <label className="text-xs font-bold text-slate-600">Rows<input type="number" min={1} max={30} className="mt-1 block w-20 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" value={tdlg.rows} onChange={(e) => setTdlg({ ...tdlg, rows: Number(e.target.value) })} /></label>
          <label className="text-xs font-bold text-slate-600">Columns<input type="number" min={1} max={12} className="mt-1 block w-20 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" value={tdlg.cols} onChange={(e) => setTdlg({ ...tdlg, cols: Number(e.target.value) })} /></label>
          <label className="flex items-center gap-2 pb-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={tdlg.header} onChange={(e) => setTdlg({ ...tdlg, header: e.target.checked })} /> Header row</label>
          <button type="button" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-black uppercase text-white" onClick={insertTable}>Insert table</button>
          <button type="button" className="rounded-lg px-4 py-2 text-xs font-bold ring-1 ring-slate-300" onClick={() => setTdlg(null)}>Cancel</button>
        </div>
      )}
      {inTable && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs" role="toolbar" aria-label="Table tools">
          <span className="mr-1 font-black uppercase tracking-wide text-slate-500">Table</span>
          {([
            ["Merge right", () => tableAct((c) => { if (!mergeRight(c)) toast.error("Can’t merge: the cell to the right isn’t the same height"); })],
            ["Merge down", () => tableAct((c) => { if (!mergeDown(c)) toast.error("Can’t merge: the cell below isn’t the same width"); })],
            ["Merge row", () => tableAct((c) => { if (!mergeRow(c)) toast.error("Nothing to merge in this row"); })],
            ["Merge column", () => tableAct((c) => { if (!mergeColumn(c)) toast.error("Nothing to merge in this column"); })],
            ["Unmerge", () => tableAct((c) => { if (!unmerge(c)) toast.error("This cell isn’t merged"); })],
            ["+ Row above", () => tableAct((c) => addRow(c, "above"))],
            ["+ Row below", () => tableAct((c) => addRow(c, "below"))],
            ["+ Column left", () => tableAct((c) => addColumn(c, "left"))],
            ["+ Column right", () => tableAct((c) => addColumn(c, "right"))],
            [inTable.header ? "Header row: on" : "Header row: off", () => tableAct((c) => toggleHeader(c.closest("table") as HTMLTableElement))],
            [inTable.sub ? "Sub-header row: on" : "Sub-header row: off", () => tableAct((c) => { if (!toggleSubHeader(c.closest("table") as HTMLTableElement)) toast.error("Turn on the header row first (the sub-header is the row under it)"); })],
          ] as [string, () => void][]).map(([label, fn]) => (
            <button key={label} type="button" className="rounded-lg bg-white px-2.5 py-1.5 font-bold ring-1 ring-slate-300 hover:bg-slate-100" onMouseDown={(e) => e.preventDefault()} onClick={() => { clearPicked(); fn(); }}>{label}</button>
          ))}
          <button type="button" className="rounded-lg bg-white px-2.5 py-1.5 font-bold text-rose-600 ring-1 ring-slate-300 hover:bg-rose-50" onMouseDown={(e) => e.preventDefault()} onClick={() => { clearPicked(); tableAct((c) => deleteRow(c)); }}>Delete row</button>
          <button type="button" className="rounded-lg bg-white px-2.5 py-1.5 font-bold text-rose-600 ring-1 ring-slate-300 hover:bg-rose-50" onMouseDown={(e) => e.preventDefault()} onClick={() => { clearPicked(); tableAct((c) => deleteColumn(c)); }}>Delete column</button>
          <button type="button" className="rounded-lg bg-white px-2.5 py-1.5 font-bold text-rose-600 ring-1 ring-slate-300 hover:bg-rose-50" onMouseDown={(e) => e.preventDefault()} onClick={() => { clearPicked(); tableAct((c) => (c.closest("table") as HTMLTableElement).remove()); }}>Delete table</button>
          <div className="mt-1 flex w-full flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 pt-2">
            <span className="flex flex-wrap items-center gap-1">
              <span className="font-bold text-slate-600">Select</span>
              {(["cell", "row", "column", "table"] as CellScope[]).map((sc) => (
                <button key={sc} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickCells(sc)}
                  className={"rounded-lg px-2.5 py-1.5 font-bold ring-1 ring-slate-300 " + (pickedInfo?.scope === sc ? "bg-sky-600 text-white" : "bg-white hover:bg-slate-100")}>{sc}</button>
              ))}
              {pickedInfo && <button type="button" className="rounded-lg px-2 py-1.5 font-bold text-slate-500 hover:bg-slate-100" onMouseDown={(e) => e.preventDefault()} onClick={clearPicked}>Deselect</button>}
            </span>
            <Swatches label="Background" onPick={(c) => colourTable({ background: c, text: readableOn(c) })} onClear={() => colourTable({ background: null, text: null })} />
            <Swatches label="Text" onPick={(c) => colourTable({ text: c })} onClear={() => colourTable({ text: null })} />
            <p className="w-full text-xs text-slate-500">{pickedInfo ? `${pickedInfo.n} cell${pickedInfo.n === 1 ? "" : "s"} selected (${pickedInfo.scope}): colours, font and size apply to them.` : "Select a cell, row, column or table (or drag across cells), then choose colours, font or size. With nothing selected, colours go to the cell the cursor is in."}</p>
          </div>
        </div>
      )}
      {dlg && (
        <div className="space-y-2 border-b border-slate-200 bg-sky-50 p-3 text-sm" role="group" aria-label="Link">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-600">Display text<input autoFocus className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" placeholder="What people click, e.g. Join us" value={dlg.text} onChange={(e) => setDlg({ ...dlg, text: e.target.value })} /></label>
            <label className="text-xs font-bold text-slate-600">Type of link
              <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" value={linkTypeOf(dlg.url)} onChange={(e) => setDlg({ ...dlg, url: withLinkType(dlg.url, e.target.value as LinkTypeId) })}>
                {LINK_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label} — starts with {t.prefix}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600 sm:col-span-2">Link address
              <input className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" placeholder={LINK_TYPES.find((t) => t.id === linkTypeOf(dlg.url))?.example} value={dlg.url} onChange={(e) => setDlg({ ...dlg, url: e.target.value })} />
              <span className="mt-1 block font-normal text-slate-500">e.g. {LINK_TYPES.find((t) => t.id === linkTypeOf(dlg.url))?.example}</span>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={dlg.newPage} onChange={(e) => setDlg({ ...dlg, newPage: e.target.checked })} /> Open in a new page</label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-black uppercase text-white" onClick={applyLink}>{dlg.el ? "Update link" : "Insert link"}</button>
            <button type="button" className="rounded-lg px-4 py-2 text-xs font-bold ring-1 ring-slate-300" onClick={() => setDlg(null)}>Cancel</button>
            {dlg.el && <button type="button" className="rounded-lg px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50" onClick={removeLink}>Remove link</button>}
          </div>
        </div>
      )}
      </div>
      <div
        ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Page content"
        onMouseDown={clearPicked} onKeyDown={onKeyDown} onInput={emit} onPaste={onPaste} onBlur={() => { remember(); emit(); }} onKeyUp={remember} onMouseUp={remember}
        style={{ minHeight }}
        className={"p-4 text-sm leading-relaxed text-slate-800 outline-none [&_[data-picked]]:outline [&_[data-picked]]:outline-2 [&_[data-picked]]:-outline-offset-2 [&_[data-picked]]:outline-sky-500 [&_a]:text-blue-700 [&_a]:underline [&_h2]:my-2 [&_h2]:text-2xl [&_h2]:font-black [&_h3]:my-2 [&_h3]:text-xl [&_h3]:font-bold [&_img]:max-w-full [&_img]:rounded-lg [&_iframe]:aspect-video [&_iframe]:w-full [&_video]:w-full " + LIST_STYLE + " [&_blockquote]:border-l-4 [&_blockquote]:pl-3 [&_blockquote]:italic " + TABLE_STYLE}
      />
    </div>
  );
}

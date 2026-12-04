"use client";

// Rich-text editor for club website pages: headings, bold/italic/underline, lists, alignment, colour, links, tables,
// images (uploaded) and documents (uploaded, inserted as download links). The server sanitises whatever is saved.

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { videoHtml } from "@/lib/public/videoEmbed";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, FileUp, Film, ImagePlus, Italic, Link2, List, ListOrdered, Minus, Redo2,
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

export default function SiteHtmlEditor({ value, onChange, imageCategory, minHeight = 320 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  // Load the starting HTML once per page being edited (the parent remounts the editor with a key).
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = value || "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = useCallback(() => { if (ref.current) onChange(ref.current.innerHTML); }, [onChange]);

  const remember = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) saved.current = sel.getRangeAt(0).cloneRange();
  };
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

  const link = () => {
    const url = window.prompt("Link address (https://… or mailto:…)");
    if (url && /^(https:\/\/|http:\/\/|mailto:|tel:|\/)/i.test(url.trim())) exec("createLink", url.trim());
    else if (url) toast.error("Links must start with https://, mailto: or tel:");
  };
  const video = () => {
    const url = window.prompt("Video address: a YouTube or Vimeo link, or a direct https link to an .mp4/.webm file");
    if (!url) return;
    const html = videoHtml(url);
    if (html) exec("insertHTML", html); else toast.error("Use an https YouTube or Vimeo link, or a direct .mp4/.webm link");
  };
  const table = () => exec("insertHTML", "<table><tbody>" + "<tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>".repeat(3) + "</tbody></table><p></p>");

  const B = ({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) => (
    <button type="button" title={title} aria-label={title} className={btn} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 p-1.5" role="toolbar" aria-label="Formatting">
        <select
          aria-label="Text style" className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold"
          defaultValue="P" onMouseDown={() => remember()} onChange={(e) => { exec("formatBlock", e.target.value); e.target.value = "P"; }}
        >
          <option value="P">Paragraph</option><option value="H2">Heading</option><option value="H3">Sub-heading</option><option value="BLOCKQUOTE">Quote</option>
        </select>
        <B title="Bold" onClick={() => exec("bold")}><Bold size={15} /></B>
        <B title="Italic" onClick={() => exec("italic")}><Italic size={15} /></B>
        <B title="Underline" onClick={() => exec("underline")}><Underline size={15} /></B>
        <B title="Strikethrough" onClick={() => exec("strikeThrough")}><Strikethrough size={15} /></B>
        <label title="Text colour" className={`${btn} cursor-pointer`}>
          <span className="text-xs font-black underline decoration-2">A</span>
          <input type="color" className="sr-only" aria-label="Text colour" onMouseDown={() => remember()} onChange={(e) => exec("foreColor", e.target.value)} />
        </label>
        <span className="mx-1 h-5 w-px bg-slate-300" />
        <B title="Bulleted list" onClick={() => exec("insertUnorderedList")}><List size={15} /></B>
        <B title="Numbered list" onClick={() => exec("insertOrderedList")}><ListOrdered size={15} /></B>
        <B title="Align left" onClick={() => exec("justifyLeft")}><AlignLeft size={15} /></B>
        <B title="Centre" onClick={() => exec("justifyCenter")}><AlignCenter size={15} /></B>
        <B title="Align right" onClick={() => exec("justifyRight")}><AlignRight size={15} /></B>
        <span className="mx-1 h-5 w-px bg-slate-300" />
        <B title="Link" onClick={link}><Link2 size={15} /></B>
        <B title="Insert image" onClick={() => { remember(); imageInput.current?.click(); }}><ImagePlus size={15} /></B>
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
      <div
        ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Page content"
        onInput={emit} onBlur={() => { remember(); emit(); }} onKeyUp={remember} onMouseUp={remember}
        style={{ minHeight }}
        className="p-4 text-sm leading-relaxed text-slate-800 outline-none [&_a]:text-blue-700 [&_a]:underline [&_h2]:my-2 [&_h2]:text-2xl [&_h2]:font-black [&_h3]:my-2 [&_h3]:text-xl [&_h3]:font-bold [&_img]:max-w-full [&_img]:rounded-lg [&_iframe]:aspect-video [&_iframe]:w-full [&_video]:w-full [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:pl-3 [&_blockquote]:italic [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_table]:w-full"
      />
    </div>
  );
}

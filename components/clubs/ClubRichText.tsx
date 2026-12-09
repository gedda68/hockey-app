import { WEB_FONTS_URL, usesWebFonts } from "@/lib/public/textStyle";

// Renders club-written page content. The HTML is sanitised when saved and again by the loaders before it gets here.

/** Bulleted and numbered lists, with different markers at each level (• ◦ ▪ and 1. a. i.). */
export const LIST_STYLE =
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li>ul]:my-1 [&_li>ol]:my-1 " +
  "[&_ul_ul]:list-[circle] [&_ul_ul_ul]:list-[square] [&_ol_ol]:list-[lower-alpha] [&_ol_ol_ol]:list-[lower-roman] [&_ul_ol]:list-decimal [&_ol_ul]:list-disc";

export const TABLE_STYLE =
  // Wide tables scroll sideways inside their own rounded box instead of running off the page; columns keep a readable minimum width.
  "[&_table]:my-3 [&_table]:block [&_table]:w-fit [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:border-separate [&_table]:border-spacing-0 [&_table]:overflow-hidden [&_table]:rounded-xl [&_table]:border [&_table]:border-slate-300 " +
  "[&_td]:min-w-[6rem] [&_th]:min-w-[6rem] [&_td]:border-b [&_td]:border-r [&_td]:border-slate-200 [&_td]:p-2 [&_th]:border-b [&_th]:border-r [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:p-2 [&_th]:text-left [&_th]:font-bold [&_tr:nth-child(2)>th]:bg-slate-50 [&_tr:nth-child(2)>th]:text-[0.9em] [&_tr:nth-child(2)>th]:font-semibold " +
  "[&_tr:last-child>td]:border-b-0 [&_tr>td:last-child]:border-r-0 [&_tr>th:last-child]:border-r-0";
const PROSE =
  "text-sm leading-relaxed text-slate-700 break-words " +
  "[&_h1]:mb-3 [&_h1]:text-3xl [&_h1]:font-black [&_h1]:text-[var(--brand-ink,#06054e)] " +
  "[&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-2xl [&_h2]:font-black [&_h2]:text-[var(--brand-ink,#06054e)] " +
  "[&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-[var(--brand-ink,#06054e)] [&_h4]:mt-3 [&_h4]:font-bold " +
  "[&_p]:my-2 " + LIST_STYLE + " " +
  "[&_a]:font-semibold [&_a]:text-[var(--brand-ink,#06054e)] [&_a]:underline " +
  "[&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-slate-300 [&_blockquote]:pl-4 [&_blockquote]:italic " +
  "[&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-xl " +
  "[&_video]:my-3 [&_video]:w-full [&_video]:rounded-xl [&_iframe]:my-3 [&_iframe]:aspect-video [&_iframe]:h-auto [&_iframe]:w-full [&_iframe]:max-w-full [&_iframe]:rounded-xl " +
  "[&_hr]:my-5 [&_hr]:border-slate-200 " +
  TABLE_STYLE;

export default function ClubRichText({ html, className = "" }: { html: string; className?: string }) {
  if (!html) return null;
  return (
    <>
      {usesWebFonts(html) && <link rel="stylesheet" href={WEB_FONTS_URL} precedence="default" />}
      <div className={`${PROSE} ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}

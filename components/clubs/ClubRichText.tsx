// Renders club-written page content. The HTML is sanitised when saved and again by the loaders before it gets here.

const PROSE =
  "text-sm leading-relaxed text-slate-700 break-words " +
  "[&_h1]:mb-3 [&_h1]:text-3xl [&_h1]:font-black [&_h1]:text-[#06054e] " +
  "[&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-2xl [&_h2]:font-black [&_h2]:text-[#06054e] " +
  "[&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-[#06054e] [&_h4]:mt-3 [&_h4]:font-bold " +
  "[&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 " +
  "[&_a]:font-semibold [&_a]:text-[#06054e] [&_a]:underline " +
  "[&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-slate-300 [&_blockquote]:pl-4 [&_blockquote]:italic " +
  "[&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-xl " +
  "[&_video]:my-3 [&_video]:w-full [&_video]:rounded-xl [&_iframe]:my-3 [&_iframe]:aspect-video [&_iframe]:h-auto [&_iframe]:w-full [&_iframe]:max-w-full [&_iframe]:rounded-xl " +
  "[&_hr]:my-5 [&_hr]:border-slate-200 " +
  "[&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-200 [&_td]:p-2 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:p-2";

export default function ClubRichText({ html, className = "" }: { html: string; className?: string }) {
  if (!html) return null;
  return <div className={`${PROSE} ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

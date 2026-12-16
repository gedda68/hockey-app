import PageBanner from "@/components/clubs/PageBanner";
import HelpCentre from "@/components/help/HelpCentre";

export const metadata = { title: "Help", description: "Short guides for players, parents, coaches, umpires, volunteers and administrators." };

export default function HelpPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <PageBanner title="Help" subtitle="Short, task-based guides for each role. Menu names can differ a little between associations, and you only see what your role allows." />
      <HelpCentre />
    </main>
  );
}

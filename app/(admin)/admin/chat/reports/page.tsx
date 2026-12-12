import ReportsClient from "@/components/chat/ReportsClient";

export const metadata = { title: "Chat reports" };

export default function ChatReportsPage() {
  return (
    <div className="mx-auto max-w-3xl p-3 md:p-6">
      <ReportsClient />
    </div>
  );
}

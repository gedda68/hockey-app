import Link from "next/link";
import ChatClient from "@/components/chat/ChatClient";

export const metadata = { title: "Chat" };

export default function AdminChatPage() {
  return (
    <div className="mx-auto max-w-5xl p-3 md:p-6">
      <div className="mb-2 text-right"><Link href="/admin/chat/reports" className="text-xs font-bold text-slate-600 underline">Reported messages</Link></div>
      <ChatClient />
    </div>
  );
}

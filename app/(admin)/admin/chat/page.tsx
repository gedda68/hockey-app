import ChatClient from "@/components/chat/ChatClient";

export const metadata = { title: "Chat" };

export default function AdminChatPage() {
  return (
    <div className="mx-auto max-w-5xl p-3 md:p-6">
      <ChatClient />
    </div>
  );
}

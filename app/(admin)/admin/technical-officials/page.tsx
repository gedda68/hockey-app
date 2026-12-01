// app/admin/technical-officials/page.tsx
import PeopleList from "@/components/admin/people/PeopleList";

export const metadata = { title: "Technical Officials - Hockey Management" };

export default function Page() {
  return <PeopleList kind="technical-officials" />;
}

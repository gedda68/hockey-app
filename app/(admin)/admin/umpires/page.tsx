// app/admin/umpires/page.tsx
import PeopleList from "@/components/admin/people/PeopleList";

export const metadata = { title: "Umpires - Hockey Management" };

export default function Page() {
  return <PeopleList kind="umpires" />;
}

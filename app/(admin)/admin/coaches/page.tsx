// app/admin/coaches/page.tsx
import PeopleList from "@/components/admin/people/PeopleList";

export const metadata = { title: "Coaches - Hockey Management" };

export default function Page() {
  return <PeopleList kind="coaches" />;
}

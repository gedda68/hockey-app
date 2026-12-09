// app/admin/components/AdminHeader.tsx


import BackLink from "@/components/ui/BackLink";
export default function AdminHeader() {
  return (
    <div className="bg-[var(--brand-frame,#06054e)] text-white">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-black uppercase">Admin Panel</h1>
            <p className="text-sm text-slate-300 mt-1">
              Representatives Team Management
            </p>
          </div>
          <BackLink href="/">Back</BackLink>
        </div>
      </div>
    </div>
  );
}

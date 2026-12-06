import { Nav } from "@/components/admin/Navbar";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Nav />
      {children}
    </div>
  );
}
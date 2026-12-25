import { Nav } from "@/components/admin/Navbar";

// The global html/body rule stops the page from scrolling by itself, so this div is the scroll container.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-dvh overflow-y-auto overscroll-contain bg-slate-50 text-slate-900">
      <Nav />
      {children}
    </div>
  );
}
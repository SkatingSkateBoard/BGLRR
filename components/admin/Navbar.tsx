"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/actions/auth";

const links = [
  { href: "/admin", label: "Dashboard", active: (p: string) => p === "/admin" },
  { href: "/admin/create", label: "Add account", active: (p: string) => p.startsWith("/admin/create") },
  { href: "/admin/accounts", label: "Edit accounts", active: (p: string) => p.startsWith("/admin/accounts") },
];

export function Nav() {
  const pathname = usePathname();

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
        <nav className="flex flex-wrap gap-1">
          {links.map((link) => {
            const isActive = link.active(pathname);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <button
          onClick={() => logout("admin")}
          className="rounded-lg px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50"
        >
          Log out
        </button>
      </div>
    </header>
  );
}
import Link from "next/link";

const addOptions = [
  {
    href: "/admin/create",
    title: "Add an operator",
    description: "Create a login for someone who handles incoming reports.",
  },
  {
    href: "/admin/create",
    title: "Add a responder",
    description: "Create a login and profile for someone who gets dispatched.",
  },
];

const editOptions = [
  {
    href: "/admin/accounts?role=responder",
    title: "Edit responders",
    description: "Update names, branch, or email, and reset passwords.",
  },
  {
    href: "/admin/accounts?role=operator",
    title: "Edit operators",
    description: "Update names or email, and reset passwords.",
  },
];

function OptionCard({ href, title, description }: { href: string; title: string; description: string }) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-6 transition hover:border-slate-400 hover:shadow-sm"
    >
      <h3 className="font-semibold">{title}</h3>
      <p className="text-sm leading-relaxed text-slate-500">{description}</p>
      <span className="mt-2 text-sm font-medium text-slate-900">Continue →</span>
    </Link>
  );
}

export default function AdminDashboard() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">Add new accounts or edit existing ones.</p>
      </div>

      <section className="flex flex-col gap-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Add</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {addOptions.map((o) => (
            <OptionCard key={o.title} {...o} />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Edit</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {editOptions.map((o) => (
            <OptionCard key={o.title} {...o} />
          ))}
        </div>
      </section>
    </main>
  );
}
import Link from "next/link";
import { signOut } from "@/app/login/actions";

const NAV = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/new", label: "New project" },
  { href: "/dashboard/settings", label: "Settings" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-white/10 bg-navy-900/80 px-4 py-4 backdrop-blur md:sticky md:top-0 md:h-screen md:w-60 md:border-b-0 md:border-r md:px-5 md:py-6">
        <div className="flex items-center justify-between md:block">
          <Link href="/dashboard" className="text-lg font-semibold tracking-tight">
            <span className="gradient-text">ClipsXlove AI</span>
          </Link>
          <form action={signOut} className="md:hidden">
            <button type="submit" className="text-sm text-slate-400 hover:text-white">Sign out</button>
          </form>
        </div>
        <nav aria-label="Dashboard" className="mt-4 flex gap-2 overflow-x-auto md:mt-8 md:flex-col">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="whitespace-nowrap rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <form action={signOut} className="mt-auto hidden md:block md:pt-8">
          <button type="submit" className="w-full rounded-lg px-3 py-2 text-left text-sm text-slate-400 transition hover:bg-white/5 hover:text-white">
            Sign out
          </button>
        </form>
      </aside>
      <div className="min-w-0 flex-1 px-4 py-8 md:px-10 md:py-10">{children}</div>
    </div>
  );
}

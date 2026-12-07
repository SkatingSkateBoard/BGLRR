'use client';

import dynamic from 'next/dynamic';

// Rendered only in the browser, so the Worker doesn't spend CPU on it per request.
const DashboardSideBar = dynamic(
  () =>
    import('@/components/operator-comps/dashboard-components/DashboardSideBar').then(
      (m) => m.DashboardSideBar
    ),
  {
    ssr: false,
    loading: () => <div className="h-screen w-full bg-white" />,
  }
);

export default function DashboardPage() {
  return (
    <div className="relative h-screen w-full bg-white flex flex-row">
      <DashboardSideBar />
    </div>
  );
}
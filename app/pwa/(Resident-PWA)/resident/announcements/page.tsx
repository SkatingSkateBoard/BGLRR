import { ResidentPanels } from "@/components/resident-comps/resident-panel";

export default function ResidentAnnouncementsPage() {
  return (
    <div className="fixed inset-0 overflow-y-auto overscroll-contain bg-white">
      <ResidentPanels panel="announcements" fullScreen />
    </div>
  );
}
import { useState } from "react";
import type { OperatorCallSummary } from "@/app/actions/operator-call-actions";

const headerTabsClass = `
    flex flex-row gap-4 shrink-0
    `;

const headerButtonTabsClass = `
    cursor-pointer text-gray-400 border-b-2 border-transparent
    hover:text-gray-500
    `;

const headerButtonTabsActiveClass = `
    cursor-pointer text-indigo-900 border-b-2 border-indigo-900
    `;

const descTextAreaClass = `
    bg-gray-100 border-2 border-gray-300 text-gray-500
    w-full max-w-full min-w-0 h-[4.25rem] max-h-[4.25rem]
    p-2 rounded-lg
    overflow-y-auto overflow-x-hidden
    [overflow-wrap:anywhere]
  `;

type DetailTab = "Overview" | "General" | "Medical History";
const TABS: DetailTab[] = ["Overview", "General", "Medical History"];

export function EmergencyDetails({
  selectedId,
  summary,
  loading,
}: {
  selectedId: number | null;
  summary: OperatorCallSummary | null;
  loading: boolean;
}) {
  // The parent remounts this component with key={selectedId}, so the tab resets on selection.
  const [activeTab, setActiveTab] = useState<DetailTab>("Overview");

  if (selectedId === null) {
    return <p className="text-gray-400">Select an emergency to see its details.</p>;
  }

  if (!summary) {
    return (
      <p className="text-gray-400">
        {loading ? "Loading details..." : "Details could not be loaded."}
      </p>
    );
  }

  const caller = summary.caller;
  const medical = summary.medical;

  return (
    <div className="flex flex-col gap-5 h-full min-w-0">
      <div className={headerTabsClass}>
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={activeTab === tab ? headerButtonTabsActiveClass : headerButtonTabsClass}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="text-indigo-900 min-w-0">
        {activeTab === "Overview" && (
          <div className="flex flex-col gap-2">
            <p>Description:</p>
            <p className={descTextAreaClass}>
              {summary.residentDescription?.trim() || "No description provided."}
            </p>
            <p>
              Pinned Location:{" "}
              <span className="font-bold">{summary.isPinned ? "Available" : "Not pinned"}</span>
            </p>
            <p>
              Video clip:{" "}
              <span className="font-bold">{summary.hasClip ? "Recorded" : "Not recorded"}</span>
            </p>
          </div>
        )}

        {activeTab === "General" && (
          <div className="flex flex-col gap-2 text-indigo-900">
            <p>
              Full Name: <span className="font-bold">{caller?.name ?? "—"}</span>
            </p>
            <p>
              Age:{" "}
              <span className="font-bold">{caller?.age != null ? `${caller.age}` : "—"}</span>
            </p>
            <p>
              Phone Number: <span className="font-bold">{caller?.phone ?? "—"}</span>
            </p>
            <p>
              Address (Permanent / Temporary):{" "}
              <span className="font-bold">
                {caller?.currentAddress
                  ? caller.hasPermanentAddress == null
                    ? caller.currentAddress
                    : `${caller.currentAddress} (${caller.hasPermanentAddress ? "permanent" : "temporary"})`
                  : "—"}
              </span>
            </p>
          </div>
        )}

        {activeTab === "Medical History" && (
          <div className="flex flex-col gap-2">
            <p>Medical History (Provided):</p>
            <p className={descTextAreaClass}>
              {medical
                ? medical.hasHistory
                  ? medical.description?.trim() || "—"
                  : "No medical history provided."
                : "No medical record on file."}
            </p>
            <p>
              ICE CONTACT NAME:{" "}
              <span className="font-bold">{medical?.emergencyPerson ?? "—"}</span>
            </p>
            <p>
              ICE CONTACT NUMBER:{" "}
              <span className="font-bold">{medical?.emergencyContactNumber ?? "—"}</span>
            </p>
          </div>
        )}

        {summary.warnings.length > 0 && (
          <div className="mt-3 text-xs text-amber-700">
            {summary.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
"use client";

import { useState, useEffect } from "react";
import { DynamicIcon } from "lucide-react/dynamic";

export function HistoryDetailsScreen({
  selectedId,
}: {
  selectedId: number | null;
}) {
  const [activeTab, setActiveTab] = useState("General");
  useEffect(() => {
    setActiveTab("General");
  }, [selectedId]);

  const detailsScreenClass = `
    w-full h-full min-h-0 flex flex-col gap-3 overflow-hidden
    `;

  const headerTabsClass = `
    flex flex-row gap-4 shrink-0
    `;

  const headerButtonTabsClass = `
    cursor-pointer text-gray-300 border-b-2 border-transparent
    hover:text-gray-500
    `;

  const headerButtonTabsActiveClass = `
    cursor-pointer text-indigo-900 border-b-2 border-indigo-900
    `;

  const detailsMainTitleClass = `
    flex flex-col gap-2 text-[14px] text-gray-700
    `;

  const detailsLabelClass = `
    font-semibold text-indigo-950
    `;

  const detailsCardClass = `
    flex flex-col gap-1 rounded-lg border border-indigo-100 bg-indigo-50/60 p-4
    text-gray-500
    `;

  const detailsCardTitleClass = `
    flex flex-row items-center gap-2 text-indigo-950 font-medium
    `;

  const detailsTabCardClass = `
    flex flex-col gap-3 flex-1 min-h-0 overflow-y-scroll
    `;

  return (
    <div className={detailsScreenClass}>
      <div className={headerTabsClass}>
        {["General", "Timeline", "Map"].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={
              activeTab === tab
                ? headerButtonTabsActiveClass
                : headerButtonTabsClass
            }
          >
            {tab}
          </button>
        ))}
      </div>
      <div className="flex flex-row items-center gap-4 mt-1">
        <DynamicIcon
          name="file-text"
          size={24}
          className="text-indigo-900"
          strokeWidth={1.8}
        />
        <p className="font-bold text-indigo-900">Incident Log</p>
        <p className="rounded-lg bg-indigo-900 px-4 py-0.5 text-white font-medium">
          Req #{selectedId ?? "-"}
        </p>
      </div>

      <div className={detailsMainTitleClass}>
        <p>
          <span className={detailsLabelClass}>Resident</span>: Placeholder
        </p>
        <p>
          <span className={detailsLabelClass}>Operator</span>: Placeholder
        </p>
        <p>
          <span className={detailsLabelClass}>Responder</span>: Placeholder
        </p>
      </div>

      <hr className="border-gray-200 border-t my-4" />

      <div className={detailsTabCardClass}>
        {activeTab === "General" && (
          <>
            <div className={detailsCardClass}>
              <div className={detailsCardTitleClass}>
                <DynamicIcon name="sparkles" size={20} strokeWidth={1.6} />
                <p>AI Summarized Incident Log</p>
              </div>
              <div>
                <p>INCIDENT</p>
                <p>LOCATION: placeholder</p>
                <p>SITUATION: placeholder</p>
                <p>ACTION: placeholder</p>
              </div>
            </div>
            <div className={detailsCardClass}>
              <div className={detailsCardTitleClass}>
                <DynamicIcon name="notebook-pen" size={20} strokeWidth={1.6} />
                <p>Responder Notes</p>
              </div>
              <p>No notes written.</p>
            </div>
            <div className={detailsCardClass}>
              <div className={detailsCardTitleClass}>
                <DynamicIcon name="notebook-pen" size={20} strokeWidth={1.6} />
                <p>Operator Notes</p>
              </div>
              <p>No notes written.</p>
            </div>
          </>
        )}
        {activeTab === "Timeline" && (
          <div className="flex flex-col gap-3">
            <p>
              <span className={detailsLabelClass}>
                Start of Emergency Request
              </span>
              : 00:00:00
            </p>
            <p>
              <span className={detailsLabelClass}>
                Answered at (by Operator)
              </span>
              : 00:00:00
            </p>
            <p>
              <span className={detailsLabelClass}>
                End of Emergency Request
              </span>
              : 00:00:00
            </p>
          </div>
        )}
        {activeTab === "Map" && (
          <p className="text-gray-400">Map content hereee</p>
        )}
      </div>
    </div>
  );
}

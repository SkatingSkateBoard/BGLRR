"use client";

import { DynamicIcon, IconName } from "lucide-react/dynamic";
import { useState } from "react";
import { CARD } from "./history-sub/history-types";
import { Dropdown, Option } from "./buttons/Dropdown";

export function ExportSummary() {
  const [selected, setSelected] = useState<string>("");
  const OPTIONS: Option[] = [
    { id: "opt-1", label: "Past week" },
    { id: "opt-2", label: "Past 30 days" },
    { id: "opt-3", label: "Past 3 months" },
    { id: "opt-4", label: "Custom range" },
  ];

  const GRID = `
        grid grid-rows-[auto_1fr] h-full w-full p-6 gap-3 min-h-0
        text-sm
    `;

  const HEADER_ITEM = `
        gap-1 min-h-0
    `;

  const SUB_GRID_ITEM = `
        grid grid-cols-[2fr_1fr] h-full w-full gap-3
    `;

  const DETAILS_SUB_GRID_ITEM = `
        grid grid-rows-[1fr_1.5fr] h-full w-full gap-3
    `;

  const COL_ITEM = `
        ${CARD} flex-col items-start gap-5 p-5 text-indigo-900 font-semibold
    `;

  const RENDER_TITLE = (Icon: IconName, Title: string) => {
    const TITLE = `
        flex flex-row gap-2 text-indigo-800 items-center font-bold
      `;

    return (
      <div className={`${TITLE}`}>
        <DynamicIcon name={Icon} size={20} strokeWidth={2.1} />
        <p>{Title}</p>
      </div>
    );
  };

  return (
    <div className={`${GRID}`}>
      <div className={`${HEADER_ITEM}`}>
        <div className={`${CARD} flex-row items-center gap-2`}>
          <DynamicIcon
            name="info"
            className="text-gray-400 p-1"
            strokeWidth={2.2}
          />
          <p className="text-gray-400">
            Configure how your emergency logs are formatted and grouped for your
            summary report.
          </p>
        </div>
      </div>

      <div className={`${SUB_GRID_ITEM}`}>
        <div className={`${DETAILS_SUB_GRID_ITEM}`}>
          <div className={`${COL_ITEM}`}>
            {RENDER_TITLE("receipt-text", "Details")}
            Date Range
            <Dropdown
              options={OPTIONS}
              value={selected}
              onChange={setSelected}
              placeholder=""
            />
          </div>
          <div className={`${COL_ITEM}`}>
            {RENDER_TITLE("file-cog", "File Options")}
          </div>
        </div>
        <div className={`${COL_ITEM}`}>
          {RENDER_TITLE("eye", "Report Preview")}
        </div>
      </div>
    </div>
  );
}

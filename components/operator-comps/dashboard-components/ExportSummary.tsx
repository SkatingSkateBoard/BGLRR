"use client";

import { DynamicIcon, IconName } from "lucide-react/dynamic";
import { useState } from "react";
import { CARD } from "./history-sub/history-types";
import { Dropdown, Option, DROPDOWN_STYLE } from "./export-comps/Dropdown";
import { Checkbox } from "./export-comps/Checkbox";
import { TextArea } from "./export-comps/TextArea";

export function ExportSummary() {
  const [selected, setSelected] = useState<string>("");
  const OPTIONS: Option[] = [
    { id: "opt-1", label: "Past week" },
    { id: "opt-2", label: "Past 30 days" },
    { id: "opt-3", label: "Past 3 months" },
    { id: "opt-4", label: "Custom range" },
  ];

  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  const [checked, setChecked] = useState<string[]>([]);
  const CHECKBOX_OPTIONS = [
    { id: "gender", label: "Gender" },
    { id: "avg-age", label: "Average Age" },
    { id: "avg-call-time", label: "Average Call Time" },
  ];

  const toggle = (id: string) => {
    setChecked((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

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
        grid grid-rows-[auto_0.9fr] h-full w-full gap-3
    `;

  const COL_ITEM = `
        ${CARD} flex-col items-start gap-5 p-5 text-indigo-900 font-semibold w-full
    `;

  const COL_ITEM_DETAIL = `
      flex flex-col w-full gap-3
    `;

  const REPORT_PREVIEW_STYLE = `
      w-full min-h-115 border-gray-300 border rounded-md shadow-[0_0_10px_rgba(0,0,0,0.1)]
    `;

  const EXPORT_BUTTON = `
      flex flex-row justify-center items-center gap-2
      w-full rounded-md bg-indigo-800 py-3 text-white cursor-pointer
      hover:bg-indigo-900 transition-colors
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
            <div className={`${COL_ITEM_DETAIL}`}>
              Date Range
              <Dropdown
                options={OPTIONS}
                value={selected}
                onChange={setSelected}
                placeholder="Choose range"
              />
              {selected === "opt-4" && (
                <div className="flex flex-row gap-3 w-full">
                  <div className="flex flex-col gap-1 flex-1">
                    <label htmlFor="start-date">Start Date</label>
                    <input
                      id="start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className={`${DROPDOWN_STYLE}`}
                    />
                  </div>
                  <div className="flex flex-col gap-1 flex-1">
                    <label htmlFor="end-date">End Date</label>
                    <input
                      id="end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className={`${DROPDOWN_STYLE}`}
                    />
                  </div>
                </div>
              )}
              <p className={`mt-2`}>Include in report:</p>
              <div className={`flex flex-col gap-3 ml-3`}>
                {CHECKBOX_OPTIONS.map((opt) => (
                  <Checkbox
                    key={opt.id}
                    id={opt.id}
                    label={opt.label}
                    checked={checked.includes(opt.id)}
                    onChange={() => toggle(opt.id)}
                    labelStyle="peer-checked:text-indigo-700"
                  />
                ))}
              </div>
            </div>
          </div>

          <div className={`${COL_ITEM}`}>
            {RENDER_TITLE("file-cog", "File Options")}
            <div className={`${COL_ITEM_DETAIL}`}>
              File name
              <TextArea placeholder="Type your file name here." />
              <Checkbox
                id={"add_watermark"}
                label={"Add confidentiality watermark"}
                checked={checked.includes("add_watermark")}
                onChange={() => toggle("add_watermark")}
                labelStyle="peer-checked:text-indigo-700"
              />
            </div>
          </div>
        </div>

        <div className={`${COL_ITEM}`}>
          {RENDER_TITLE("eye", "Report Preview")}
          <div className={`${REPORT_PREVIEW_STYLE}`}></div>
          <p
            className={`w-full flex flex-col items-center text-gray-400 font-normal relative bottom-3`}
          >
            Est. file size: ~999KB ; .PDF format
          </p>
          <div className={`${COL_ITEM_DETAIL} h-full flex justify-end`}>
            <button className={`${EXPORT_BUTTON}`}>
              <DynamicIcon
                name="arrow-down-to-line"
                size={20}
                strokeWidth={2.1}
              />
              Export file
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

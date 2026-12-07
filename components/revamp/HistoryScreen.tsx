"use client";

import { HistoryListItems } from "./history-components/HistoryListItems";
import { HistoryDetailsScreen } from "./history-components/HistoryDetailsScreen";
import { DynamicIcon } from "lucide-react/dynamic";
import { useState, useEffect } from "react";

export function HistoryScreen() {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState("All");

  const [search, setSearch] = useState("");

  const [itemsPerPage, setItemsPerPage] = useState(8);
  const [page, setPage] = useState(1);

  const historyData = Array.from({ length: 25 }, (_, i) => i);

  const totalPages = Math.max(1, Math.ceil(historyData.length / itemsPerPage));
  const pageItems = historyData.slice(
    (page - 1) * itemsPerPage,
    page * itemsPerPage,
  );

  const turnPage = (direction: 1 | -1) =>
    setPage((p) => Math.min(totalPages, Math.max(1, p + direction)));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const [showSortWindow, setShowSortWindow] = useState(false);

  const [sortFilters, setSortFilters] = useState<string[]>([]);

  const toggleSortFilter = (option: string) =>
    setSortFilters((prev) =>
      prev.includes(option)
        ? prev.filter((o) => o !== option)
        : [...prev, option],
    );

  const mainScreenClass = `
    grid grid-cols-3 grid-rows-1 w-full h-full items-center justify-center p-6 gap-7
  `;

  const screenContentClass = `
    grid grid-rows-8 h-full w-full gap-1
  `;

  const screenContentWindowClass = `
    flex flex-col bg-white border-2 border-gray-200 p-5 rounded-sm
  `;

  const headerTabsClass = `
    flex flex-row w-full py-2 items-start gap-3 px-3
  `;

  const headerTabsButtonClass = `
    flex justify-center items-center h-full w-auto px-4 py-2
    text-gray-500
    rounded-md cursor-pointer hover:bg-gray-200
  `;

  const headerTabsButtonActiveClass = `
    flex justify-center items-center h-full w-auto px-4 py-2
    text-indigo-700 bg-indigo-100 font-semibold
    rounded-md cursor-pointer hover:bg-indigo-200
  `;

  const filterPageLabelClass = `
    flex flex-row justify-center items-center text-gray-500
  `;

  const filterPageButtonClass = `
    cursor-pointer
  `;

  const filterFloatingWindowClass = `
    absolute right-27 top-6 mb-2 w-44 bg-white border
    flex flex-col
    border-gray-200 rounded-lg shadow-lg z-50 p-4 gap-3
  `;

  const filterFloatingWindowButtonClass = `
    flex w-full hover:bg-indigo-50 items-start py-2 rounded-lg px-3
  `;

  const filterFloatingWindowButtonActiveClass = `
    bg-indigo-100 text-indigo-700 font-semibold
  `;

  const searchBarClass = `
    flex flex-row ml-auto bg-gray-100 p-2 px-4 rounded-md lg:w-[300px] w-[120px]
    text-gray-400 outline-none focus:ring-0 focus:ring-indigo-200 text-gray-700 placeholder:text-gray-400
  `;

  const catergoryHeaderLabelsClass = `
    grid w-full h-10 text-gray-400 border-b-2 border-gray-100
  `;

  return (
    <div className={mainScreenClass}>
      <div
        className={`${screenContentClass} col-span-3 xl:col-span-2 grid-rows-[0.3fr_auto_minmax(0,7fr)]!`}
      >
        <div
          className={`${screenContentWindowClass} flex-row items-center gap-2`}
        >
          <DynamicIcon
            name="info"
            className="text-gray-400 p-1"
            strokeWidth={2.2}
          />
          <p className="text-gray-400">
            All records of emergencies are displayed here.
          </p>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`${searchBarClass}`}
            placeholder="Search Request ID, officer.."
          />
        </div>
        <div className={headerTabsClass}>
          {["All", "Resolved", "Cancelled"].map((tab) => (
            <button
              key={tab}
              onClick={() => {
                setActiveTab(tab);
                setPage(1);
                setSelectedId(null);
              }}
              className={`${headerTabsButtonClass} ${
                activeTab === tab ? headerTabsButtonActiveClass : ""
              }`}
            >
              {tab}
            </button>
          ))}
          <div
            className={`${filterPageLabelClass} ml-auto w-auto h-full gap-2 relative`}
          >
            {showSortWindow && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowSortWindow(false)}
                />
                <div className={filterFloatingWindowClass}>
                  <p className="font-bold">Sort by</p>
                  <div>
                    <div>
                      {[
                        "Fire",
                        "Accident",
                        "Crime",
                        "Medical",
                        "Missing Person",
                      ].map((option) => (
                        <button
                          key={option}
                          onClick={() => toggleSortFilter(option)}
                          className={`${filterFloatingWindowButtonClass} ${
                            sortFilters.includes(option)
                              ? filterFloatingWindowButtonActiveClass
                              : ""
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
            <button
              className={filterPageButtonClass}
              onClick={() => setShowSortWindow(!showSortWindow)}
            >
              <DynamicIcon
                name="list-filter"
                className="text-gray-500 p-1 hover:text-gray-700"
                strokeWidth={2.2}
              />
            </button>
            Page {page} of {totalPages}
          </div>
        </div>
        <div className={`${screenContentWindowClass} flex flex-1 min-h-0`}>
          <div
            className={`${catergoryHeaderLabelsClass} grid-cols-[0.8fr_1fr_1.5fr_1.5fr]`}
          >
            {" "}
            {/* do NOT change the grid-col sizes (formatting reason) ^^^ */}
            <p className="flex justify-start">Date</p>
            <p>Log ID / Req ID</p>
            <p>Incident Summary</p>
            <p className="flex justify-end">Resolved by</p>
          </div>
          <HistoryListItems
            items={pageItems}
            page={page}
            onTurnPage={turnPage}
            onFitChange={setItemsPerPage}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </div>
      </div>
      <div
        className={`${screenContentClass} gap-7 grid-rows-[minmax(0,2.25fr)_minmax(0,3fr)] hidden xl:grid`}
      >
        <div className={`${screenContentWindowClass}`}>
          Put transcript screen here
        </div>
        <div className={`${screenContentWindowClass} min-h-0 overflow-hidden`}>
          {selectedId === null ? (
            <p className="text-gray-400">
              Select a history item to see its details.
            </p>
          ) : (
            <HistoryDetailsScreen key={selectedId} selectedId={selectedId} />
          )}
        </div>
      </div>
    </div>
  );
}

/* "use client";

import { useState, useEffect } from "react";
import { DynamicIcon } from "lucide-react/dynamic";
import { PendingResidentListItems } from "./pending-resident-components/PendingResidentListItems";

export type Resident = {
  id: number;
  status: "Pending" | "Accepted" | "Rejected";
};

export function PendingResidentsScreen({
  residents,
  onUpdateStatus,
}: {
  residents: Resident[];
  onUpdateStatus: (id: number, status: Resident["status"]) => void;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState("Pending");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const turnPage = (direction: 1 | -1) =>
    setPage((p) => Math.min(totalPages, Math.max(1, p + direction)));

  const [itemsPerPage, setItemsPerPage] = useState(8);
  const pendingResidentData = residents
    .filter((r) => r.status === activeTab)
    .map((r) => r.id); // this is to handle the number of pending data
  const totalPages = Math.max(
    1,
    Math.ceil(pendingResidentData.length / itemsPerPage),
  );
  const pageItems = pendingResidentData.slice(
    (page - 1) * itemsPerPage,
    page * itemsPerPage,
  );

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handleUpdateStatus = (id: number, status: Resident["status"]) => {
    onUpdateStatus(id, status);
    setSelectedId(null);
  };

  const [sortFilters, setSortFilters] = useState<string[]>([]);
  const [showSortWindow, setShowSortWindow] = useState(false);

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
    absolute right-5 top-6 mb-2 w-46 bg-white border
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
    flex flex-row ml-auto bg-gray-100 p-2 px-4 rounded-md lg:w-[300px] w-[230px]
    text-gray-400 outline-none focus:ring-0 focus:ring-indigo-200 text-gray-700 placeholder:text-gray-400
  `;

  const catergoryHeaderLabelsClass = `
    grid w-full h-10 text-gray-400 border-b-2 border-gray-100
  `;

  const contentPictureFrameClass = `
    w-full h-65 bg-indigo-50 border-1 border-indigo-200 rounded-lg p-3
  `;

  const contentListBoxClass = `
    w-full h-auto bg-indigo-50 border-1 border-indigo-200 rounded-lg p-3 px-8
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
            All pending registered residents are displayed here.
          </p>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`${searchBarClass}`}
            placeholder="Search name or email..."
          />
        </div>
        <div className={`${headerTabsClass}`}>
          {["Pending", "Accepted", "Rejected"].map((tab) => (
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
                      {["Oldest", "Newest", "Permanent", "Temporary"].map(
                        (option) => (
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
                        ),
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
            Page {page} of {totalPages}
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
          </div>
        </div>
        <div className={`${screenContentWindowClass}`}>
          <div
            className={`${catergoryHeaderLabelsClass} grid-cols-[0.6fr_1.5fr_0.60fr]`}
          >
            {" "}
            {/* do NOT change the grid-col sizes (formatting reason) ^^^ }
            <p className="flex justify-start">Date</p>
            <p>Email</p>
          </div>
          <PendingResidentListItems
            items={pageItems}
            page={page}
            onTurnPage={turnPage}
            onFitChange={setItemsPerPage}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onUpdateStatus={handleUpdateStatus}
          />
        </div>
      </div>
      <div
        className={`${screenContentClass} gap-7 grid-rows-[1fr] hidden xl:grid overflow-y-scroll`}
      >
        <div className={`${screenContentWindowClass} divide-y`}>
          {selectedId === null ? (
            <p className="text-gray-400">
              Select a resident to see their details.
            </p>
          ) : (
            <div className="flex flex-col gap-4 text-indigo-900">
              <div className="flex flex-col gap-3">
                <div className="flex flex-row items-center text-indigo-800 font-bold gap-3">
                  <DynamicIcon name="file-user" strokeWidth={2.3} />
                  <p>General Information</p>
                </div>
                <p className="text-gray-300">Resident ID: #{selectedId}</p>
                <p>
                  <span className="font-semibold">Name: </span>
                  <span>Placeholder</span>
                </p>
                <p>
                  <span className="font-semibold">Age: </span>
                  <span>Placeholder</span>
                </p>
                <p>
                  <span className="font-semibold">Phone Number: </span>
                  <span>Placeholder</span>
                </p>
                <p>
                  <span className="font-semibold">Address: </span>
                  <span>Placeholder</span>
                </p>
                <div className="flex flex-row">
                  <p className="font-semibold">Proof of Temporary Residency:</p>
                  <button className="ml-auto">
                    <DynamicIcon
                      name="maximize-2"
                      className="p-1 cursor-pointer"
                      strokeWidth={2.2}
                    />
                  </button>
                </div>
                <div className={contentPictureFrameClass}>
                  <img alt="photo here" />
                </div>
              </div>
              <hr className="my-4 border border-gray-100 rounded-full" />
              <div className="flex flex-col gap-3">
                <div className="flex flex-row items-center text-indigo-800 font-bold gap-3">
                  <DynamicIcon name="activity" strokeWidth={2.3} />
                  <p>Medical History</p>
                </div>
                <p className="text-gray-300"></p>
                <p>
                  <span className="font-semibold">Medical History List: </span>
                  <span className="text-gray-400">(Provided)</span>
                </p>
                <div className={contentListBoxClass}>
                  {" "}
                  {/*This is in list format but if you want to change the format, you have to adjust the class since px is at 8. don't delete this message}
                  <li>placeholder</li>
                  <li>placeholder</li>
                  <li>placeholder</li>
                </div>
                <p>
                  <span className="font-semibold">
                    Emergency Contact Person:{" "}
                  </span>
                  <span>Placeholder</span>
                </p>
                <p>
                  <span className="font-semibold">
                    Emergency Contact Phone:{" "}
                  </span>
                  <span>Placeholder</span>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
*/
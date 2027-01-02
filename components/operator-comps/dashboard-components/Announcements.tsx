"use client";

import { useAppDialog } from "@/components/shared/app-dialog";
import { useEffect, useState } from "react";
import { DynamicIcon } from "lucide-react/dynamic";
import { AnnouncementListItems } from "./announcement-sub/AnnouncementListItems";
import { AnnouncementCreateDetails } from "./announcement-sub/AnnouncementCreate";
import { AnnouncementEditDetails } from "./announcement-sub/AnnouncementEdit";
import {
  type AnnouncementRow,
  getAnnouncementsAction,
  createAnnouncementAction,
  updateAnnouncementAction,
  deleteAnnouncementAction,
} from "@/app/actions/announcement-actions";

const mainScreenClass = `
    grid grid-cols-1 grid-rows-1 w-full h-full items-center justify-center p-6 gap-7
  `;

const screenContentClass = `
    grid grid-rows-8 h-full w-full gap-1
  `;

const screenContentWindowClass = `
    flex flex-col bg-white border-2 border-gray-200 p-5 rounded-sm transition-colors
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

const searchBarClass = `
    flex flex-row ml-auto bg-gray-100 p-2 px-4 rounded-md lg:w-[300px] w-[120px]
    text-gray-400 outline-none focus:ring-0 focus:ring-indigo-200 text-gray-700 placeholder:text-gray-400
  `;

const filterPageLabelClass = `
    flex flex-row justify-center items-center text-gray-500
  `;

const catergoryHeaderLabelsClass = `
    grid w-full h-10 text-gray-400 border-b-2 border-gray-100
  `;

const filterPageButtonClass = `
    cursor-pointer
  `;

const filterFloatingWindowClass = `
    absolute right-4 top-4 mb-2 w-46 bg-white border
    flex flex-col
    border-gray-200 rounded-lg shadow-lg z-50 p-4 gap-3
  `;

const filterFloatingWindowButtonClass = `
    flex w-full hover:bg-indigo-50 items-start py-2 rounded-lg px-3
  `;

const filterFloatingWindowButtonActiveClass = `
    bg-indigo-100 text-indigo-700 font-semibold
  `;

type ReleaseMode = "immediate" | "scheduled";
type Tab = "Published" | "Scheduled";
type SortOrder = "Newest" | "Oldest";

const REFRESH_MS = 30_000;

// Converts a stored UTC ISO string into the value a datetime-local input expects (local clock time).
const toLocalInputFormat = (isoString: string) => {
  const date = new Date(isoString);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

const formatDate = (isoString: string) =>
  new Date(isoString).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

export function AnnouncementsScreen() {
  const { confirm, notify, dialog } = useAppDialog("operator");
  // Fit count is reported by the list, the same as before.
  const maxItemsPerPage = 99;
  const [fitCount, setFitCount] = useState(maxItemsPerPage);
  const itemsPerPage = Math.min(maxItemsPerPage, fitCount);

  // Data
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // List controls
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("Published");
  const [sortOrder, setSortOrder] = useState<SortOrder>("Newest");
  const [showSortWindow, setShowSortWindow] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Form (shared by the create and edit panels)
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [releaseMode, setReleaseMode] = useState<ReleaseMode>("immediate");
  const [scheduledDateTime, setScheduledDateTime] = useState("");

  const isEditing = editingId !== null;
  const editingItem = announcements.find((a) => a.id === editingId) ?? null;
  // Once pushed, the release date and sending are fixed. Title and message stay editable.
  const isLocked = editingItem?.isPushed ?? false;

  // isPushed is the source of truth. It is set on immediate posts and by the cron job.
  const publishedCount = announcements.filter((a) => a.isPushed).length;
  const scheduledCount = announcements.length - publishedCount;

  const query = search.trim().toLowerCase();
  const filteredRows = announcements
    .filter((a) => (activeTab === "Published" ? a.isPushed : !a.isPushed))
    .filter((a) => !query || a.title.toLowerCase().includes(query))
    .sort((a, b) => {
      const diff =
        new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime();
      return sortOrder === "Oldest" ? diff : -diff;
    });

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / itemsPerPage));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filteredRows.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  const turnPage = (direction: 1 | -1) =>
    setPage((p) => Math.min(totalPages, Math.max(1, p + direction)));

  // Load on mount, then refresh so cron-published rows move to Published on their own.
  useEffect(() => {
    let active = true;

    const load = () =>
      getAnnouncementsAction()
        .then((rows) => {
          if (active) setAnnouncements(rows);
        })
        .catch((err) =>
          console.error("Failed to load announcements:", errorMessage(err)),
        )
        .finally(() => {
          if (active) setIsLoading(false);
        });

    load();
    const id = setInterval(load, REFRESH_MS);

    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setSelectedId(null);
    setTitle("");
    setDescription("");
    setScheduledDateTime("");
    setReleaseMode("immediate");
  };

  const handleStartEdit = (id: number) => {
    if (editingId === id) {
      resetForm(); // second press on the same row: stop editing
      return;
    }

    const item = announcements.find((a) => a.id === id);
    if (!item) return;

    setEditingId(id);
    setSelectedId(id);
    setTitle(item.title);
    setDescription(item.description);

    if (!item.isPushed && item.isScheduled) {
      setReleaseMode("scheduled");
      setScheduledDateTime(toLocalInputFormat(item.scheduled_at));
    } else {
      setReleaseMode("immediate");
      setScheduledDateTime("");
    }
  };

  const handleSubmit = async () => {
    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    if (!trimmedTitle || !trimmedDescription) {
      notify("Title and description are required.");
      return;
    }
    if (
      !isLocked &&
      releaseMode === "scheduled" &&
      Number.isNaN(new Date(scheduledDateTime).getTime())
    ) {
      notify("Pick a release date and time.");
      return;
    }

    // Convert the picker value to UTC once, here. Immediate posts use the current time.
    const schedule =
      releaseMode === "scheduled"
        ? {
            isScheduled: true,
            scheduledAt: new Date(scheduledDateTime).toISOString(),
          }
        : { isScheduled: false, scheduledAt: new Date().toISOString() };

    setIsSubmitting(true);
    try {
      if (isEditing) {
        // Published posts send only title and description. The server ignores schedule fields for them too.
        const updated = await updateAnnouncementAction({
          id: editingId,
          title: trimmedTitle,
          description: trimmedDescription,
          ...(isLocked ? {} : schedule),
        });
        setAnnouncements((prev) =>
          prev.map((item) => (item.id === editingId ? updated : item)),
        );
        resetForm();
      } else {
        const created = await createAnnouncementAction({
          title: trimmedTitle,
          description: trimmedDescription,
          ...schedule,
        });
        setAnnouncements((prev) => [created, ...prev]);
        setActiveTab(schedule.isScheduled ? "Scheduled" : "Published");
        setPage(1);
        resetForm();
      }
    } catch (err) {
      console.error("Failed to save announcement:", errorMessage(err));
      notify("Could not save announcement: " + errorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!(await confirm("Delete this announcement?", { title: "Delete announcement", confirmLabel: "Delete", danger: true }))) return;
    try {
      await deleteAnnouncementAction(id);
      setAnnouncements((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) resetForm();
      if (selectedId === id) setSelectedId(null);
    } catch (err) {
      console.error("Failed to delete announcement:", errorMessage(err));
      notify("Could not delete announcement: " + errorMessage(err));
    }
  };

  return (
    <div className={mainScreenClass}>
      {dialog}
      <div
        className={`${screenContentClass} grid-rows-[0fr_auto_minmax(0,1fr)]!`}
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
            Create an announcement for emergencies, reminders, events, etc.
          </p>
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className={searchBarClass}
            placeholder="Search Title..."
          />
        </div>

        <div className={headerTabsClass}>
          {(["Published", "Scheduled"] as const).map((tab) => {
            const count = tab === "Published" ? publishedCount : scheduledCount;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setActiveTab(tab);
                  setPage(1);
                  setSelectedId(null);
                }}
                className={`${headerTabsButtonClass} ${activeTab === tab ? headerTabsButtonActiveClass : ""}`}
              >
                {tab} ({count})
              </button>
            );
          })}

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
                    {(["Newest", "Oldest"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setSortOrder(option);
                          setShowSortWindow(false);
                          setPage(1);
                        }}
                        className={`${filterFloatingWindowButtonClass} ${
                          sortOrder === option
                            ? filterFloatingWindowButtonActiveClass
                            : ""
                        }`}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            Page {currentPage} of {totalPages}
            <button
              type="button"
              className={filterPageButtonClass}
              onClick={() => setShowSortWindow((v) => !v)}
            >
              <DynamicIcon
                name="list-filter"
                className="text-gray-500 p-1 hover:text-gray-700"
                strokeWidth={2.2}
              />
            </button>
          </div>
        </div>

        <div
          className={`${screenContentClass} grid-rows-[minmax(0,0.70fr)_minmax(0,1fr)]! gap-4`}
        >
          <div className={`${screenContentWindowClass} flex flex-1 min-h-0`}>
            <div
              className={`${catergoryHeaderLabelsClass} items-start grid-cols-[0.8fr_0.8fr_1fr_2fr_1fr] ${
                isEditing ? "opacity-50" : ""
              }`}
            >
              <p>Upload Date</p>
              <p>Release Date</p>
              <p>Title</p>
              <p>Description</p>
            </div>

            {isLoading ? (
              <p className="p-6 text-center text-sm text-gray-400">
                Loading announcements...
              </p>
            ) : pageItems.length === 0 ? (
              <p className="p-6 text-center text-sm text-gray-400">
                {query
                  ? "No announcements match your search."
                  : `No ${activeTab.toLowerCase()} announcements yet.`}
              </p>
            ) : (
              <AnnouncementListItems
                items={pageItems}
                page={currentPage}
                onTurnPage={turnPage}
                onFitChange={(n) =>
                  setFitCount((prev) => (prev === n ? prev : n))
                }
                selectedId={selectedId}
                onSelect={setSelectedId}
                editingId={editingId}
                onEdit={handleStartEdit}
                isEditing={isEditing}
                onDelete={handleDelete}
              />
            )}
          </div>

          <div
            className={`${screenContentWindowClass} flex flex-1 min-h-0 ${
              isEditing
                ? "border-orange-200! bg-orange-50! transition-colors!"
                : ""
            }`}
          >
            {isEditing ? (
              <AnnouncementEditDetails
                title={title}
                onTitleChange={setTitle}
                description={description}
                onDescriptionChange={setDescription}
                isLocked={isLocked}
                lockedSentLabel={
                  editingItem ? formatDate(editingItem.scheduled_at) : ""
                }
                releaseMode={releaseMode}
                onReleaseModeChange={setReleaseMode}
                scheduledDateTime={scheduledDateTime}
                onScheduledDateTimeChange={setScheduledDateTime}
                isSubmitting={isSubmitting}
                onSubmit={handleSubmit}
                onCancel={resetForm}
              />
            ) : (
              <AnnouncementCreateDetails
                title={title}
                onTitleChange={setTitle}
                description={description}
                onDescriptionChange={setDescription}
                releaseMode={releaseMode}
                onReleaseModeChange={setReleaseMode}
                scheduledDateTime={scheduledDateTime}
                onScheduledDateTimeChange={setScheduledDateTime}
                isSubmitting={isSubmitting}
                onSubmit={handleSubmit}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
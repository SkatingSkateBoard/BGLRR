"use client";

import { useAppDialog } from "@/components/shared/app-dialog";
import { useEffect, useMemo, useState, type WheelEvent } from "react";
import { DynamicIcon } from "lucide-react/dynamic";
import { createClient } from "@/utils/supabase/client";
import { approveResident, rejectResident } from "@/app/actions/verify";

type AddressInfo = {
  id: number;
  has_permanent_address: boolean;
  proof_of_accommodation: string | null;
  current_address: string | null;
  reason: string | null;
  specify_reason: string | null;
};

type MedicalInfo = {
  id: number;
  has_history: boolean;
  medical_description: string | null;
  emergency_person: string | null;
  emergency_contact_number: string | null;
};

type Resident = {
  id: number;
  first_name: string;
  last_name: string;
  suffix: string;
  phone_number: string;
  age: number;
  gender: string;
  email: string;
  status: string;
  created_at?: string | null;
  address_info: AddressInfo | null;
  medical_info: MedicalInfo | null;
};

type Tab = "Pending" | "Accepted" | "Rejected";
type SortOption = "Oldest" | "Newest" | "Permanent" | "Temporary";

const TABS: Tab[] = ["Pending", "Accepted", "Rejected"];
const SORT_OPTIONS: SortOption[] = ["Oldest", "Newest", "Permanent", "Temporary"];
const ITEMS_PER_PAGE = 8;

const formatDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "N/A";

export function RegisteredScreen() {
  const { notify, dialog } = useAppDialog("operator");
  const supabase = createClient();

  const [residents, setResidents] = useState<Resident[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selectedResident = residents.find((r) => r.id === selectedId) ?? null;

  const [activeTab, setActiveTab] = useState<Tab>("Pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sortFilters, setSortFilters] = useState<SortOption[]>([]);
  const [showSortWindow, setShowSortWindow] = useState(false);

  const [pendingAction, setPendingAction] = useState<"approve" | "reject" | null>(null);
  const [reason, setReason] = useState("");

  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const proofPath = selectedResident?.address_info?.proof_of_accommodation ?? null;

  useEffect(() => {
    let isMounted = true;
    setProofUrl(null); // Clear the previous resident's image immediately
    if (!proofPath) return;

    const fetchSignedUrl = async () => {
      setLoadingProof(true);
      try {
        const { data, error } = await supabase.storage
          .from("accommodation-photos")
          .createSignedUrl(proofPath, 3600); // Valid for 1 hour

        if (error) throw error;
        if (isMounted && data?.signedUrl) {
          setProofUrl(data.signedUrl);
        }
      } catch (err) {
        console.error("Error signing proof URL:", err);
      } finally {
        if (isMounted) setLoadingProof(false);
      }
    };

    fetchSignedUrl();

    return () => {
      isMounted = false; // Prevents race conditions if operator clicks quickly between residents
    };
  }, [proofPath]);

  const fetchPendingResidents = async () => {
    try {
      const { data, error } = await supabase
        .from("tbl_resident")
        .select(`
          *,
          address_info (*),
          medical_info (*)
        `)
        .eq("status", "pending");

      if (error) {
        console.error("Error fetching pending residents:", error);
      } else {
        const flattenedData = (data || []).map(({ address_info, medical_info, ...resident }) => ({
          ...resident,
          address_info: address_info[0] || null,
          medical_info: medical_info[0] || null,
        }));

        setResidents(flattenedData);
      }
    } catch (error) {
      console.error("Error fetching pending residents:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPendingResidents();
  }, []);

  // ---------- list state helpers ----------

  const closeAction = () => {
    setPendingAction(null);
    setReason("");
  };

  const selectResident = (id: number | null) => {
    setSelectedId(id);
    closeAction();
  };

  const changeTab = (tab: Tab) => {
    setActiveTab(tab);
    setPage(1);
    selectResident(null);
  };

  const toggleSort = (option: SortOption) => {
    setSortFilters((prev) =>
      prev.includes(option) ? prev.filter((o) => o !== option) : [...prev, option],
    );
    setPage(1);
  };

  const visibleResidents = useMemo(() => {
    const query = search.trim().toLowerCase();
    let list = residents.filter((r) => r.status?.toLowerCase() === activeTab.toLowerCase());

    if (query) {
      list = list.filter(
        (r) =>
          `${r.first_name} ${r.last_name}`.toLowerCase().includes(query) ||
          (r.email ?? "").toLowerCase().includes(query),
      );
    }

    // Permanent / Temporary filter (only applies when exactly one of them is chosen)
    const wantsPermanent = sortFilters.includes("Permanent");
    const wantsTemporary = sortFilters.includes("Temporary");
    if (wantsPermanent !== wantsTemporary) {
      list = list.filter(
        (r) => Boolean(r.address_info?.has_permanent_address) === wantsPermanent,
      );
    }

    // Oldest / Newest sort (only applies when exactly one of them is chosen)
    const newest = sortFilters.includes("Newest");
    const oldest = sortFilters.includes("Oldest");
    if (newest !== oldest) {
      const direction = newest ? -1 : 1;
      list = [...list].sort(
        (a, b) =>
          direction *
          (new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime()),
      );
    }

    return list;
  }, [residents, activeTab, search, sortFilters]);

  const totalPages = Math.max(1, Math.ceil(visibleResidents.length / ITEMS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = visibleResidents.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  );

  const turnPage = (direction: 1 | -1) =>
    setPage((p) => Math.min(totalPages, Math.max(1, p + direction)));

  // Mouse wheel at the top/bottom of the list turns the page (throttled)
  let lastTurn = 0;
  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const atTop = el.scrollTop <= 0;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    const now = Date.now();
    if (now - lastTurn < 400) return;

    if (e.deltaY > 0 && atBottom) {
      lastTurn = now;
      turnPage(1);
    } else if (e.deltaY < 0 && atTop) {
      lastTurn = now;
      turnPage(-1);
    }
  };

  // ---------- actions ----------

  const handleConfirm = async () => {
    if (!selectedResident || !pendingAction) return;
    if (pendingAction === "reject" && !reason.trim()) return;

    const id = selectedResident.id;
    setBusyId(id);
    try {
      if (pendingAction === "approve") {
        await approveResident(id);
      } else {
        await rejectResident(id, reason.trim());
      }
      setResidents((prev) => prev.filter((r) => r.id !== id));
      setSelectedId(null);
    } catch (err) {
      notify(`Failed to complete action: ${err}`);
    } finally {
      setBusyId(null);
      closeAction();
    }
  };

  // ---------- render ----------

  const mainScreenClass = `
    grid grid-cols-3 grid-rows-1 w-full h-full items-center justify-center p-6 gap-7
  `;

  const screenContentClass = `
    grid grid-rows-8 h-full w-full gap-1
  `;

  const screenContentWindowClass = `
    flex flex-col bg-white border-2 border-gray-200 p-5 rounded-sm
  `;

  const name = (r: Resident) =>
    `${r.first_name} ${r.last_name}${r.suffix ? ` ${r.suffix}` : ""}`;

  return (
    <div className={mainScreenClass}>
      {dialog}
      <div
        className={`${screenContentClass} col-span-3 xl:col-span-2 grid-rows-[0.3fr_auto_minmax(0,7fr)]!`}
      >
        {/* Info bar + search */}
        <div className={`${screenContentWindowClass} flex-row items-center gap-2`}>
          <DynamicIcon name="info" className="text-gray-400 p-1" strokeWidth={2.2} />
          <p className="text-gray-400">All registered residents are displayed here.</p>
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name or email..."
            className="flex flex-row ml-auto bg-gray-100 p-2 px-4 rounded-md lg:w-[300px] w-[230px] text-gray-400 outline-none focus:ring-0 focus:ring-indigo-200 text-gray-700 placeholder:text-gray-400"
          />
        </div>

        {/* Tabs + page label + sort/filter */}
        <div className="flex flex-row w-full py-2 items-start gap-3 px-3">
          {TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => changeTab(tab)}
              className={`flex justify-center items-center h-full w-auto px-4 py-2 rounded-md cursor-pointer ${
                activeTab === tab
                  ? "text-indigo-700 bg-indigo-100 font-semibold hover:bg-indigo-200"
                  : "text-gray-500 hover:bg-gray-200"
              }`}
            >
              {tab}
            </button>
          ))}

          <div className="flex flex-row justify-center items-center text-gray-500 ml-auto w-auto h-full gap-2 relative">
            {showSortWindow && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowSortWindow(false)} />
                <div className="absolute right-5 top-6 mb-2 w-46 bg-white border flex flex-col border-gray-200 rounded-lg shadow-lg z-50 p-4 gap-3">
                  <p className="font-bold">Sort by</p>
                  {SORT_OPTIONS.map((option) => (
                    <button
                      key={option}
                      onClick={() => toggleSort(option)}
                      className={`flex w-full hover:bg-indigo-50 items-start py-2 rounded-lg px-3 ${
                        sortFilters.includes(option) ? "bg-indigo-100 text-indigo-700 font-semibold" : ""
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </>
            )}
            Page {currentPage} of {totalPages}
            <button className="cursor-pointer" onClick={() => setShowSortWindow((v) => !v)}>
              <DynamicIcon
                name="list-filter"
                className="text-gray-500 p-1 hover:text-gray-700"
                strokeWidth={2.2}
              />
            </button>
          </div>
        </div>

        {/* Table */}
        <div className={`${screenContentWindowClass} min-h-0`}>
          <div className="grid w-full h-10 text-gray-400 border-b-2 border-gray-100 grid-cols-[0.6fr_1.5fr_0.6fr]">
            <p className="flex justify-start">Date</p>
            <p>Name &amp; Email</p>
          </div>

          <div
            onWheel={handleWheel}
            className="flex flex-col w-[calc(100%+47px)] -ml-[30px] pl-[27px] pr-5 divide-y divide-gray-200 overflow-y-scroll min-h-0 flex-1"
          >
            {loading ? (
              <p className="py-6 text-center font-semibold text-gray-500">
                Loading pending residents...
              </p>
            ) : pageItems.length === 0 ? (
              <p className="py-6 text-center font-semibold text-gray-400">No residents found.</p>
            ) : (
              pageItems.map((resident) => {
                const isSelected = selectedId === resident.id;
                const isBusy = busyId === resident.id;

                return (
                  <div
                    key={resident.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => selectResident(resident.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") selectResident(resident.id);
                    }}
                    className={`grid grid-cols-[0.6fr_1.5fr_0.6fr] items-center py-3 shrink-0 grow-0 text-gray-600 w-full text-left hover:bg-gray-50 ${
                      isSelected
                        ? `relative isolate before:content-[''] before:absolute before:top-0 before:h-full before:w-[5px] before:-left-[19px] before:bg-indigo-700 after:content-[''] after:absolute after:inset-y-0 after:-left-[22px] after:-right-5 after:-z-10 after:bg-indigo-50`
                        : ""
                    }`}
                  >
                    <p>{formatDate(resident.created_at)}</p>

                    <div className="flex flex-col min-w-0">
                      <p>{name(resident)}</p>
                      <p className="text-gray-400 truncate">{resident.email || "No email"}</p>
                    </div>

                    {isSelected && (
                      <div className="grid grid-cols-[1fr_1fr] gap-2 text-white relative">
                        {pendingAction && (
                          <>
                            <div
                              className="fixed inset-0 z-100"
                              onClick={(e) => {
                                e.stopPropagation();
                                closeAction();
                              }}
                              onWheel={(e) => e.stopPropagation()}
                            />
                            <div
                              className="fixed right-5 top-6 mb-2 w-120 bg-white border flex flex-col text-indigo-700 border-gray-200 rounded-lg shadow-xl z-110 p-4 gap-3"
                              onClick={(e) => e.stopPropagation()}
                              onWheel={(e) => e.stopPropagation()}
                            >
                              {pendingAction === "approve" ? (
                                <>
                                  <p className="font-bold flex flex-row w-full gap-2 items-center">
                                    <DynamicIcon name="square-pen" className="p-0.5" strokeWidth={2.6} />
                                    Accept this resident?
                                  </p>
                                  <div className="grid grid-cols-[1fr_1fr] w-full py-1 gap-4">
                                    <button
                                      className="bg-gray-200 py-2 rounded-md text-gray-600 hover:bg-gray-300 cursor-pointer"
                                      onClick={closeAction}
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      disabled={isBusy}
                                      className="bg-indigo-800 py-2 rounded-md text-white hover:bg-indigo-900 cursor-pointer disabled:opacity-50"
                                      onClick={handleConfirm}
                                    >
                                      {isBusy ? "Working…" : "Confirm"}
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <p className="font-bold flex flex-row w-full gap-2 items-center text-red-600">
                                    <DynamicIcon name="gavel" className="p-0.5" strokeWidth={2.6} />
                                    Reason for rejection
                                  </p>
                                  <textarea
                                    className="w-full resize-none h-35 text-gray-900 bg-indigo-50 p-3 rounded-lg ring-0 outline-none border-2 border-indigo-100"
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    placeholder="Type a reason..."
                                  />
                                  <div className="grid grid-cols-[1fr_1fr] w-full py-1 gap-4">
                                    <button
                                      className="bg-gray-200 py-2 rounded-md text-gray-600 hover:bg-gray-300 cursor-pointer"
                                      onClick={closeAction}
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      disabled={isBusy || !reason.trim()}
                                      className="bg-red-600 py-2 rounded-md text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                                      onClick={handleConfirm}
                                    >
                                      {isBusy ? "Working…" : "Confirm"}
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </>
                        )}

                        <button
                          disabled={isBusy}
                          title="Accept"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingAction("approve");
                            setReason("");
                          }}
                          className="flex justify-center bg-green-400 py-2 rounded-md border-2 border-green-600 cursor-pointer hover:bg-green-500 disabled:opacity-50"
                        >
                          <DynamicIcon name="check" className="text-green-50" strokeWidth={2.2} />
                        </button>
                        <button
                          disabled={isBusy}
                          title="Reject"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingAction("reject");
                            setReason("");
                          }}
                          className="flex justify-center bg-red-400 py-2 rounded-md border-2 border-red-600 cursor-pointer hover:bg-red-500 disabled:opacity-50"
                        >
                          <DynamicIcon name="x" className="text-red-50" strokeWidth={2.2} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Full profile panel */}
      <div className="gap-7 grid-rows-[1fr] hidden xl:grid overflow-y-scroll h-full">
        <div className={`${screenContentWindowClass} divide-y`}>
          {!selectedResident ? (
            <p className="text-gray-400">Select a resident to see their details.</p>
          ) : (
            <div className="flex flex-col gap-4 text-indigo-900">
              <div className="flex flex-col gap-3">
                <div className="flex flex-row items-center text-indigo-800 font-bold gap-3">
                  <DynamicIcon name="file-user" strokeWidth={2.3} />
                  <p>General Information</p>
                </div>
                <p className="text-gray-300">Resident ID: #{selectedResident.id}</p>
                <p>
                  <span className="font-semibold">Name: </span>
                  <span>{name(selectedResident)}</span>
                </p>
                <p>
                  <span className="font-semibold">Age: </span>
                  <span>{selectedResident.age ?? "N/A"}</span>
                </p>
                <p>
                  <span className="font-semibold">Sex: </span>
                  <span>{selectedResident.gender || "N/A"}</span>
                </p>
                <p>
                  <span className="font-semibold">Phone Number: </span>
                  <span>{selectedResident.phone_number || "N/A"}</span>
                </p>
                <p>
                  <span className="font-semibold">Address: </span>
                  <span>{selectedResident.address_info?.current_address || "N/A"}</span>
                </p>
                <p>
                  <span className="font-semibold">Permanent: </span>
                  <span>
                    {selectedResident.address_info?.has_permanent_address ? "Yes" : "No"}
                  </span>
                </p>

                <div className="flex flex-row">
                  <p className="font-semibold">Proof of Accommodation:</p>
                  {proofUrl && (
                    <button
                      className="ml-auto"
                      title="Click to enlarge"
                      onClick={() => setIsLightboxOpen(true)}
                    >
                      <DynamicIcon name="maximize-2" className="p-1 cursor-pointer" strokeWidth={2.2} />
                    </button>
                  )}
                </div>
                <div className="w-full h-65 bg-indigo-50 border-1 border-indigo-200 rounded-lg p-3">
                  {!proofPath ? (
                    <p className="m-0 text-xs italic text-gray-400">No document submitted.</p>
                  ) : loadingProof ? (
                    <p className="m-0 text-xs text-gray-400">Loading document...</p>
                  ) : proofUrl ? (
                    <img
                      src={proofUrl}
                      alt="Proof of Accommodation"
                      onClick={() => setIsLightboxOpen(true)}
                      title="Click to enlarge"
                      className="w-full h-full object-contain cursor-zoom-in"
                    />
                  ) : (
                    <p className="m-0 text-xs text-red-500">Unable to load document.</p>
                  )}
                </div>
              </div>

              <hr className="my-4 border border-gray-100 rounded-full" />

              <div className="flex flex-col gap-3">
                <div className="flex flex-row items-center text-indigo-800 font-bold gap-3">
                  <DynamicIcon name="activity" strokeWidth={2.3} />
                  <p>Medical History</p>
                </div>
                <p>
                  <span className="font-semibold">History declared: </span>
                  <span>{selectedResident.medical_info?.has_history ? "Yes" : "None"}</span>
                </p>
                <div className="w-full bg-indigo-50 border border-indigo-200 rounded-lg p-3 px-8">
                  <ul className="list-disc">
                    <li>{selectedResident.medical_info?.medical_description || "None listed"}</li>
                  </ul>
                </div>
                <p>
                  <span className="font-semibold">Emergency Contact Person: </span>
                  <span>{selectedResident.medical_info?.emergency_person || "N/A"}</span>
                </p>
                <p>
                  <span className="font-semibold">Emergency Contact Phone: </span>
                  <span>{selectedResident.medical_info?.emergency_contact_number || "N/A"}</span>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Lightbox */}
      {isLightboxOpen && proofUrl && (
        <div
          onClick={() => setIsLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-xs cursor-zoom-out"
        >
          <div className="relative w-full h-full flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={() => setIsLightboxOpen(false)}
              className="fixed top-4 right-5 z-60 px-4 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-sm font-semibold cursor-pointer border-0 shadow-lg"
            >
              ✕ Close
            </button>
            <img
              src={proofUrl}
              alt="Proof of Accommodation Full Size"
              onClick={(e) => e.stopPropagation()}
              className="w-[94vw] h-[88vh] object-contain rounded-lg cursor-default"
            />
          </div>
        </div>
      )}
    </div>
  );
}
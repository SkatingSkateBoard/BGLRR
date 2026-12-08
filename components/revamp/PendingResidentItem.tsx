import { DynamicIcon } from "lucide-react/dynamic";
import { useState, useRef, useLayoutEffect } from "react";

export function PendingResidentItem({
  id,
  isSelected,
  onSelect,
  onUpdateStatus,
}: {
  id: number;
  isSelected: boolean;
  onSelect: (id: number) => void;
  onUpdateStatus: (id: number, status: "Accepted" | "Rejected") => void;
}) {
  const truncate = (text: string, max: number) =>
    text.length > max ? text.slice(0, max) + "..." : text;

  const [doConfirm, setConfirmation] = useState<string[]>([]);
  const toggleConfirmationWindow = (option: string) =>
    setConfirmation((prev) =>
      prev.includes(option)
        ? prev.filter((o) => o !== option)
        : [...prev, option],
    );

  const [pendingAction, setPendingAction] = useState<
    "Accepted" | "Rejected" | null
  >(null);

  const [rejectReason, setRejectReason] = useState("");

  const [showConfirmationWindow, setShowConfirmationWindow] = useState(false);
  const closeConfirmation = () => {
    setPendingAction(null);
    setRejectReason("");
  };

  const buttonsRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!pendingAction || !buttonsRef.current || !windowRef.current) return;
    const btn = buttonsRef.current.getBoundingClientRect();
    const win = windowRef.current.getBoundingClientRect();
    const margin = 8;

    const spaceBelow = window.innerHeight - btn.bottom;
    const top =
      spaceBelow >= win.height + margin
        ? btn.bottom + margin // fits below
        : btn.top - win.height - margin; // flip above

    const left = btn.right - win.width; // right edges aligned

    setPos({
      top: Math.max(margin, top),
      left: Math.max(margin, left),
    });
  }, [pendingAction]);

  const pendingListClass = `
    grid grid-cols-[0.6fr_1.5fr_0.60fr] items-center py-3 shrink-0 grow-0
    text-gray-600 w-full text-left hover:bg-gray-50
    `;

  const pendingListActiveClass = `
    relative isolate
    relative before:content-[''] before:absolute before:top-0 before:h-full
    before:w-[5px] before:-left-[19px] before:bg-indigo-700
    after:content-[''] after:absolute after:inset-y-0
    after:-left-[22px] after:-right-5 after:-z-10 after:bg-indigo-50
  `;

  const judgementButtonClass = `
   grid grid-cols-[1fr_1fr] gap-2 text-white
  `;

  const acceptButtonClass = `
    flex justify-center bg-green-400 py-2 rounded-md border-2 border-green-600
    cursor-pointer hover:bg-green-500
  `;

  const rejectButtonClass = `
    flex justify-center bg-red-400 py-2 rounded-md border-2 border-red-600
    cursor-pointer hover:bg-red-500
  `;

  const confirmationFloatingWindowClass = `
    fixed right-5 top-6 mb-2 w-120 bg-white border
    flex flex-col text-indigo-700
    border-gray-200 rounded-lg shadow-xl z-110 p-4 gap-3
  `;

  const confirmationFloatingWindowContentClass = `
    flex flex-row
  `;

  const confirmTextClass = `
    font-bold flex flex-row w-full gap-2 items-center
  `;

  const confirmButtonsRowClass = `
    grid grid-cols-[1fr_1fr] w-full py-1 gap-4
  `;

  const confirmCancelButtonClass = `
    bg-gray-200 py-2 rounded-md text-gray-600
    hover:bg-gray-300 cursor-pointer
  `;

  const confirmAcceptButtonClass = `
    bg-indigo-800 py-2 rounded-md text-white
    hover:bg-indigo-900 cursor-pointer
  `;

  const confirmRejectButtonClass = `
    bg-red-600 py-2 rounded-md text-white
    hover:bg-red-700 cursor-pointer
  `;

  const rejectReasonLabelClass = `
    
  `;

  const rejectReasonInputClass = `
    w-full resize-none h-35 text-indigo
    bg-indigo-50 p-3 rounded-lg ring-0 outline-none border-2 border-indigo-100
  `;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(id)}
      className={`${pendingListClass} ${isSelected ? pendingListActiveClass : ""}`}
    >
      <p>Dec. 23, 2026</p>
      <div className="flex flex-col">
        <p>Juan Dela Dela Cuz</p>
        <p className="text-gray-400 truncate">
          juan.p.p.p.p.delacruz@gmail.com
        </p>
      </div>
      {isSelected && (
        <div ref={buttonsRef} className={`${judgementButtonClass} relative`}>
          {pendingAction && (
            <>
              <div
                className="fixed inset-0 z-100"
                onClick={(e) => {
                  e.stopPropagation();
                  closeConfirmation();
                }}
                onWheel={(e) => e.stopPropagation()}
              />
              <div
                ref={windowRef}
                className={confirmationFloatingWindowClass}
                style={{ top: pos.top, left: pos.left }}
                onClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                {pendingAction === "Accepted" && (
                  <>
                    <p className={confirmTextClass}>
                      <DynamicIcon
                        name="square-pen"
                        className="p-0.5"
                        strokeWidth={2.6}
                      />
                      Accept this resident?
                    </p>
                    <div className={confirmButtonsRowClass}>
                      <button
                        className={confirmCancelButtonClass}
                        onClick={closeConfirmation}
                      >
                        Cancel
                      </button>
                      <button
                        className={confirmAcceptButtonClass}
                        onClick={() => {
                          // onUpdateStatus(id, "Accepted");
                          closeConfirmation();
                        }}
                      >
                        Confirm
                      </button>
                    </div>
                  </>
                )}

                {pendingAction === "Rejected" && (
                  <>
                    <p className={`${confirmTextClass} text-red-600`}>
                      <DynamicIcon
                        name="gavel"
                        className="p-0.5"
                        strokeWidth={2.6}
                      />
                      Reason for rejection
                    </p>
                    <label>
                      <textarea
                        className={rejectReasonInputClass}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Type a reason..."
                      />
                    </label>
                    <div className={confirmButtonsRowClass}>
                      <button
                        className={confirmCancelButtonClass}
                        onClick={closeConfirmation}
                      >
                        Cancel
                      </button>
                      <button
                        className={confirmRejectButtonClass}
                        onClick={() => {
                          // onUpdateStatus(id, "Rejected");
                          // rejectReason holds the typed text
                          closeConfirmation();
                        }}
                      >
                        Confirm
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
          <button
            className={acceptButtonClass}
            onClick={(e) => {
              e.stopPropagation();
              setPendingAction("Accepted");
            }}
          >
            <DynamicIcon
              name="check"
              className="text-green-50"
              strokeWidth={2.2}
            />
          </button>
          <button
            className={rejectButtonClass}
            onClick={(e) => {
              e.stopPropagation();
              setPendingAction("Rejected");
            }}
          >
            <DynamicIcon name="x" className="text-red-50" strokeWidth={2.2} />
          </button>
        </div>
      )}
    </div>
  );
}

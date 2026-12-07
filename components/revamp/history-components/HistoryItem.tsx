  export function HistoryItem({
    id,
    isSelected,
    onSelect,
  }: {
    id: number;
    isSelected: boolean;
    onSelect: (id: number) => void;
  }) {
    const truncate = (text: string, max: number) =>
      text.length > max ? text.slice(0, max) + "..." : text;

    const historyListClass = `
          grid grid-cols-[0.8fr_1fr_1.5fr_1.5fr] items-center  py-3 shrink-0 grow-0
          text-gray-600 w-full text-left cursor-pointer hover:bg-gray-50
      `;

    const historyListActiveClass = `
          relative isolate
          relative before:content-[''] before:absolute before:top-0 before:h-full
          before:w-[5px] before:-left-[19px] before:bg-indigo-700
          after:content-[''] after:absolute after:inset-y-0
          after:-left-[22px] after:-right-5 after:-z-10 after:bg-indigo-50
    `;

    const listSummaryTitleClass = `
          font-semibold text-gray-700
      `;

    const listSummaryDescClass = `
          text-gray-400 truncate
      `;

    return (
      <button
        onClick={() => onSelect(id)}
        className={`${historyListClass} ${isSelected ? historyListActiveClass : ""}`}
      >
        <p>01/24/2026</p>
        <div className="flex flex-col">
          <p>Log #99</p>
          <p className="text-gray-400">Req #10</p>
        </div>
        <div className="flex flex-col min-w-0">
          <p className={listSummaryTitleClass}>Summary_Report - HIGH</p>
          <p className={listSummaryDescClass}>
            report - high i am making it longer for no reason blah blah blah lorem
            ipsum
          </p>
        </div>
        <div className="flex justify-end flex-col items-end">
          <p>Juan P. Dela Cruz Juan</p>
          <p className="text-gray-400">Ref #10</p>
        </div>
      </button>
    );
  }

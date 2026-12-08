export function RequiredMark() {
  return (
    <span className="ml-0.5 text-red-600" aria-hidden="true">
      *
    </span>
  );
}

export function RequiredNote() {
  return (
    <p className="mb-3 text-xs font-medium text-slate-500">
      <span className="text-red-600">*</span> Required
    </p>
  );
}
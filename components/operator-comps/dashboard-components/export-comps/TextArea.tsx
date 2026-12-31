interface TextAreaProps {
  placeholder: string;
}

export function TextArea({ placeholder }: TextAreaProps) {
  const TEXT_AREA_STYLE = `
        w-full rounded-md border-1 border-solid border-gray-400 p-2
        focus-within:border-indigo-900
    `;

  return (
    <div className={`${TEXT_AREA_STYLE}`}>
      <textarea
        id="filename"
        rows={1}
        placeholder={placeholder}
        className="w-full resize-none border-none bg-transparent p-0 outline-none focus:ring-0"
      />
    </div>
  );
}

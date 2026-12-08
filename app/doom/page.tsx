"use client";

import { useEffect, useRef } from "react";

export default function DoomPage() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Load the stylesheet
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://v8.js-dos.com/latest/js-dos.css";
    document.head.appendChild(link);

    // Load the script, then start the game
    const script = document.createElement("script");
    script.src = "https://v8.js-dos.com/latest/js-dos.js";
    script.onload = () => {
      // @ts-ignore: Dos is a global from js-dos.js
      window.Dos(ref.current!, {
        url: "/doom.jsdos",
      });
    };
    document.body.appendChild(script);

    return () => {
      link.remove();
      script.remove();
    };
  }, []);

  return (
    <main className="w-screen h-screen bg-black">
      <div ref={ref} className="w-full h-full" />
    </main>
  );
}
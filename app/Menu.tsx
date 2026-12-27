"use client";
import { type ReactNode, useEffect, useRef, useState } from "react";

/** A button that opens a small panel. It closes on Escape or a click outside. */
export default function Menu({ title, label, children }: { title: ReactNode; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", click); document.removeEventListener("keydown", key); };
  }, [open]);
  return <div className="menu" ref={box}>
    <button type="button" className="control" aria-expanded={open} onClick={() => setOpen(!open)}>{title}</button>
    {open && <div className="panel" role="group" aria-label={label}>{children}</div>}
  </div>;
}

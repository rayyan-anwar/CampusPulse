"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Palette, Sun } from "lucide-react";

type Mode = "light" | "dark" | "system";
type Accent = "blue" | "emerald" | "violet" | "rose";

const accents: Accent[] = ["blue", "emerald", "violet", "rose"];

export default function ThemeControl() {
  const [mode, setMode] = useState<Mode>("system");
  const [accent, setAccent] = useState<Accent>("blue");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const savedMode = localStorage.getItem("campuspulse-theme") as Mode | null;
    const savedAccent = localStorage.getItem("campuspulse-accent") as Accent | null;
    if (savedMode && ["light", "dark", "system"].includes(savedMode)) setMode(savedMode);
    if (savedAccent && accents.includes(savedAccent)) setAccent(savedAccent);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => root.dataset.theme = mode === "system"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : mode;
    root.dataset.accent = accent;
    apply();
    localStorage.setItem("campuspulse-theme", mode);
    localStorage.setItem("campuspulse-accent", accent);
    if (mode !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [mode, accent]);

  const modes: { value: Mode; label: string; Icon: typeof Sun }[] = [
    { value: "light", label: "Light", Icon: Sun },
    { value: "dark", label: "Dark", Icon: Moon },
    { value: "system", label: "System", Icon: Monitor },
  ];

  return <div className="theme-control">
    {open && <section className="theme-popover" aria-label="Appearance settings">
      <div className="theme-popover-heading"><strong>Appearance</strong><span>Personalize your portal</span></div>
      <div className="theme-mode-list" role="group" aria-label="Color mode">
        {modes.map(({ value, label, Icon }) => <button key={value} type="button" className={mode === value ? "theme-mode active" : "theme-mode"} onClick={() => setMode(value)} aria-pressed={mode === value}><Icon size={15}/>{label}</button>)}
      </div>
      <div className="theme-accent-label">Accent colour</div>
      <div className="theme-accent-list" role="group" aria-label="Accent colour">
        {accents.map(color => <button key={color} type="button" className={`accent-swatch accent-${color} ${accent === color ? "selected" : ""}`} onClick={() => setAccent(color)} aria-label={color} aria-pressed={accent === color}/>)}
      </div>
    </section>}
    <button className="theme-trigger" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-label="Open appearance settings"><Palette size={18}/><span>Theme</span></button>
  </div>;
}

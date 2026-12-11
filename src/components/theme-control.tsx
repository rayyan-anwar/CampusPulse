"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Palette, Sun, Type, Contrast } from "lucide-react";

type Mode = "light" | "dark" | "system";
type Accent = "blue" | "emerald" | "violet" | "rose" | "custom";
const accents: Accent[] = ["blue", "emerald", "violet", "rose", "custom"];
const validModes: Mode[] = ["light", "dark", "system"];

export default function ThemeControl() {
  const [mode, setMode] = useState<Mode>("system");
  const [accent, setAccent] = useState<Accent>("blue");
  const [customAccent, setCustomAccent] = useState("#315f8c");
  const [surface, setSurface] = useState("#f4f2ed");
  const [fontScale, setFontScale] = useState(100);
  const [highContrast, setHighContrast] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const read = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
      const value = localStorage.getItem(key);
      return value && allowed.includes(value as T) ? value as T : fallback;
    };
    setMode(read("campuspulse-theme", validModes, "system"));
    setAccent(read("campuspulse-accent", accents, "blue"));
    setCustomAccent(localStorage.getItem("campuspulse-custom-accent") || "#315f8c");
    setSurface(localStorage.getItem("campuspulse-surface") || "#f4f2ed");
    setFontScale(Math.min(120, Math.max(90, Number(localStorage.getItem("campuspulse-font-scale")) || 100)));
    setHighContrast(localStorage.getItem("campuspulse-contrast") === "true");
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const applyMode = () => {
      root.dataset.theme = mode === "system"
        ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
        : mode;
    };
    root.dataset.accent = accent;
    root.dataset.contrast = highContrast ? "high" : "normal";
    root.style.setProperty("--user-accent", accent === "custom" ? customAccent : "");
    root.style.setProperty("--user-surface", surface);
    root.style.setProperty("--font-scale", String(fontScale / 100));
    applyMode();

    localStorage.setItem("campuspulse-theme", mode);
    localStorage.setItem("campuspulse-accent", accent);
    localStorage.setItem("campuspulse-custom-accent", customAccent);
    localStorage.setItem("campuspulse-surface", surface);
    localStorage.setItem("campuspulse-font-scale", String(fontScale));
    localStorage.setItem("campuspulse-contrast", String(highContrast));

    if (mode !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", applyMode);
    return () => media.removeEventListener("change", applyMode);
  }, [mode, accent, customAccent, surface, fontScale, highContrast]);

  const modes = [
    { value: "light" as const, label: "Light", Icon: Sun },
    { value: "dark" as const, label: "Dark", Icon: Moon },
    { value: "system" as const, label: "System", Icon: Monitor },
  ];

  return (
    <div className="theme-control">
      {open && (
        <section className="theme-popover" aria-label="Appearance settings">
          <div className="theme-popover-heading">
            <strong>Display preferences</strong>
            <span>Changes are saved on this device.</span>
          </div>
          <div className="theme-section-label">COLOUR MODE</div>
          <div className="theme-mode-list" role="group" aria-label="Colour mode">
            {modes.map(({ value, label, Icon }) => (
              <button key={value} type="button" className={mode === value ? "theme-mode active" : "theme-mode"} onClick={() => setMode(value)} aria-pressed={mode === value}>
                <Icon size={15} />{label}
              </button>
            ))}
          </div>
          <div className="theme-section-label">ACCENT PALETTE</div>
          <div className="theme-accent-list" role="group" aria-label="Accent palette">
            {accents.map(color => (
              <button key={color} type="button" className={`accent-swatch accent-${color} ${accent === color ? "selected" : ""}`} onClick={() => setAccent(color)} aria-label={color === "custom" ? "Custom accent" : color} aria-pressed={accent === color} />
            ))}
          </div>
          {accent === "custom" && <label className="theme-setting">Custom accent <input aria-label="Custom accent colour" type="color" value={customAccent} onChange={event => setCustomAccent(event.target.value)} /></label>}
          <label className="theme-setting">Surface colour <input aria-label="Surface colour" type="color" value={surface} onChange={event => setSurface(event.target.value)} /></label>
          <div className="theme-setting-heading"><Type size={14} /> <span>Interface text size</span><strong>{fontScale}%</strong></div>
          <input className="theme-range" aria-label="Interface text size" type="range" min="90" max="120" step="5" value={fontScale} onChange={event => setFontScale(Number(event.target.value))} />
          <label className="theme-contrast">
            <span><Contrast size={15} /> Higher contrast</span>
            <input type="checkbox" checked={highContrast} onChange={event => setHighContrast(event.target.checked)} />
          </label>
        </section>
      )}
      <button className="theme-trigger" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-label="Open appearance settings">
        <Palette size={18} /><span>Appearance</span>
      </button>
    </div>
  );
}

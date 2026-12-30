"use client";

import { useLayoutEffect } from "react";
import { DARK_MAC } from "@/lib/look";

const root = () => document.documentElement;
function picked() {
  try {
    return localStorage.getItem("look");
  } catch {
    return null;
  }
}

/** Swaps light and dark, and remembers the choice. Until it's pressed, Jobtrack follows the Mac. */
export function LookButton() {
  useLayoutEffect(() => {
    const mac = matchMedia(DARK_MAC);
    const show = () => { root().dataset.look = picked() || (mac.matches ? "dark" : "light"); };
    show(); // In development, React clears what the script in <head> set.
    mac.addEventListener("change", show);
    return () => mac.removeEventListener("change", show);
  }, []);

  const swap = () => {
    const next = root().dataset.look === "dark" ? "light" : "dark";
    root().dataset.look = next;
    try {
      localStorage.setItem("look", next);
    } catch {} // It still changes, but only until the page is loaded again.
  };
  // Only one icon shows at a time, and its title names the button.
  return (
    <button type="button" className="look" onClick={swap}>
      <svg className="moon" role="img" viewBox="0 0 24 24"><title>Use dark</title><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /></svg>
      <svg className="sun" role="img" viewBox="0 0 24 24"><title>Use light</title><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>
    </button>
  );
}

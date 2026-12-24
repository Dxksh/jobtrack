"use client";

import { useState } from "react";

export function Copy({ text, label = "Copy", className = "plain" }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
    setTimeout(() => setCopied(""), 1500);
  }
  return <button type="button" className={className} onClick={copy}><span aria-live="polite">{copied === "yes" ? "Copied" : copied === "no" ? "Couldn’t copy" : label}</span></button>;
}

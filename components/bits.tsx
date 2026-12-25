"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { STEPS, stepsDone } from "@/lib/progress";
import type { Stage } from "@/lib/types";

/** With `instead`, the button runs that rather than its form's own action, and the fields can be empty. */
export function Submit({ children, className = "primary", instead }: { children: React.ReactNode; className?: string; instead?: () => Promise<void> }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending} formAction={instead} formNoValidate={!!instead}>{children}</button>;
}

/** Reloads the page's data every two seconds while Claude is working. */
export function Watch() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

/** Asks once more, in place, before doing something that can't be undone. */
export function ConfirmButton({ label, confirm, action, className = "text" }: { label: string; confirm: string; action: () => Promise<void>; className?: string }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  if (!asking) return <button type="button" className={className} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="row">
      <button type="button" className="plain danger" disabled={pending} onClick={() => start(action)}>{confirm}</button>
      <button type="button" className="text" onClick={() => setAsking(false)}>Keep it</button>
    </span>
  );
}

/** How far a job has got. The stage is always written beside it. */
export function Progress({ stage }: { stage: Stage }) {
  return <span className="progress" aria-hidden="true">{Array.from({ length: STEPS }, (_, i) => <i key={i} className={i < stepsDone(stage) ? "on" : ""} />)}</span>;
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";

export function Submit({ children, className = "primary" }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending}>{children}</button>;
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
export function ConfirmButton({ label, confirm, action }: { label: string; confirm: string; action: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  if (!asking) return <button type="button" className="text" onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="row">
      <button type="button" className="plain danger" disabled={pending} onClick={() => start(action)}>{confirm}</button>
      <button type="button" className="text" onClick={() => setAsking(false)}>Keep it</button>
    </span>
  );
}

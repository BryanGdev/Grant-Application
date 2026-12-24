"use client";

import { useState } from "react";
import { Bell, X } from "lucide-react";

export default function PlanNotification() {
  const [open, setOpen] = useState(false);

  return <div className="plan-notifications" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (event.key === "Escape") {
      setOpen(false);
      event.currentTarget.querySelector<HTMLButtonElement>(".notification")?.focus();
    }
  }}>
    <button type="button" className="icon notification" aria-label="Notifications" aria-expanded={open} aria-controls="plan-notification-panel" onClick={() => setOpen((value) => !value)}><Bell size={18} /></button>
    {open && <section id="plan-notification-panel" className="notification-panel" aria-label="Notifications">
      <div className="notification-heading"><strong>Notifications</strong><button type="button" className="icon" aria-label="Close notifications" onClick={() => setOpen(false)}><X size={16} /></button></div>
      <strong>Plan status unavailable</strong>
      <p>Free and Pro plans and trials are not available yet. No plan or trial has been assigned to your organization.</p>
    </section>}
  </div>;
}

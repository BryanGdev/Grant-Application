"use client";

import { useEffect, useState } from "react";
import { Activity, ArrowUpRight, CalendarDays, FileCheck2, Gauge, Search, Sparkles } from "lucide-react";
import { PipelineSchema, STAGE_LABELS, pipelineStats, upcomingDeadlines, type PipelineItem } from "@/lib/pipeline";

const REFRESH_MS = 60_000;
const TONES = ["coral", "green", "blue"] as const;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: value >= 100_000 ? "compact" : "standard", maximumFractionDigits: value >= 100_000 ? 1 : 0 }).format(value);
const initials = (text: string) => text.split(/\s+/).filter((word) => /^[A-Za-z0-9]/.test(word)).slice(0, 3).map((word) => word[0].toUpperCase()).join("") || "—";
const dayLabel = (days: number) => days === 0 ? "today" : days === 1 ? "1 day" : `${days} days`;


export default function OverviewDashboard({ name, refreshKey, pending, goTo }: { name: string; refreshKey: number; pending: boolean; goTo: (view: string) => void }) {
  const [items, setItems] = useState<PipelineItem[] | null>(null);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (pending) return;
    const controller = new AbortController();
    const load = () => {
      fetch("/api/pipeline", { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          const body = await response.json();
          if (!response.ok) throw new Error(body.error || "Could not load your pipeline.");
          return PipelineSchema.parse(body.items);
        })
        .then((parsed) => { setItems(parsed); setError(""); setUpdated(new Date()); setNow(new Date()); })
        .catch((cause) => {
          if (controller.signal.aborted) return;
          setError(cause instanceof Error ? cause.message : "Could not load your pipeline.");
        });
    };
    const refresh = () => { if (document.visibilityState === "visible") load(); };
    load();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); };
  }, [refreshKey, pending]);

  const list = items ?? [];
  const stats = pipelineStats(list);
  const upcoming = upcomingDeadlines(list, now, 365);
  const next = upcoming[0];
  const active = list.filter((item) => !["awarded", "declined"].includes(item.stage))
    .sort((a, b) => (a.deadline ?? "9999-12-31").localeCompare(b.deadline ?? "9999-12-31"));
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = name.trim().split(/\s+/)[0] || "there";

  const soon = upcoming.find(({ days }) => days <= 14);
  const inReview = list.find((item) => item.stage === "in_review");
  const prospect = list.find((item) => item.stage === "prospect");
  const recommendation = soon
    ? { title: `Prepare “${soon.item.title}”`, text: `The deadline is in ${dayLabel(soon.days)} and it is still in ${STAGE_LABELS[soon.item.stage].toLowerCase()}.`, action: "Open pipeline", view: "Opportunity pipeline" }
    : inReview
      ? { title: `Complete the review of “${inReview.title}”`, text: "This opportunity is waiting for an internal review decision.", action: "Open pipeline", view: "Opportunity pipeline" }
      : prospect
        ? { title: `Evaluate “${prospect.title}”`, text: "Confirm eligibility before deciding whether to pursue this opportunity.", action: "Open pipeline", view: "Opportunity pipeline" }
        : list.length === 0
          ? { title: "Find your first opportunities", text: "Search for grants and add the ones worth pursuing to your pipeline.", action: "Find opportunities", view: "Grant discovery" }
          : null;

  return <>
    <div className="overview-intro"><div><label className="eyebrow-label">{now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).toUpperCase()}</label><h2>{greeting}, {firstName}</h2><p>Here’s the funding work that needs your attention.</p></div><button className="action-primary" onClick={() => goTo("Grant discovery")}><Search size={16} /> Find opportunities</button></div>
    {error && <p className="ai-error" role="alert">{error} {items && "Showing the last data we loaded."}</p>}
    {!items && !error && <p role="status">Loading your pipeline…</p>}
    <div className="metrics">
      <article><label>Active opportunities<Search size={16} /></label><strong>{stats.totalActive}</strong><small>{stats.byStage.prospect} prospects · {stats.byStage.evaluating} evaluating</small></article>
      <article><label>Ready to review<FileCheck2 size={16} /></label><strong>{stats.byStage.in_review}</strong><small>{stats.byStage.drafting} in drafting</small></article>
      <article><label>Funding awarded<Gauge size={16} /></label><strong>{money(stats.awardedFunding)}</strong><small>{stats.requestedFunding > 0 ? `${money(stats.requestedFunding)} requested · evidence recorded` : "Only evidence-backed awards counted"}</small></article>
      <article><label>Next deadline<CalendarDays size={16} /></label>{next ? <><strong>{next.days} <em>days</em></strong><small>{next.item.title.slice(0, 40)} · {next.item.deadline}</small></> : <><strong>—</strong><small>No upcoming deadlines</small></>}</article>
    </div>
    <div className="overview-grid">
      <section className="surface"><div className="surface-heading"><div><h3>Active grant work</h3><p>{active.length} {active.length === 1 ? "project" : "projects"} moving through your pipeline</p></div><button className="inline-link" onClick={() => goTo("Opportunity pipeline")}>View pipeline <ArrowUpRight size={14} /></button></div>
        {active.length === 0 ? <p className="live-hint">Nothing in progress yet. Add opportunities from Grant discovery or Live search.</p> : active.slice(0, 3).map((item, index) => <div className="compact-project" key={item.id}><div className={`funder ${TONES[index % TONES.length]}`}>{initials(item.funder || item.title)}</div><div><b>{item.title}</b><span>{STAGE_LABELS[item.stage]} · {item.deadline ?? "No deadline"}</span></div><button aria-label={`Open ${item.title}`} onClick={() => goTo("Opportunity pipeline")}><ArrowUpRight size={15} /></button></div>)}
      </section>
      <section className="surface attention"><div className="surface-heading"><div><h3>Coming up</h3><p>Keep these dates on your radar</p></div><CalendarDays size={17} /></div>
        {upcoming.length === 0 ? <p className="live-hint">No deadlines in the next year.</p> : upcoming.slice(0, 3).map(({ item, days }) => {
          const [, month, day] = (item.deadline ?? "").split("-");
          return <div className="attention-row" key={item.id}><b className="date-tile"><small>{MONTHS[Number(month) - 1]}</small>{day}</b><span><strong>{item.title}</strong><small>Application deadline · {dayLabel(days)}</small></span></div>;
        })}
      </section>
    </div>
    {recommendation && <section className="surface recommendation"><div className="recommendation-icon"><Sparkles size={17} /></div><div><span>RECOMMENDED NEXT STEP</span><h3>{recommendation.title}</h3><p>{recommendation.text}</p></div><button onClick={() => goTo(recommendation.view)}>{recommendation.action} <ArrowUpRight size={14} /></button></section>}
    <p className="live-hint"><Activity size={12} /> {updated ? `Live from your pipeline · updated ${updated.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} · refreshes every minute` : "Waiting for pipeline data"}</p>
  </>;
}

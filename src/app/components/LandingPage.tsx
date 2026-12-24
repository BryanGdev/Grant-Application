"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, ArrowRight, ArrowUpRight, Check, FileText, Globe2, HeartHandshake, Search, ShieldCheck, Sparkles, Users } from "lucide-react";
import "./landing.css";

const STEPS = [
  { id: "discover", label: "Discover", icon: Search, title: "Matched opportunities", note: "Ranked for fit · eligibility shown separately",
    rows: [["HHS", "Youth Mentoring & Community Resilience", "Federal · due Nov 18", "94", "Needs verification"], ["KFW", "Community Leadership Fund", "Foundation · due Dec 02", "87", "Potentially eligible"], ["WTG", "Research-Practice Partnerships", "Foundation · due Jan 14", "72", "Needs verification"]] },
  { id: "draft", label: "Draft", icon: Sparkles, title: "Grant Studio", note: "AI prepares · your team approves",
    rows: [["1", "Requirements analyzed", "12 requirements found in the RFP", "done", ""], ["2", "Project description drafted", "Grounded in your organization profile", "done", ""], ["3", "Review before submission", "A person signs off on every proposal", "wait", ""]] },
  { id: "track", label: "Track", icon: Activity, title: "Opportunity pipeline", note: "Submitted and awarded need evidence",
    rows: [["PR", "Prospect", "6 opportunities", "6", ""], ["DR", "Drafting", "3 opportunities", "3", ""], ["SB", "Submitted", "Confirmation on file", "2", ""]] },
] as const;

const MARQUEE = ["Live Grants.gov search", "Funder research", "AI proposal drafting", "RFP analysis", "Evidence-backed tracking", "Raisely campaigns", "Team permissions", "Human approval"];

function CountUp({ to, suffix = "", prefix = "", duration = 1400 }: { to: number; suffix?: string; prefix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (reduced) { setValue(to); return; }
      const start = performance.now();
      const tick = (time: number) => {
        const progress = Math.min(1, (time - start) / duration);
        setValue(Math.round(to * (1 - Math.pow(1 - progress, 3))));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    observer.observe(element);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [to, duration]);
  return <span ref={ref}>{prefix}{value.toLocaleString("en-US")}{suffix}</span>;
}

export default function LandingPage({ onEnter, onSignup }: { onEnter: () => void; onSignup: () => void }) {
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    node.classList.add("kg-js");
    const items = node.querySelectorAll(".kg-reveal");
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add("in"); observer.unobserve(entry.target); }
    }), { threshold: 0.15 });
    items.forEach((item) => observer.observe(item));
    const onMove = (event: PointerEvent) => {
      node.style.setProperty("--mx", `${(event.clientX / window.innerWidth) * 100}%`);
      node.style.setProperty("--my", `${(event.clientY / window.innerHeight) * 100}%`);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => { observer.disconnect(); window.removeEventListener("pointermove", onMove); };
  }, []);

  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setStep((current) => (current + 1) % STEPS.length), 4200);
    return () => clearInterval(timer);
  }, [paused, step]);

  const active = STEPS[step];

  return <main className="kg" ref={root}>
    <div className="kg-glow" aria-hidden />
    <header className="kg-header">
      <a className="kg-brand" href="#top" aria-label="KonnectGrant home"><i><b /><b /><b /></i><span>KonnectGrant<em>.</em></span></a>
      <nav aria-label="Landing navigation"><a href="#platform">Platform</a><a href="#raisely">Raisely</a><a href="#plans">Plans</a><a href="#give-back">Give back</a><a href="#how">How it works</a></nav>
      <div className="kg-header-actions"><button className="kg-ghost" onClick={onEnter}>Sign in</button><button className="kg-cta small" onClick={onSignup}>Get started <ArrowUpRight size={14} /></button></div>
    </header>

    <section className="kg-hero" id="top">
      <div className="kg-hero-copy">
        <span className="kg-pill kg-reveal"><HeartHandshake size={14} /> A giving pledge at 5,000 Pro organizations</span>
        <h1 className="kg-reveal">Win more grants.<br /><span className="kg-gradient">Give back to the sector.</span></h1>
        <p className="kg-reveal">KonnectGrant finds the right funders for nonprofits and businesses, drafts with your verified facts, and keeps every deadline in view. And when we grow, the community shares in it.</p>
        <div className="kg-actions kg-reveal"><button className="kg-cta" onClick={onSignup}>Create your account <ArrowRight size={16} /></button><a className="kg-link" href="#give-back">See our giving pledge <span>↓</span></a></div>
        <ul className="kg-trust kg-reveal"><li><ShieldCheck size={14} /> People approve every consequential step</li><li><Check size={14} /> Eligibility never confused with match score</li></ul>
      </div>

      <div className="kg-showcase kg-reveal" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
        <div className="kg-window">
          <div className="kg-window-bar"><i /><i /><i /><span>KonnectGrant · Sample workspace</span></div>
          <div className="kg-tabs" role="tablist">{STEPS.map((item, index) => <button key={item.id} role="tab" aria-selected={index === step} className={index === step ? "on" : ""} onClick={() => setStep(index)}><item.icon size={13} /> {item.label}{index === step && !paused && <b key={step} className="kg-progress" />}</button>)}</div>
          <div className="kg-panel" key={active.id}>
            <div className="kg-panel-head"><b>{active.title}</b><small>{active.note}</small></div>
            {active.rows.map(([tag, title, meta, value, flag], index) => <div className="kg-row" style={{ animationDelay: `${index * 90}ms` }} key={title}>
              <i className={`kg-tag t${index}`}>{tag}</i><span><b>{title}</b><small>{meta}</small></span>
              {active.id === "discover" ? <><em className="kg-flag">{flag}</em><strong>{value}<small>match</small></strong></> : active.id === "draft" ? <strong className={value === "done" ? "ok" : "wait"}>{value === "done" ? <Check size={14} /> : "Your review"}</strong> : <strong>{value}</strong>}
            </div>)}
          </div>
          <div className="kg-window-foot"><span><i /> Illustrative sample records</span><span>0{step + 1} / 03</span></div>
        </div>
        <div className="kg-float a"><HeartHandshake size={14} /> 20% pledge</div>
        <div className="kg-float b"><Sparkles size={14} /> AI prepares · you decide</div>
      </div>
    </section>

    <div className="kg-marquee" aria-hidden><div className="kg-marquee-track">{[...MARQUEE, ...MARQUEE].map((text, index) => <span key={index}><i />{text}</span>)}</div></div>

    <section className="kg-section" id="platform">
      <div className="kg-head kg-reveal"><span className="kg-eyebrow">THE PLATFORM</span><h2>Everything between &ldquo;is this a fit?&rdquo; and &ldquo;we submitted.&rdquo;</h2><p>One workspace for discovery, drafting, approvals, and tracking, built so your team stays in control.</p></div>
      <div className="kg-bento">
        <article className="kg-card wide kg-reveal"><Search size={20} /><h3>Discovery you can trust</h3><p>Search live federal opportunities and research funder websites. Businesses can share a website and let AI agents find grants, investors, and similar funded companies. Every result shows why it may fit, and what still needs verifying, before you pursue it.</p><div className="kg-chips"><span>Grants.gov</span><span>Funding search</span><span>Funder research</span><span>Fit reasons</span></div></article>
        <article className="kg-card kg-reveal"><Sparkles size={20} /><h3>Grant Studio</h3><p>Analyze requirements, draft sections from your verified profile, and stress-test the proposal before it goes out.</p></article>
        <article className="kg-card kg-reveal"><Activity size={20} /><h3>Evidence-backed pipeline</h3><p>Nothing is marked submitted or awarded without a confirmation or notice on file.</p></article>
        <article className="kg-card wide kg-reveal"><Globe2 size={20} /><h3>Raisely, connected</h3><p>Link your Raisely account to see your fundraising campaigns alongside your grant work. KonnectGrant sends read requests using an encrypted administrator-level key.</p><div className="kg-chips"><span>Read requests only</span><span>Encrypted at rest</span><span>Admin-controlled</span></div><a className="kg-card-link" href="#raisely">Explore the Raisely connection <ArrowRight size={14} /></a></article>
        <article className="kg-card wide kg-reveal"><Users size={20} /><h3>Team &amp; permissions</h3><p>Invite your team and choose which features each person can use.</p></article>
        <article className="kg-card kg-reveal"><FileText size={20} /><h3>Proposal workspace</h3><p>Keep drafts, sections, and exports together and ready to review.</p></article>
      </div>
    </section>

    <section className="kg-section kg-raisely" id="raisely" aria-labelledby="raisely-heading">
      <div className="kg-raisely-intro kg-reveal">
        <span className="kg-eyebrow"><HeartHandshake size={14} /> FUNDRAISING + GRANTS</span>
        <h2 id="raisely-heading">Bring your fundraising and grant work together.</h2>
        <p>A Raisely campaign is an online fundraising page for an appeal, event, or peer-to-peer fundraiser. Your supporters can share it and donate directly through Raisely.</p>
        <p>Use Raisely to build and manage your campaign, and KonnectGrant to discover and organize grant opportunities. Connect the two to view campaign names, status, mode, and links alongside your grant work.</p>
        <div className="kg-raisely-pair" aria-label="How the platforms work together">
          <div><span>RAISELY</span><b>Fundraising campaigns</b><small>Create and manage in Raisely</small></div>
          <ArrowRight size={18} aria-hidden="true" />
          <div><span>KONNECTGRANT</span><b>Grant workspace</b><small>View campaigns on demand</small></div>
        </div>
        <a className="kg-cta kg-raisely-cta" href="https://www.raisely.com/start-free" target="_blank" rel="noopener noreferrer">Create a free Raisely account <ArrowUpRight size={16} aria-hidden="true" /><span className="kg-sr-only"> (opens in a new tab)</span></a>
        <p className="kg-raisely-fine">Raisely&apos;s core platform is free to start; payment processing fees may apply. Raisely is a separate account.</p>
      </div>
      <div className="kg-raisely-guide kg-reveal">
        <span className="kg-eyebrow">GET CONNECTED</span>
        <h3>Four steps to see your campaigns</h3>
        <ol>
          <li><span>01</span><div><b>Create your campaign</b><p>Sign up with Raisely, then create a campaign in your Raisely dashboard.</p></div></li>
          <li><span>02</span><div><b>Open Raisely campaigns</b><p>Sign in to KonnectGrant as an organization administrator and select <strong>Raisely campaigns</strong> in the dashboard.</p></div></li>
          <li><span>03</span><div><b>Connect your private key</b><p>In your Raisely campaign, open <strong>Settings &gt; Developers</strong> and copy the campaign private key. Enter it in the KonnectGrant connection form, confirm your authorization, and select <strong>Connect</strong>.</p></div></li>
          <li><span>04</span><div><b>Load your campaigns</b><p>Select <strong>Load campaigns</strong> to retrieve up to 100 current campaigns. Continue creating and managing campaigns in Raisely.</p></div></li>
        </ol>
        <div className="kg-raisely-security"><ShieldCheck size={19} aria-hidden="true" /><p><strong>Keep your key private.</strong> Raisely private keys have administrator access, including write access. KonnectGrant encrypts the key and uses it only for read requests. Donor records and donations are not imported.</p></div>
        <p className="kg-raisely-test-note">The connection has been tested with simulated responses, but not yet verified with a live Raisely account.</p>
      </div>
    </section>

    <section className="kg-section" id="plans">
      <div className="kg-head kg-reveal">
        <span className="kg-eyebrow">PLANS IN DEVELOPMENT</span>
        <h2>Choose the support your mission needs.</h2>
        <p>Free and Pro plans are planned but not available yet. Creating an account today does not start a trial or enroll you in a paid subscription.</p>
      </div>
      <div className="kg-plans">
        <article className="kg-card kg-reveal">
          <h3>Free <span className="kg-plan-price">$0</span></h3>
          <p>Planned access to grant discovery, live search, the opportunity pipeline, calendar, and Raisely campaigns.</p>
          <p>The AI assistant is planned to include up to 50 messages per organization per month.</p>
        </article>
        <article className="kg-card kg-reveal">
          <h3>Pro <span className="kg-plan-price">$40 <small>/ month per organization</small></span></h3>
          <p>Planned full access, including Grant Studio, proposal tools, and opportunity document analysis.</p>
          <p>Opportunity document analysis is temporarily available to users with discovery and Grant Studio access while plans are in development.</p>
          <p>A 14-day Pro trial is planned with no payment method required. Afterward, the organization will move to Free unless it subscribes.</p>
          <p>Paid and lifetime Pro organizations may be considered for the KonnectGrant award; trial organizations are not eligible.</p>
        </article>
      </div>
    </section>

    <section className="kg-give" id="give-back">
      <div className="kg-give-inner">
        <div className="kg-give-copy kg-reveal">
          <span className="kg-eyebrow light"><HeartHandshake size={14} /> OUR PLEDGE</span>
          <h2>When the platform wins, <span className="kg-gradient">the sector wins.</span></h2>
          <p>Once KonnectGrant reaches <b>5,000 Pro organizations</b>, we will award a grant equal to <b>20% of platform revenue</b>, split between <b>3 nonprofits</b> selected from eligible paid or lifetime Pro organizations in the KonnectGrant community. Organizations on a free trial are not eligible.</p>
          <p className="kg-fine">Selection process and timing will be announced as we approach the milestone.</p>
          <button className="kg-cta" onClick={onSignup}>Join the community <ArrowRight size={16} /></button>
        </div>
        <div className="kg-give-visual kg-reveal">
          <div className="kg-ring" style={{ ["--p" as string]: "20" }}><div><strong><CountUp to={20} suffix="%" /></strong><small>of platform revenue</small></div></div>
          <div className="kg-give-stats">
            <div><strong><CountUp to={5000} /></strong><small>Pro organizations to unlock</small></div>
            <div><strong><CountUp to={3} /></strong><small>nonprofits share the grant</small></div>
          </div>
          <div className="kg-split" aria-hidden><i /><i /><i /></div>
        </div>
      </div>
    </section>

    <section className="kg-section" id="how">
      <div className="kg-head kg-reveal"><span className="kg-eyebrow">HOW IT WORKS</span><h2>Fast where AI helps. Human where it matters.</h2></div>
      <ol className="kg-steps">
        <li className="kg-reveal"><b>01</b><h3>Tell us about your organization</h3><p>Build your nonprofit or business profile once. It becomes the verified source for matching and drafting.</p></li>
        <li className="kg-reveal"><b>02</b><h3>Find and prepare</h3><p>Discover opportunities, analyze requirements, and draft with AI that only uses facts you have confirmed.</p></li>
        <li className="kg-reveal"><b>03</b><h3>Your team decides</h3><p>Approve opportunities, review proposals, and record evidence before anything is marked submitted or awarded.</p></li>
      </ol>
    </section>

    <section className="kg-final kg-reveal">
      <h2>Ready to spend less time chasing grants?</h2>
      <p>Create your account and bring your team into one calm, organized workspace.</p>
      <div className="kg-actions center"><button className="kg-cta" onClick={onSignup}>Create your account <ArrowRight size={16} /></button><button className="kg-ghost light" onClick={onEnter}>Sign in</button></div>
    </section>

    <footer className="kg-footer"><span className="kg-brand"><i><b /><b /><b /></i><span>KonnectGrant<em>.</em></span></span><span>Funding clarity for mission-driven teams.</span><span>© {new Date().getFullYear()} KonnectGrant</span></footer>
  </main>;
}

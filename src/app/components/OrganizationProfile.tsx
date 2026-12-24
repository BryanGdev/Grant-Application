"use client";

import { useMemo, useState } from "react";
import { Building2, Check, Eye, Save, ShieldCheck } from "lucide-react";
import { POPULATION_GROUPS, SERVICE_SCOPES, US_STATES } from "@/lib/profile-options";

export type OrganizationProfileData = {
  legalName: string;
  operatingName: string;
  organizationType: string;
  taxStatus: string;
  website: string;
  founded: string;
  mission: string;
  vision: string;
  programs: string;
  populations: string;
  geography: string;
  annualBudget: string;
  employees: string;
  volunteers: string;
  fundingRange: string;
  fundingNeeds: string[];
  states: string[];
  localAreas: string;
  serviceScope: string;
  populationGroups: string[];
  faithBased: "yes" | "no" | "";
  entityKind: "nonprofit" | "business" | "";
  industry: string;
  businessStage: string;
  businessModel: string;
  annualRevenue: string;
  fundingTypes: string[];
  checkSize: string;
  ownership: string[];
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;
};

export const emptyOrganizationProfile: OrganizationProfileData = {
  legalName: "",
  operatingName: "",
  organizationType: "",
  taxStatus: "",
  website: "",
  founded: "",
  mission: "",
  vision: "",
  programs: "",
  populations: "",
  geography: "",
  annualBudget: "",
  employees: "",
  volunteers: "",
  fundingRange: "",
  fundingNeeds: [],
  states: [],
  localAreas: "",
  serviceScope: "",
  populationGroups: [],
  faithBased: "",
  entityKind: "",
  industry: "",
  businessStage: "",
  businessModel: "",
  annualRevenue: "",
  fundingTypes: [],
  checkSize: "",
  ownership: [],
  contactName: "",
  contactRole: "",
  contactEmail: "",
  contactPhone: "",
};

export function readinessLevel(percent: number): string | null {
  if (percent >= 100) return "Platinum";
  if (percent >= 80) return "Gold";
  if (percent >= 60) return "Silver";
  if (percent >= 40) return "Bronze";
  return null;
}

const fundingOptions = ["Program costs", "Staffing", "Operating", "Equipment", "Capital", "Research & evaluation", "Unrestricted"];
const businessFundingOptions = ["Grants", "Angel investment", "Venture capital", "Small business loan", "Accelerator", "Crowdfunding", "Corporate partnership"];
const ownershipOptions = ["Woman-owned", "Minority-owned", "Veteran-owned", "Disability-owned", "None of these"];

export function isBusinessData(profile: Pick<OrganizationProfileData, "entityKind" | "organizationType">): boolean {
  if (profile.entityKind === "business") return true;
  if (profile.entityKind === "nonprofit") return false;
  return /for[- ]profit|startup|start-up|small business|\bllc\b|corporation|social enterprise/i.test(profile.organizationType);
}

export default function OrganizationProfile({
  profile,
  onChange,
}: {
  profile: OrganizationProfileData;
  onChange: (profile: OrganizationProfileData) => void;
}) {
  const [saved, setSaved] = useState(false);
  const [preview, setPreview] = useState(false);
  const business = isBusinessData(profile);
  const completion = useMemo(() => {
    const required: (keyof OrganizationProfileData)[] = business
      ? ["legalName", "organizationType", "industry", "businessStage", "mission", "programs", "populations", "geography", "annualRevenue", "fundingRange", "contactName", "contactEmail", "serviceScope"]
      : ["legalName", "organizationType", "taxStatus", "mission", "programs", "populations", "geography", "annualBudget", "fundingRange", "contactName", "contactEmail", "serviceScope"];
    const structured = [profile.states.length > 0, profile.populationGroups.length > 0];
    const filled = required.filter((field) => String(profile[field]).trim().length > 0).length + structured.filter(Boolean).length;
    return Math.round((filled / (required.length + structured.length)) * 100);
  }, [profile, business]);

  function update<K extends keyof OrganizationProfileData>(key: K, value: OrganizationProfileData[K]) {
    onChange({ ...profile, [key]: value });
    setSaved(false);
  }

  function toggleNeed(option: string) {
    const needs = profile.fundingNeeds.includes(option)
      ? profile.fundingNeeds.filter((item) => item !== option)
      : [...profile.fundingNeeds, option];
    update("fundingNeeds", needs);
  }

  function toggleIn(key: "states" | "populationGroups" | "fundingTypes" | "ownership", value: string) {
    const current = profile[key];
    update(key, current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  }

  function setAll(key: "states" | "populationGroups", values: string[]) {
    const all = values.every((value) => profile[key].includes(value));
    update(key, all ? [] : values);
  }

  const sections = business
    ? ["Organization identity", "Mission & programs", "Business details", "Service footprint", "Funding priorities", "Primary contact"]
    : ["Organization identity", "Mission & programs", "Service footprint", "Funding priorities", "Primary contact"];

  const initials = (profile.operatingName || profile.legalName || "Your organization")
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");

  return <div className="profile-workspace">
    <div className="profile-page-heading">
      <div>
        <label className="eyebrow-label">ORGANIZATION PROFILE</label>
        <h2>Tell your story</h2>
        <p>A clear profile helps your team evaluate funding fit and prepare stronger applications.</p>
      </div>
      <div className="profile-heading-actions">
        <button className="secondary-action" onClick={() => setPreview((current) => !current)}><Eye size={15} />{preview ? "Edit profile" : "Preview profile"}</button>
        <button className="action-primary" onClick={() => setSaved(true)}><Save size={15} />{saved ? "Draft saved" : "Save draft"}</button>
      </div>
    </div>

    <div className="profile-save-note"><ShieldCheck size={15} /><span><b>Private draft</b> · This profile is held in the current page session only. It is not saved to Aurora yet.</span></div>

    <div className="profile-layout">
      <div className="profile-form">
        <section className="profile-section">
          <div className="profile-section-title"><span>01</span><div><h3>Organization identity</h3><p>Legal and public-facing details</p></div></div>
          <div className="profile-fields two-col">
            <label>Legal organization name <b>*</b><input value={profile.legalName} onChange={(event) => update("legalName", event.target.value)} placeholder="As listed on official documents" /></label>
            <label>Operating name<input value={profile.operatingName} onChange={(event) => update("operatingName", event.target.value)} placeholder="DBA or trade name, if applicable" /></label>
            <label>Organization kind <b>*</b><select value={profile.entityKind} onChange={(event) => update("entityKind", event.target.value as OrganizationProfileData["entityKind"])}><option value="">Select organization kind</option><option value="nonprofit">Nonprofit</option><option value="business">Business</option></select><small>Businesses and nonprofits get different eligibility rules.</small></label>
            <label>Organization type <b>*</b><select value={profile.organizationType} onChange={(event) => update("organizationType", event.target.value)}><option value="">Select organization type</option><option>501(c)(3) nonprofit</option><option>Faith-based organization</option><option>Community organization</option><option>Tribal organization</option><option>Educational institution</option><option>Other nonprofit</option><option>For-profit business (LLC, corporation)</option><option>Startup / early-stage company</option><option>Small business</option><option>Social enterprise</option></select></label>
            <label>{business ? "Tax or registration status" : "Tax-exempt status"} <b>*</b><select value={profile.taxStatus} onChange={(event) => update("taxStatus", event.target.value)}><option value="">Select status</option><option>Verified</option><option>Registered business</option><option>Application pending</option><option>Not tax-exempt</option><option>Needs confirmation</option></select><small>{business ? "Choose “Registered business” only after checking your current registration." : "Choose “Verified” only after checking current documentation."}</small></label>
            <label>Website<input type="url" value={profile.website} onChange={(event) => update("website", event.target.value)} placeholder="https://example.com" /></label>
            <label>Year established<input type="number" min="1800" max="2026" value={profile.founded} onChange={(event) => update("founded", event.target.value)} placeholder="e.g. 2008" /></label>
          </div>
          <div className="profile-sensitive-note">Tax ID and legal documents are not collected in this draft. Secure storage and access controls must be ready before adding sensitive identifiers.</div>
        </section>

        <section className="profile-section">
          <div className="profile-section-title"><span>02</span><div><h3>Mission & programs</h3><p>Describe the change your organization works toward</p></div></div>
          <div className="profile-fields">
            <label>Mission statement <b>*</b><textarea rows={3} value={profile.mission} onChange={(event) => update("mission", event.target.value)} placeholder="Who do you serve, what need do you address, and how?" /></label>
            <label>Vision statement<textarea rows={2} value={profile.vision} onChange={(event) => update("vision", event.target.value)} placeholder="What does long-term success look like?" /></label>
            <label>Programs and services <b>*</b><textarea rows={4} value={profile.programs} onChange={(event) => update("programs", event.target.value)} placeholder="List key programs, activities, and the people responsible." /></label>
            <label>People and communities served <b>*</b><textarea rows={2} value={profile.populations} onChange={(event) => update("populations", event.target.value)} placeholder="Describe populations served and needs addressed." /></label>
          </div>
        </section>

        {business && <section className="profile-section">
          <div className="profile-section-title"><span>03</span><div><h3>Business details</h3><p>What the business does, its stage and how it is funded</p></div></div>
          <div className="profile-fields two-col">
            <label>Industry or sector <b>*</b><input value={profile.industry} onChange={(event) => update("industry", event.target.value)} placeholder="e.g. Fintech, food and beverage, manufacturing" /></label>
            <label>Business stage <b>*</b><select value={profile.businessStage} onChange={(event) => update("businessStage", event.target.value)}><option value="">Select stage</option><option>Idea / pre-revenue</option><option>Pre-seed</option><option>Seed</option><option>Series A or later</option><option>Established / profitable</option><option>Nonprofit program</option><option>Other</option></select></label>
            <label className="full-span">Business model<textarea rows={2} value={profile.businessModel} onChange={(event) => update("businessModel", event.target.value)} placeholder="How the business makes money, for example subscriptions, retail sales, or services." /></label>
            <label>Annual revenue<div className="input-prefix"><span>$</span><input inputMode="decimal" value={profile.annualRevenue} onChange={(event) => update("annualRevenue", event.target.value)} placeholder="0" /></div><small>Use your latest full year. Enter 0 for pre-revenue.</small></label>
            <label>Target check or grant size<input value={profile.checkSize} onChange={(event) => update("checkSize", event.target.value)} placeholder="e.g. $25k – $250k, or $500k seed" /></label>
            <fieldset className="funding-checks full-span"><legend>Funding types sought</legend><div>{businessFundingOptions.map((option) => <label key={option}><input type="checkbox" checked={profile.fundingTypes.includes(option)} onChange={() => toggleIn("fundingTypes", option)} />{option}</label>)}</div></fieldset>
            <fieldset className="funding-checks full-span"><legend>Ownership or certifications</legend><div>{ownershipOptions.map((option) => <label key={option}><input type="checkbox" checked={profile.ownership.includes(option)} onChange={() => toggleIn("ownership", option)} />{option}</label>)}</div><small className="fieldset-note">Some grants and programs are limited to these groups. Select only what applies to your business.</small></fieldset>
          </div>
        </section>}

        <section className="profile-section">
          <div className="profile-section-title"><span>{business ? "04" : "03"}</span><div><h3>Service footprint & capacity</h3><p>Where you work and what your organization can deliver</p></div></div>
          <div className="profile-fields two-col">
            <label className="full-span">Geography served <b>*</b><input value={profile.geography} onChange={(event) => update("geography", event.target.value)} placeholder="Cities, counties, states, or regions" /></label>
            <label>How wide is your service area? <b>*</b><select value={profile.serviceScope} onChange={(event) => update("serviceScope", event.target.value)}><option value="">Select scope</option>{SERVICE_SCOPES.map((scope) => <option key={scope.id} value={scope.id}>{scope.label}</option>)}</select><small>Funders often limit eligibility by service area. Be exact.</small></label>
            <label>Counties, cities, or neighborhoods<input value={profile.localAreas} onChange={(event) => update("localAreas", event.target.value)} placeholder="e.g. Harlan County; Louisville (West End)" /></label>
            <fieldset className="funding-checks full-span"><legend>States where you provide services <b>*</b></legend><div className="state-picker"><label><input type="checkbox" checked={US_STATES.every((state) => profile.states.includes(state))} onChange={() => setAll("states", [...US_STATES])} /><b>Select all (national)</b></label>{US_STATES.map((state) => <label key={state}><input type="checkbox" checked={profile.states.includes(state)} onChange={() => toggleIn("states", state)} />{state}</label>)}</div></fieldset>
            <fieldset className="funding-checks full-span"><legend>Groups you primarily serve <b>*</b></legend><div><label><input type="checkbox" checked={POPULATION_GROUPS.every((group) => profile.populationGroups.includes(group.id))} onChange={() => setAll("populationGroups", POPULATION_GROUPS.map((group) => group.id))} /><b>Select all</b></label>{POPULATION_GROUPS.map((group) => <label key={group.id}><input type="checkbox" checked={profile.populationGroups.includes(group.id)} onChange={() => toggleIn("populationGroups", group.id)} />{group.label}</label>)}</div><small className="fieldset-note">Select only groups you intentionally serve. Grants limited to a group you do not select will be hidden.</small></fieldset>
            <label>Faith-based organization?<select value={profile.faithBased} onChange={(event) => update("faithBased", event.target.value as OrganizationProfileData["faithBased"])}><option value="">Prefer not to say</option><option value="yes">Yes</option><option value="no">No</option></select></label>
            {!business && <label>Annual operating budget <b>*</b><div className="input-prefix"><span>$</span><input inputMode="decimal" value={profile.annualBudget} onChange={(event) => update("annualBudget", event.target.value)} placeholder="0" /></div><small>Use your latest approved organization-wide budget.</small></label>}
            <label>Employees<input inputMode="numeric" value={profile.employees} onChange={(event) => update("employees", event.target.value)} placeholder="Number of employees" /></label>
            <label>Volunteers<input inputMode="numeric" value={profile.volunteers} onChange={(event) => update("volunteers", event.target.value)} placeholder="Active volunteers" /></label>
          </div>
        </section>

        <section className="profile-section">
          <div className="profile-section-title"><span>{business ? "05" : "04"}</span><div><h3>Funding priorities</h3><p>Set the kinds of opportunities that fit your plans</p></div></div>
          <div className="profile-fields">
            <label>Preferred funding range <b>*</b><select value={profile.fundingRange} onChange={(event) => update("fundingRange", event.target.value)}><option value="">Select a typical award range</option><option>Under $25,000</option><option>$25,000 – $100,000</option><option>$100,000 – $250,000</option><option>$250,000 – $500,000</option><option>Over $500,000</option><option>Varies by project</option></select></label>
            <fieldset className="funding-checks"><legend>Funding needs</legend><div>{fundingOptions.map((option) => <label key={option}><input type="checkbox" checked={profile.fundingNeeds.includes(option)} onChange={() => toggleNeed(option)} />{option}</label>)}</div></fieldset>
          </div>
        </section>

        <section className="profile-section">
          <div className="profile-section-title"><span>{business ? "06" : "05"}</span><div><h3>Primary contact</h3><p>Who should receive funding and application questions?</p></div></div>
          <div className="profile-fields two-col">
            <label>Contact name <b>*</b><input value={profile.contactName} onChange={(event) => update("contactName", event.target.value)} placeholder="Full name" /></label>
            <label>Role<input value={profile.contactRole} onChange={(event) => update("contactRole", event.target.value)} placeholder="e.g. Development Director" /></label>
            <label>Email <b>*</b><input type="email" value={profile.contactEmail} onChange={(event) => update("contactEmail", event.target.value)} placeholder="name@example.org" /></label>
            <label>Phone<input type="tel" value={profile.contactPhone} onChange={(event) => update("contactPhone", event.target.value)} placeholder="(555) 555-0100" /></label>
          </div>
        </section>
        <div className="profile-form-footer"><span>{saved ? "Draft saved in this page session." : "Fields marked * improve funding match quality."}</span><button className="action-primary" onClick={() => setSaved(true)}><Save size={15} />{saved ? "Draft saved" : "Save profile draft"}</button></div>
      </div>

      <aside className="profile-aside">
        <section className="profile-completeness"><div className="profile-aside-title"><span>PROFILE COMPLETENESS</span><strong>{completion}%</strong></div><div className="completeness-track"><i style={{ width: `${completion}%` }} /></div>{readinessLevel(completion) && <p className="readiness-level"><b>{readinessLevel(completion)}</b> profile readiness<small>Based on completeness of self-reported details. This is not an IRS or third-party verification.</small></p>}<p>{completion === 100 ? "Core funding details are filled in." : "Complete required details to improve eligibility checks and recommendations."}</p><div className="completeness-list">{sections.map((item, index) => { const done = index < Math.round((completion / 100) * sections.length); return <div key={item}><span className={done ? "complete" : ""}>{done && <Check size={11} />}</span>{item}</div>; })}</div></section>
        {preview && <section className="organization-preview"><div className="preview-banner"><div className="preview-avatar">{initials || <Building2 size={20} />}</div><span>ORGANIZATION PREVIEW</span></div><div className="preview-content"><h3>{profile.operatingName || profile.legalName || "Your organization name"}</h3><span>{profile.organizationType || "Organization type not selected"}</span><p>{profile.mission || "Your mission statement will appear here."}</p><div><b>Programs</b><p>{profile.programs || "Add your programs and services to complete this section."}</p></div><div><b>Service area</b><p>{profile.geography || "Service regions not added"}</p></div><div className="preview-privacy"><ShieldCheck size={13} /> Private to your organization</div></div></section>}
        <div className="profile-side-note"><ShieldCheck size={15} /><span><b>Fact integrity</b><small>Use verified organizational facts. Profile details are not automatically certified or externally verified.</small></span></div>
      </aside>
    </div>
  </div>;
}

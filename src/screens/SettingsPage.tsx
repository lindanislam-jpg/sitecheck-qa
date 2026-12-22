import { useEffect, useState } from "react";
import { SignaturePad } from "../components/SignaturePad";
import { Page, useTitle } from "../components/Shell";
import { compressImage } from "../images";
import { isPresetLocation, LOCATION_PRESETS, locationWord, recordTitle } from "../location";
import { useYard } from "../store";
import type { Assignee, Branding, ReportDesign } from "../types";

const DESIGNS: { id: ReportDesign; name: string; detail: string }[] = [
  { id: "classic", name: "Classic", detail: "Navy header bar and gold rule." },
  { id: "modern", name: "Modern", detail: "White page, gold band, logo beside the company." },
  { id: "compact", name: "Compact", detail: "A short navy strip for a tighter report." },
];

export function SettingsPage() {
  useTitle("Settings");
  const { branding, assignees, saveBranding, createAssignee } = useYard();
  const [form, setForm] = useState<Branding>(branding);
  const [logoUrl, setLogoUrl] = useState("");
  const [person, setPerson] = useState<Omit<Assignee, "id">>({ name: "", company: "", role: "", email: "", phone: "" });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!form.logo) {
      setLogoUrl("");
      return;
    }
    const url = URL.createObjectURL(form.logo);
    setLogoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [form.logo]);

  function patch(partial: Partial<Branding>) {
    setForm((current) => ({ ...current, ...partial }));
  }

  async function onLogo(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      patch({ logo: await compressImage(file) });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The logo could not be read.");
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await saveBranding(form);
      setMessage("Report settings saved in this browser.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Settings could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function addPerson() {
    setError(null);
    try {
      await createAssignee(person);
      setPerson({ name: "", company: "", role: "", email: "", phone: "" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The assignee could not be saved.");
    }
  }

  return (
    <Page narrow>
      <p className="kicker">Settings</p>
      <h1 className="page-title">Report branding</h1>
      <p className="lede">Company details, the default location word, the inspector and the PDF design. Stored in this browser.</p>
      <hr className="gold-rule" />
      <label className="field">
        <span>Default location word</span>
        <select
          className="select"
          data-testid="location-word"
          value={isPresetLocation(form.locationWord) ? form.locationWord : "custom"}
          onChange={(event) => {
            const next = event.target.value;
            patch({ locationWord: next === "custom" ? "" : next });
          }}
        >
          {LOCATION_PRESETS.map((preset) => <option key={preset} value={preset}>{preset}</option>)}
          <option value="custom">Custom type</option>
        </select>
      </label>
      {isPresetLocation(form.locationWord) ? null : (
        <label className="field">
          <span>Custom location word</span>
          <input
            className="input"
            data-testid="location-word-custom"
            value={form.locationWord}
            placeholder="Depot"
            onChange={(event) => patch({ locationWord: event.target.value })}
          />
        </label>
      )}
      <p className="muted">New locations and the overview use this word. The record title becomes “{recordTitle(locationWord(form))}”.</p>
      <label className="field">
        <span>Company name</span>
        <input className="input" data-testid="brand-company" value={form.companyName} onChange={(event) => patch({ companyName: event.target.value })} />
      </label>
      <label className="field">
        <span>Address</span>
        <input className="input" data-testid="brand-address" value={form.address} onChange={(event) => patch({ address: event.target.value })} />
      </label>
      <label className="field">
        <span>Inspector name</span>
        <input className="input" data-testid="brand-inspector" value={form.inspectorName} onChange={(event) => patch({ inspectorName: event.target.value })} />
      </label>
      <div className="field">
        <span>Logo</span>
        {logoUrl ? <img className="logo-preview" src={logoUrl} alt="" /> : <p className="muted">No logo yet.</p>}
        <div className="btn-row">
          <label className="btn btn-ghost">
            Upload logo
            <input type="file" accept="image/*" hidden data-testid="brand-logo" onChange={(event) => void onLogo(event.target.files?.[0])} />
          </label>
          {form.logo ? <button type="button" className="btn btn-ghost" onClick={() => patch({ logo: null })}>Remove logo</button> : null}
        </div>
      </div>
      <div className="field">
        <span>Default signature</span>
        <SignaturePad value={form.signature} onChange={(signature) => patch({ signature })} testId="brand-signature" />
      </div>
      <h2 className="section-label">Report design</h2>
      <div className="choice-grid" role="radiogroup" aria-label="Report design">
        {DESIGNS.map((design) => (
          <button
            key={design.id}
            type="button"
            role="radio"
            aria-checked={form.design === design.id}
            data-testid={`design-${design.id}`}
            className={form.design === design.id ? "choice is-on" : "choice"}
            onClick={() => patch({ design: design.id })}
          >
            <span className="choice-kicker">PDF</span>
            <strong>{design.name}</strong>
            <p>{design.detail}</p>
          </button>
        ))}
      </div>
      {message ? <p className="lede">{message}</p> : null}
      {error ? <div className="errors">{error}</div> : null}
      <div className="btn-row">
        <button type="button" className="btn btn-gold" data-testid="save-branding" onClick={() => void save()} disabled={busy}>
          {busy ? "Saving" : "Save settings"}
        </button>
      </div>
      <h2 className="section-label">Assignees</h2>
      <ul className="people">
        {assignees.map((assignee) => (
          <li key={assignee.id}>
            <strong>{assignee.name}</strong>
            <span>{[assignee.role, assignee.company].filter(Boolean).join(", ")}</span>
            <span>{[assignee.email, assignee.phone].filter(Boolean).join(" · ")}</span>
          </li>
        ))}
      </ul>
      <label className="field">
        <span>Name</span>
        <input className="input" value={person.name} onChange={(event) => setPerson({ ...person, name: event.target.value })} />
      </label>
      <label className="field">
        <span>Company</span>
        <input className="input" value={person.company} onChange={(event) => setPerson({ ...person, company: event.target.value })} />
      </label>
      <label className="field">
        <span>Role</span>
        <input className="input" value={person.role} onChange={(event) => setPerson({ ...person, role: event.target.value })} />
      </label>
      <label className="field">
        <span>Email</span>
        <input className="input" type="email" value={person.email} onChange={(event) => setPerson({ ...person, email: event.target.value })} />
      </label>
      <label className="field">
        <span>Phone</span>
        <input className="input" type="tel" value={person.phone} onChange={(event) => setPerson({ ...person, phone: event.target.value })} />
      </label>
      <div className="btn-row">
        <button type="button" className="btn btn-navy" data-testid="add-assignee" onClick={() => void addPerson()}>Save assignee</button>
      </div>
    </Page>
  );
}

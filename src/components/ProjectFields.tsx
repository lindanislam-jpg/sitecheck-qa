import type { FormEvent } from "react";
import { isPresetLocation, LOCATION_PRESETS } from "../location";
import { todayInput } from "../format";

export interface ProjectDraft {
  name: string;
  clientId: string;
  newClient: string;
  locationType: string;
  customType: string;
  locationName: string;
  address: string;
  code: string;
  startDate: string;
  assigneeName: string;
}

export function emptyProjectDraft(locationWord = "Yard"): ProjectDraft {
  const preset = isPresetLocation(locationWord) ? locationWord : "custom";
  return {
    name: "",
    clientId: "",
    newClient: "",
    locationType: preset,
    customType: preset === "custom" ? locationWord : "",
    locationName: "",
    address: "",
    code: "",
    startDate: todayInput(),
    assigneeName: "",
  };
}

export function chosenLocationType(draft: ProjectDraft): string {
  return (draft.locationType === "custom" ? draft.customType : draft.locationType).trim();
}

export function ProjectFields({
  draft,
  clients,
  assignees,
  error,
  submitLabel,
  onChange,
  onSubmit,
}: {
  draft: ProjectDraft;
  clients: Array<{ id: string; name: string }>;
  assignees: string[];
  error: string;
  submitLabel: string;
  onChange: (patch: Partial<ProjectDraft>) => void;
  onSubmit: () => void;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">
        <span>Project name</span>
        <input className="input" required data-testid="project-name" value={draft.name} onChange={(event) => onChange({ name: event.target.value })} />
      </label>
      <label className="field">
        <span>Client</span>
        <select className="select" data-testid="project-client" value={draft.clientId} onChange={(event) => onChange({ clientId: event.target.value })}>
          <option value="">Choose a saved client</option>
          {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Or add a client</span>
        <input className="input" data-testid="project-new-client" placeholder="New client name" value={draft.newClient} onChange={(event) => onChange({ newClient: event.target.value })} />
      </label>
      <label className="field">
        <span>Location type</span>
        <select className="select" data-testid="project-location-type" value={draft.locationType} onChange={(event) => onChange({ locationType: event.target.value })}>
          {LOCATION_PRESETS.map((preset) => <option key={preset} value={preset}>{preset}</option>)}
          <option value="custom">Custom type</option>
        </select>
      </label>
      {draft.locationType === "custom" ? (
        <label className="field">
          <span>Custom type</span>
          <input className="input" data-testid="project-custom-type" value={draft.customType} onChange={(event) => onChange({ customType: event.target.value })} />
        </label>
      ) : null}
      <label className="field">
        <span>Site / location name</span>
        <input className="input" data-testid="project-location-name" placeholder="Factory record - Durban Plant 2" value={draft.locationName} onChange={(event) => onChange({ locationName: event.target.value })} />
      </label>
      <label className="field">
        <span>Address</span>
        <input className="input" data-testid="project-address" value={draft.address} onChange={(event) => onChange({ address: event.target.value })} />
      </label>
      <label className="field">
        <span>Project / job number</span>
        <input className="input" data-testid="project-code" value={draft.code} onChange={(event) => onChange({ code: event.target.value })} />
      </label>
      <label className="field">
        <span>Start date</span>
        <input className="input" type="date" data-testid="project-start" value={draft.startDate} onChange={(event) => onChange({ startDate: event.target.value })} />
      </label>
      <label className="field">
        <span>Inspector / assignee</span>
        <input className="input" list="project-assignees" data-testid="project-assignee" value={draft.assigneeName} onChange={(event) => onChange({ assigneeName: event.target.value })} />
        <datalist id="project-assignees">
          {assignees.map((name) => <option key={name} value={name} />)}
        </datalist>
      </label>
      {error ? <div className="errors">{error}</div> : null}
      <button className="btn btn-gold" type="submit" data-testid="save-new-project">{submitLabel}</button>
    </form>
  );
}

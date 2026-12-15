import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Navigate, useNavigate } from "../paths";
import { DEFAULT_MANAGER, INSPECTION_TYPES, INSPECTORS, SAMPLE_JOINT, typeById } from "../catalog";
import { Page, useTitle } from "../components/Shell";
import { todayInput } from "../format";
import { isPresetLocation, LOCATION_PRESETS, locationLabel, locationTypeOf, locationWord } from "../location";
import { detailErrors, sortProjects } from "../logic";
import { useYard } from "../store";
import type { DraftInput, ProjectSort } from "../types";

const emptyForm = (): DraftInput => ({
  projectId: "",
  typeId: "",
  reference: "",
  area: "",
  documentRef: "",
  inspectorName: INSPECTORS[0] ?? "",
  managerName: DEFAULT_MANAGER,
  inspectionDate: todayInput(),
});

export function DetailsPage({ mode }: { mode: "create" | "edit" }) {
  useTitle(mode === "create" ? "New inspection" : "Inspection details");
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { inspections, clients, projects, branding, createDraft, saveDraft, createClient, createProject, togglePin } = useYard();
  const existing = inspections.find((inspection) => inspection.id === id);
  const [form, setForm] = useState<DraftInput>(() =>
    existing
      ? {
          projectId: existing.projectId,
          typeId: existing.typeId,
          reference: existing.reference,
          area: existing.area,
          documentRef: existing.documentRef,
          inspectorName: existing.inspectorName,
          managerName: existing.managerName,
          inspectionDate: existing.inspectionDate,
        }
      : { ...emptyForm(), projectId: params.get("project") || "", inspectorName: branding.inspectorName || INSPECTORS[0] || "" },
  );
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedType = typeById(form.typeId);
  const errors = detailErrors(form);
  const [clientId, setClientId] = useState("");
  const [sort, setSort] = useState<ProjectSort>("date");
  const [clientName, setClientName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectCode, setProjectCode] = useState("");
  const [projectLocation, setProjectLocation] = useState("");
  const initialWord = locationWord(branding);
  const [locationTypeChoice, setLocationTypeChoice] = useState(isPresetLocation(initialWord) ? initialWord : "custom");
  const [customLocationType, setCustomLocationType] = useState(isPresetLocation(initialWord) ? "" : initialWord);
  const [locationName, setLocationName] = useState("");
  const chosenType = (locationTypeChoice === "custom" ? customLocationType : locationTypeChoice).trim();
  const visibleProjects = sortProjects(
    projects.filter((project) => !clientId || project.clientId === clientId),
    sort,
  );

  async function addClient() {
    setError(null);
    try {
      const client = await createClient(clientName);
      setClientId(client.id);
      setClientName("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The client could not be saved.");
    }
  }

  async function addProject() {
    setError(null);
    try {
      if (!chosenType) throw new Error("Choose a location type, or type your own.");
      const project = await createProject({
        clientId,
        name: projectName,
        code: projectCode,
        location: projectLocation,
        locationType: chosenType,
        locationName: locationName.trim() || `${chosenType} record`,
      });
      patch({ projectId: project.id });
      setProjectName("");
      setProjectCode("");
      setProjectLocation("");
      setLocationName("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The project could not be saved.");
    }
  }

  if (mode === "edit" && !existing) return <Page narrow><h1 className="page-title">Record not found</h1></Page>;
  if (existing && existing.status === "submitted") return <Navigate to={`/inspections/${existing.id}`} replace />;

  function patch(partial: Partial<DraftInput>) {
    setForm((current) => ({ ...current, ...partial }));
  }

  async function continueInspection() {
    setTried(true);
    if (errors.length > 0) {
      document.getElementById("form-errors")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === "create") {
        const created = await createDraft(form);
        navigate(`/inspect/${created.id}`);
        return;
      }
      if (!existing) return;
      await saveDraft({
        ...existing,
        reference: form.reference,
        area: form.area,
        documentRef: form.documentRef,
        inspectorName: form.inspectorName,
        managerName: form.managerName,
        inspectionDate: form.inspectionDate,
      });
      navigate(`/inspect/${existing.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The inspection could not be saved.");
      setBusy(false);
    }
  }

  return (
    <Page narrow barred>
      <p className="kicker">{mode === "create" ? "New inspection" : existing?.reportNumber}</p>
      <h1 className="page-title">{mode === "create" ? "Start inspection" : "Inspection details"}</h1>
      <p className="lede">Choose the project and the inspection, then work through the checklist.</p>
      <hr className="gold-rule" />
      {mode === "create" ? (
        <button
          type="button"
          className="btn-text"
          data-testid="fill-sample"
          onClick={() => patch({ ...SAMPLE_JOINT, inspectionDate: todayInput() })}
        >
          Fill a sample joint
        </button>
      ) : null}
      <h2 className="section-label">Client</h2>
      <div className="choice-grid" role="radiogroup" aria-label="Client">
        <button type="button" className={clientId === "" ? "choice is-on" : "choice"} onClick={() => setClientId("")} disabled={mode === "edit"}>
          <strong>All clients</strong>
          <p>Show every saved project.</p>
        </button>
        {clients.map((client) => (
          <button
            key={client.id}
            type="button"
            role="radio"
            aria-checked={clientId === client.id}
            data-testid={`client-${client.id}`}
            className={clientId === client.id ? "choice is-on" : "choice"}
            disabled={mode === "edit"}
            onClick={() => setClientId(client.id)}
          >
            <strong>{client.name}</strong>
          </button>
        ))}
      </div>
      {mode === "create" ? (
        <div className="inline-add">
          <input className="input" data-testid="new-client" placeholder="New client name" value={clientName} onChange={(event) => setClientName(event.target.value)} />
          <button type="button" className="btn btn-navy" data-testid="save-client" onClick={() => void addClient()}>Save client</button>
        </div>
      ) : null}
      <div className="sort-row">
        <span>Sort projects</span>
        <select className="select" data-testid="project-sort" value={sort} onChange={(event) => setSort(event.target.value as ProjectSort)}>
          <option value="date">Date</option>
          <option value="name">Name</option>
          <option value="reference">Reference</option>
        </select>
      </div>
      <h2 className="section-label">Project</h2>
      <div className="choice-grid" role="radiogroup" aria-label="Project">
        {visibleProjects.map((project) => (
          <div key={project.id} className={form.projectId === project.id ? "choice is-on project-choice" : "choice project-choice"}>
            <button
              type="button"
              role="radio"
              aria-checked={form.projectId === project.id}
              data-testid={`project-${project.id}`}
              className="project-pick"
              disabled={mode === "edit"}
              onClick={() => {
                patch({ projectId: project.id });
                setClientId(project.clientId);
              }}
            >
              <span className="choice-kicker">{project.pinned ? "Pinned · " : ""}{locationTypeOf(project, locationWord(branding))} · {project.code}</span>
              <strong>{project.name}</strong>
              <p>{locationLabel(project, locationWord(branding))}. {project.client}.</p>
            </button>
            {mode === "create" ? (
              <button type="button" className="pin" data-testid={`pin-${project.id}`} onClick={() => void togglePin(project.id)}>
                {project.pinned ? "Unpin" : "Pin"}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {mode === "create" ? (
        <div className="inline-add stack">
          <input className="input" data-testid="new-project-name" placeholder="New project name" value={projectName} onChange={(event) => setProjectName(event.target.value)} />
          <input className="input" data-testid="new-project-code" placeholder="Reference" value={projectCode} onChange={(event) => setProjectCode(event.target.value)} />
          <label className="field">
            <span>Location type</span>
            <select
              className="select"
              data-testid="new-location-type"
              value={locationTypeChoice}
              onChange={(event) => setLocationTypeChoice(event.target.value)}
            >
              {LOCATION_PRESETS.map((preset) => <option key={preset} value={preset}>{preset}</option>)}
              <option value="custom">Custom type</option>
            </select>
          </label>
          {locationTypeChoice === "custom" ? (
            <input className="input" data-testid="new-location-custom" placeholder="Your location type" value={customLocationType} onChange={(event) => setCustomLocationType(event.target.value)} />
          ) : null}
          <input
            className="input"
            data-testid="new-location-name"
            placeholder={`${chosenType || "Factory"} record - Durban Plant 2`}
            value={locationName}
            onChange={(event) => setLocationName(event.target.value)}
          />
          <input className="input" placeholder="Address" value={projectLocation} onChange={(event) => setProjectLocation(event.target.value)} />
          <button type="button" className="btn btn-navy" data-testid="save-project" onClick={() => void addProject()}>Save project</button>
        </div>
      ) : null}
      <h2 className="section-label">Inspection type</h2>
      <div className="choice-grid" role="radiogroup" aria-label="Inspection type">
        {INSPECTION_TYPES.map((type) => (
          <button
            key={type.id}
            type="button"
            role="radio"
            aria-checked={form.typeId === type.id}
            data-testid={`type-${type.id}`}
            className={form.typeId === type.id ? "choice is-on" : "choice"}
            disabled={mode === "edit"}
            onClick={() => patch({ typeId: type.id })}
          >
            <span className="choice-kicker">{type.standard}</span>
            <strong>{type.name}</strong>
            <p>{type.summary}</p>
          </button>
        ))}
      </div>
      <label className="field">
        <span>{selectedType?.referenceLabel ?? "Reference"}</span>
        <input
          className="input"
          data-testid="field-reference"
          value={form.reference}
          placeholder={selectedType?.referencePlaceholder ?? "Reference"}
          onChange={(event) => patch({ reference: event.target.value })}
        />
      </label>
      <label className="field">
        <span>Area</span>
        <input
          className="input"
          data-testid="field-area"
          value={form.area}
          placeholder={selectedType?.areaPlaceholder ?? "Bay and location"}
          onChange={(event) => patch({ area: event.target.value })}
        />
      </label>
      <label className="field">
        <span>{selectedType?.documentLabel ?? "Document"}</span>
        <input
          className="input"
          data-testid="field-document"
          value={form.documentRef}
          placeholder={selectedType?.documentPlaceholder ?? "Drawing or ITP revision"}
          onChange={(event) => patch({ documentRef: event.target.value })}
        />
      </label>
      <label className="field">
        <span>Inspector</span>
        <input
          className="input"
          data-testid="field-inspector"
          list="inspectors"
          value={form.inspectorName}
          onChange={(event) => patch({ inspectorName: event.target.value })}
        />
      </label>
      <datalist id="inspectors">
        {INSPECTORS.map((name) => <option key={name} value={name} />)}
      </datalist>
      <label className="field">
        <span>QA/QC manager</span>
        <input
          className="input"
          data-testid="field-manager"
          value={form.managerName}
          onChange={(event) => patch({ managerName: event.target.value })}
        />
      </label>
      <label className="field">
        <span>Date</span>
        <input
          className="input"
          data-testid="field-date"
          type="date"
          value={form.inspectionDate}
          onChange={(event) => patch({ inspectionDate: event.target.value })}
        />
      </label>
      {tried && errors.length > 0 ? (
        <div className="errors" id="form-errors">
          <ul>{errors.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      ) : null}
      {error ? <div className="errors">{error}</div> : null}
      {mode === "edit" && existing ? (
        <p className="lede">Project and inspection type stay with {projects.find((project) => project.id === existing.projectId)?.code}. Discard the draft to start a different one.</p>
      ) : null}
      <div className="actionbar">
        <div className="actionbar-inner">
          <div className="actionbar-copy">
            <strong>{errors.length === 0 ? "Ready" : "Complete the details"}</strong>
            <span>Project, type, reference and area</span>
          </div>
          <button type="button" className="btn btn-gold" data-testid="continue-inspection" onClick={() => void continueInspection()} disabled={busy}>
            {busy ? "Saving" : "Continue"}
          </button>
        </div>
      </div>
    </Page>
  );
}

import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { DEFAULT_MANAGER, INSPECTION_TYPES, INSPECTORS, PROJECTS, SAMPLE_JOINT, projectById, typeById } from "../catalog";
import { Page, useTitle } from "../components/Shell";
import { todayInput } from "../format";
import { detailErrors } from "../logic";
import { useYard } from "../store";
import type { DraftInput } from "../types";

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
  const navigate = useNavigate();
  const { inspections, createDraft, saveDraft } = useYard();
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
      : emptyForm(),
  );
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedType = typeById(form.typeId);
  const errors = detailErrors(form);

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
      <h2 className="section-label">Project</h2>
      <div className="choice-grid" role="radiogroup" aria-label="Project">
        {PROJECTS.map((project) => (
          <button
            key={project.id}
            type="button"
            role="radio"
            aria-checked={form.projectId === project.id}
            data-testid={`project-${project.id}`}
            className={form.projectId === project.id ? "choice is-on" : "choice"}
            disabled={mode === "edit"}
            onClick={() => patch({ projectId: project.id })}
          >
            <span className="choice-kicker">{project.sector} · {project.code}</span>
            <strong>{project.name}</strong>
            <p>{project.client}. {project.location}.</p>
          </button>
        ))}
      </div>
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
        <p className="lede">Project and inspection type stay with {projectById(existing.projectId)?.code}. Discard the draft to start a different one.</p>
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

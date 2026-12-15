import { useState } from "react";
import { useParams } from "react-router-dom";
import { useNavigate } from "../paths";
import { Page, useTitle } from "../components/Shell";
import { chosenLocationType, emptyProjectDraft, ProjectFields, type ProjectDraft } from "../components/ProjectFields";
import { isPresetLocation, locationWord } from "../location";
import { useYard } from "../store";

export function ProjectFormPage({ mode }: { mode: "create" | "edit" }) {
  useTitle(mode === "create" ? "New project" : "Edit project");
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { projects, clients, assignees, branding, createClient, createProject, updateProject } = useYard();
  const existing = projects.find((project) => project.id === id);
  const [draft, setDraft] = useState<ProjectDraft>(() => {
    if (!existing) return { ...emptyProjectDraft(locationWord(branding)), assigneeName: branding.inspectorName || "" };
    return {
      name: existing.name,
      clientId: existing.clientId,
      newClient: "",
      locationType: isPresetLocation(existing.locationType) ? existing.locationType : "custom",
      customType: isPresetLocation(existing.locationType) ? "" : existing.locationType,
      locationName: existing.locationName,
      address: existing.location,
      code: existing.code,
      startDate: existing.startDate || "",
      assigneeName: existing.assigneeName || "",
    };
  });
  const [error, setError] = useState("");

  if (mode === "edit" && !existing) {
    return <Page narrow><h1 className="page-title">Project not found</h1></Page>;
  }

  async function save() {
    setError("");
    try {
      const locationType = chosenLocationType(draft);
      if (draft.name.trim().length < 2) throw new Error("Enter the project name.");
      if (!locationType) throw new Error("Choose a location type, or type your own.");
      if (draft.locationName.trim().length < 2) throw new Error("Enter the site or location name.");
      let clientId = draft.clientId;
      if (draft.newClient.trim().length >= 2) {
        const client = await createClient(draft.newClient);
        clientId = client.id;
      }
      if (!clientId) throw new Error("Choose a client, or add one.");
      const input = {
        clientId,
        name: draft.name,
        code: draft.code,
        location: draft.address,
        locationType,
        locationName: draft.locationName,
        startDate: draft.startDate,
        assigneeName: draft.assigneeName,
      };
      const project = mode === "create" || !existing
        ? await createProject(input)
        : await updateProject(existing.id, input);
      navigate(`/projects/${project.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The project could not be saved.");
    }
  }

  return (
    <Page narrow>
      <p className="kicker">{mode === "create" ? "New project" : existing?.code}</p>
      <h1 className="page-title">{mode === "create" ? "New project" : "Edit project"}</h1>
      <p className="lede">Name the job, the client and the place. You can add inspections after it is saved.</p>
      <ProjectFields
        draft={draft}
        clients={clients}
        assignees={assignees.map((assignee) => assignee.name)}
        error={error}
        submitLabel={mode === "create" ? "Save project" : "Save changes"}
        onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
        onSubmit={() => void save()}
      />
    </Page>
  );
}

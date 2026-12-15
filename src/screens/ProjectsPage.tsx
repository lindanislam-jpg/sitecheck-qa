import { Link } from "../paths";
import { Page, useTitle } from "../components/Shell";
import { locationLabel, locationWord } from "../location";
import { useYard } from "../store";

export function activeProjects<T extends { status?: string }>(projects: T[]): T[] {
  return projects.filter((project) => project.status !== "archived");
}

export function ProjectsPage() {
  useTitle("Projects");
  const { projects, branding } = useYard();
  const word = locationWord(branding);
  const open = activeProjects(projects);
  const closed = projects.filter((project) => project.status === "archived");

  return (
    <Page>
      <p className="kicker">Projects</p>
      <h1 className="page-title">Projects</h1>
      <div className="btn-row">
        <Link className="btn btn-gold" to="/projects/new" data-testid="new-project">+ New project</Link>
      </div>
      {open.length === 0 ? (
        <article className="draft-card">
          <h2>No projects yet</h2>
          <p>Start a project, then add inspections and witness points.</p>
          <Link className="btn btn-gold" to="/projects/new" data-testid="start-first-project">Start your first project</Link>
        </article>
      ) : (
        open.map((project) => (
          <Link className="panel-link" to={`/projects/${project.id}`} key={project.id} data-testid={`open-project-${project.id}`}>
            <strong>{project.name}</strong>
            <span>{project.code} · {locationLabel(project, word)} · {project.client}</span>
          </Link>
        ))
      )}
      {closed.length > 0 ? <h2 className="section-label">Closed</h2> : null}
      {closed.map((project) => (
        <Link className="panel-link" to={`/projects/${project.id}`} key={project.id}>
          <strong>{project.name}</strong>
          <span>Closed · {project.code}</span>
        </Link>
      ))}
    </Page>
  );
}

import { BrowserRouter, Route, Routes } from "react-router-dom";
import { BootScreen, Page, Shell } from "./components/Shell";
import { ChecklistPage } from "./screens/ChecklistPage";
import { Dashboard } from "./screens/Dashboard";
import { DetailsPage } from "./screens/DetailsPage";
import { InspectionDetail } from "./screens/InspectionDetail";
import { NcrDetail } from "./screens/NcrDetail";
import { PlansPage } from "./screens/PlansPage";
import { ProjectFormPage } from "./screens/ProjectFormPage";
import { ProjectPage } from "./screens/ProjectPage";
import { ProjectsPage } from "./screens/ProjectsPage";
import { SettingsPage } from "./screens/SettingsPage";
import { Registers } from "./screens/Registers";
import { ReviewPage } from "./screens/ReviewPage";
import { locationWord } from "./location";
import { PathBase, Link } from "./paths";
import { ProductApp } from "./product/ProductApp";
import { YardProvider, useYard } from "./store";

function NotFound() {
  return (
    <Page narrow>
      <h1 className="page-title">Page not found</h1>
      <Link className="text-link" to="/">Back to overview</Link>
    </Page>
  );
}

function DemoGate() {
  const { ready, error, reload, branding } = useYard();
  const word = locationWord(branding);
  if (!ready) return <BootScreen word={word} />;
  if (error) return <BootScreen message={error} onRetry={() => void reload()} />;
  return <Shell />;
}

function DemoRoot() {
  return (
    <YardProvider>
      <PathBase base="/demo">
        <DemoGate />
      </PathBase>
    </YardProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/demo" element={<DemoRoot />}>
          <Route index element={<Dashboard />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/new" element={<ProjectFormPage mode="create" />} />
          <Route path="projects/:id/edit" element={<ProjectFormPage mode="edit" />} />
          <Route path="projects/:id" element={<ProjectPage />} />
          <Route path="inspect/new" element={<DetailsPage mode="create" />} />
          <Route path="inspect/:id/details" element={<DetailsPage mode="edit" />} />
          <Route path="inspect/:id/review" element={<ReviewPage />} />
          <Route path="inspect/:id" element={<ChecklistPage />} />
          <Route path="registers/:tab?" element={<Registers />} />
          <Route path="plans" element={<PlansPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="inspections/:id" element={<InspectionDetail />} />
          <Route path="ncrs/:id" element={<NcrDetail />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="/*" element={<ProductApp />} />
      </Routes>
    </BrowserRouter>
  );
}

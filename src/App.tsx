import { Link } from "react-router-dom";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { BootScreen, Page, Shell } from "./components/Shell";
import { ChecklistPage } from "./pages/ChecklistPage";
import { Dashboard } from "./pages/Dashboard";
import { DetailsPage } from "./pages/DetailsPage";
import { InspectionDetail } from "./pages/InspectionDetail";
import { NcrDetail } from "./pages/NcrDetail";
import { PlansPage } from "./pages/PlansPage";
import { SettingsPage } from "./pages/SettingsPage";
import { Registers } from "./pages/Registers";
import { ReviewPage } from "./pages/ReviewPage";
import { locationWord } from "./location";
import { useYard } from "./store";

function NotFound() {
  return (
    <Page narrow>
      <h1 className="page-title">Page not found</h1>
      <Link className="text-link" to="/">Back to overview</Link>
    </Page>
  );
}

function Gate() {
  const { ready, error, reload, branding } = useYard();
  const word = locationWord(branding);
  if (!ready) return <BootScreen word={word} />;
  if (error) return <BootScreen message={error} onRetry={() => void reload()} />;
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Dashboard />} />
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
      </Routes>
    </BrowserRouter>
  );
}

export function App() {
  return <Gate />;
}

import { useEffect, useLayoutEffect, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { protocol } from "./data/protocol";
import { ChromeProvider } from "./state/chrome";
import { AppProvider, useApp } from "./state/store";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { Layout } from "./ui/components/Layout";
import { About } from "./ui/screens/About";
import { Check } from "./ui/screens/Check";
import { End } from "./ui/screens/End";
import { Finder } from "./ui/screens/Finder";
import { Finish } from "./ui/screens/Finish";
import { Helpers } from "./ui/screens/Helpers";
import { Home } from "./ui/screens/Home";
import { Ladder } from "./ui/screens/Ladder";
import { Next } from "./ui/screens/Next";
import { Plan } from "./ui/screens/Plan";
import { Practice } from "./ui/screens/Practice";
import { Progress } from "./ui/screens/Progress";
import { Result } from "./ui/screens/Result";
import { Safety } from "./ui/screens/Safety";
import { Settings } from "./ui/screens/Settings";
import { Settle } from "./ui/screens/Settle";
import { Stage } from "./ui/screens/Stage";
import { StepCard } from "./ui/screens/StepCard";
import { Stuck } from "./ui/screens/Stuck";
import { Welcome } from "./ui/screens/Welcome";
import { Inspector } from "./ui/inspector/Inspector";

function Started({ children }: { children: ReactNode }) {
  const { data } = useApp();
  return data.profile.safetyAcceptedAt === null ? <Navigate to="/" replace /> : <>{children}</>;
}

/** Each new screen starts at the top. In Preview it also tells the Inspector where it is. */
function RouteWatcher() {
  const loc = useLocation();
  const { isPreview } = useApp();
  useEffect(() => {
    window.scrollTo(0, 0);
    if (isPreview && window.parent !== window) {
      window.parent.postMessage({ type: "scw-route", path: loc.pathname }, window.location.origin);
    }
  }, [loc.pathname, isPreview]);
  return null;
}

/** Applies the Colours setting before the first paint: no attribute means "follow the device". */
function ThemeSync() {
  const { data } = useApp();
  const theme = data.settings.theme ?? "system";
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
  }, [theme]);
  return null;
}

function Shell() {
  const { isPreview } = useApp();
  return (
    <>
      <ThemeSync />
      <RouteWatcher />
      <Routes>
        <Route path="/inspect" element={isPreview ? <Navigate to="/" replace /> : <Inspector />} />
        <Route path="*" element={
          <Layout>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/welcome" element={<Welcome />} />
              <Route path="/safety" element={<Safety />} />
              <Route path="/helpers" element={<Started><Helpers /></Started>} />
              <Route path="/check" element={<Started><Check /></Started>} />
              <Route path="/ladder" element={<Started><Ladder /></Started>} />
              <Route path="/step/:id" element={<Started><StepCard /></Started>} />
              <Route path="/practice" element={<Started><Practice /></Started>} />
              <Route path="/result" element={<Started><Result /></Started>} />
              <Route path="/next" element={<Started><Next /></Started>} />
              <Route path="/stuck/:id" element={<Started><Stuck /></Started>} />
              <Route path="/end" element={<Started><End /></Started>} />
              <Route path="/stage/:id" element={<Started><Stage /></Started>} />
              <Route path="/plan" element={<Started><Plan /></Started>} />
              <Route path="/finish" element={<Started><Finish /></Started>} />
              <Route path="/settle" element={<Settle />} />
              <Route path="/finder" element={<Finder />} />
              <Route path="/progress" element={<Progress />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/about" element={<About />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        } />
      </Routes>
    </>
  );
}

export function App() {
  return (
    <ErrorBoundary p={protocol}>
      <AppProvider p={protocol} search={window.location.search}>
        <ChromeProvider>
          <HashRouter>
            <Shell />
          </HashRouter>
        </ChromeProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}

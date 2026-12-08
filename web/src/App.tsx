import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';

// Each page is its own chunk: a visitor downloads the 3D scene, charts or admin screens only when opening them.
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

const SiteOverview = page(() => import('./pages/SiteOverview'), 'SiteOverview');
const MachinesIndex = page(() => import('./pages/MachinesIndex'), 'MachinesIndex');
const MachineDetails = page(() => import('./pages/MachineDetails'), 'MachineDetails');
const Login = page(() => import('./pages/Login'), 'Login');
const Profile = page(() => import('./pages/Profile'), 'Profile');
const Staff = page(() => import('./pages/Staff'), 'Staff');
const HistoricalData = page(() => import('./pages/HistoricalData'), 'HistoricalData');
const ReplayPage = page(() => import('./pages/HistoricalData'), 'ReplayPage');
const NotFound = page(() => import('./pages/Placeholders'), 'NotFound');
const Control = page(() => import('./pages/Control'), 'Control');
const Audit = page(() => import('./pages/Audit'), 'Audit');
const AiCenter = page(() => import('./pages/AiCenter'), 'AiCenter');
const Comparison = page(() => import('./pages/Comparison'), 'Comparison');
const Maintenance = page(() => import('./pages/Maintenance'), 'Maintenance');

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<AppShell />}>
          <Route index element={<SiteOverview />} />
          <Route path="machines" element={<MachinesIndex />} />
          <Route path="machines/:id" element={<MachineDetails />} />
          <Route path="data" element={<HistoricalData />} />
          <Route path="data/:id" element={<ReplayPage />} />
          <Route path="ai" element={<AiCenter />} />
          <Route path="compare" element={<Comparison />} />
          <Route path="maintenance" element={<Maintenance />} />
          <Route path="control" element={<Control />} />
          <Route path="audit" element={<Audit />} />
          <Route path="staff" element={<Staff />} />
          <Route path="profile" element={<Profile />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { SiteOverview } from './pages/SiteOverview';
import { MachinesIndex } from './pages/MachinesIndex';
import { MachineDetails } from './pages/MachineDetails';
import { Login } from './pages/Login';
import { Profile } from './pages/Profile';
import { Staff } from './pages/Staff';
import { HistoricalData, ReplayPage } from './pages/HistoricalData';
import { NotFound } from './pages/Placeholders';
import { Control } from './pages/Control';
import { Audit } from './pages/Audit';
import { AiCenter } from './pages/AiCenter';
import { Comparison } from './pages/Comparison';
import { Maintenance } from './pages/Maintenance';

export default function App() {
  return (
    <BrowserRouter>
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
    </BrowserRouter>
  );
}

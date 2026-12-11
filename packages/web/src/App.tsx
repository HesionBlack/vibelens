import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import { WorkspaceProvider } from '@/context/WorkspaceContext';
import { AppShell } from '@/components/layout/AppShell';
import { LifecyclePage } from '@/pages/LifecyclePage';
import { MindMapPage } from '@/pages/MindMapPage';
import { TasksPage } from '@/pages/TasksPage';
import { ReleasePage } from '@/pages/ReleasePage';
import { OverviewPage } from '@/pages/OverviewPage';
import { MatrixPage } from '@/pages/MatrixPage';
import { CasesPage } from '@/pages/CasesPage';
import { RunsPage } from '@/pages/RunsPage';
import { TriagePage } from '@/pages/TriagePage';
import { IntegrationsPage } from '@/pages/IntegrationsPage';
import { SettingsPage } from '@/pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <WorkspaceProvider>
            <AppShell>
              <Routes>
                <Route path="/" element={<LifecyclePage />} />
                <Route path="/mindmap" element={<MindMapPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/release" element={<ReleasePage />} />
                <Route path="/quality" element={<OverviewPage />} />
                <Route path="/matrix" element={<MatrixPage />} />
                <Route path="/cases" element={<CasesPage />} />
                <Route path="/runs" element={<RunsPage />} />
                <Route path="/triage" element={<TriagePage />} />
                <Route path="/integrations" element={<IntegrationsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppShell>
          </WorkspaceProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

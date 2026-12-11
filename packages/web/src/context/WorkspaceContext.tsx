import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectDTO, ReleaseVersionDTO } from '@vibelens/shared';
import { api } from '@/lib/api';

interface WorkspaceContextValue {
  projects: ProjectDTO[];
  versions: ReleaseVersionDTO[];
  projectKey: string;
  versionName: string;
  activeProject?: ProjectDTO;
  activeVersion?: ReleaseVersionDTO;
  setProjectKey: (key: string) => void;
  setVersionName: (ver: string) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  sseConnected: boolean;
  isLoading: boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [projectKey, setProjectKeyState] = useState<string>(
    () => localStorage.getItem('vibelens.projectKey') || '',
  );
  const [versionName, setVersionNameState] = useState<string>(
    () => localStorage.getItem('vibelens.versionName') || '',
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('vibelens.theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [sseConnected, setSseConnected] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('vibelens.theme', theme);
  }, [theme]);

  // Live SSE sync with local server
  useEffect(() => {
    const es = new EventSource('/api/v1/events');
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    const refreshAll = () => {
      qc.invalidateQueries();
    };
    const events = [
      'project:changed',
      'version:changed',
      'case:changed',
      'run:ingested',
      'triage:updated',
      'fix:recorded',
      'environment:changed',
      'runner:updated',
    ];
    for (const ev of events) {
      es.addEventListener(ev, refreshAll);
    }
    return () => {
      es.close();
    };
  }, [qc]);

  const { data: projects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ['projects'],
    queryFn: api.listProjects,
  });

  useEffect(() => {
    if (loadingProjects) return;
    if (projects.length === 0) {
      if (projectKey) {
        setProjectKeyState('');
        localStorage.removeItem('vibelens.projectKey');
      }
      if (versionName) {
        setVersionNameState('');
        localStorage.removeItem('vibelens.versionName');
      }
      return;
    }
    if (!projects.some((p) => p.key === projectKey)) {
      const next = projects[0].key;
      setProjectKeyState(next);
      localStorage.setItem('vibelens.projectKey', next);
    }
  }, [projects, projectKey, versionName, loadingProjects]);

  const projectExists = projects.some((p) => p.key === projectKey);

  const { data: versions = [], isLoading: loadingVersions } = useQuery({
    queryKey: ['versions', projectKey],
    queryFn: () => api.listVersions(projectKey),
    enabled: projectExists,
  });

  useEffect(() => {
    if (loadingVersions) return;
    if (!projectExists || versions.length === 0) {
      if (versionName) {
        setVersionNameState('');
        localStorage.removeItem('vibelens.versionName');
      }
      return;
    }
    if (!versions.some((v) => v.versionName === versionName)) {
      const preferred =
        [...versions].reverse().find((v) => v.status === 'testing') ??
        versions[versions.length - 1];
      setVersionNameState(preferred.versionName);
      localStorage.setItem('vibelens.versionName', preferred.versionName);
    }
  }, [versions, versionName, loadingVersions, projectExists]);

  const setProjectKey = (key: string) => {
    setProjectKeyState(key);
    localStorage.setItem('vibelens.projectKey', key);
    setVersionNameState('');
  };

  const setVersionName = (ver: string) => {
    setVersionNameState(ver);
    localStorage.setItem('vibelens.versionName', ver);
  };

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      projects,
      versions,
      projectKey,
      versionName,
      activeProject: projects.find((p) => p.key === projectKey),
      activeVersion: versions.find((v) => v.versionName === versionName),
      setProjectKey,
      setVersionName,
      theme,
      toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
      sseConnected,
      isLoading: loadingProjects || loadingVersions,
    }),
    [projects, versions, projectKey, versionName, theme, sseConnected, loadingProjects, loadingVersions],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}

import React from 'react';
import { createBrowserRouter, Navigate, Route, RouterProvider, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { SessionExpiredDialog } from './components/SessionExpiredDialog';
import { LoginPage } from './pages/LoginPage';
import { ForcedPasswordPage } from './pages/ForcedPasswordPage';
import { FilesPage } from './pages/FilesPage';
import { TablePage } from './pages/TablePage';
import { PlotStudioPage } from './pages/PlotStudioPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { AdminUsersPage } from './pages/AdminUsersPage';

const AppRoutes: React.FC = () => {
  const { user, loading, expired } = useAuth();

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F6F8FA] text-sm text-[#475569]">
        Carregando MD Data Hub...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (user.must_change_password) {
    return <ForcedPasswordPage />;
  }

  return (
    <>
    {expired && <SessionExpiredDialog />}
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/files" element={<FilesPage />} />
        <Route path="/table/:nodeId" element={<TablePage />} />
        <Route path="/studio" element={<PlotStudioPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        {user.role === 'admin' && <Route path="/admin/users" element={<AdminUsersPage />} />}
        <Route path="*" element={<Navigate to="/files" replace />} />
      </Route>
    </Routes>
    </>
  );
};

// Roteador "de dados": necessário para bloquear a navegação com trabalho não salvo (useBlocker)
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    ),
  },
]);

export const App: React.FC = () => <RouterProvider router={router} />;

export default App;

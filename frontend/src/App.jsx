import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';

import DashboardLayout from './components/DashboardLayout';
import Login          from './pages/Login';
import Signup         from './pages/Signup';
import Projects       from './pages/Projects';
import Agents         from './pages/Agents';
import GithubImport   from './pages/GithubImport';
import Activity       from './pages/Activity';
import Settings       from './pages/Settings';
import Workspace      from './pages/Workspace';
import { AuthenticateWithRedirectCallback } from '@clerk/react';

// Guard: redirect to /login if not authenticated
function PrivateRoute({ children }) {
  const { token, loading } = useAuth();
  if (loading) return <div style={{ display:'flex',alignItems:'center',justifyContent:'center',height:'100vh' }}><span className="spinner spinner-lg"/></div>;
  return token ? children : <Navigate to="/login" replace />;
}

// Guard: redirect to /projects if already logged in
function PublicRoute({ children }) {
  const { token, loading } = useAuth();
  if (loading) return null;
  return token ? <Navigate to="/projects" replace /> : children;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login"  element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/signup" element={<PublicRoute><Signup /></PublicRoute>} />
      <Route path="/sso-callback" element={<AuthenticateWithRedirectCallback />} />

      {/* Protected dashboard */}
      <Route path="/" element={<PrivateRoute><DashboardLayout /></PrivateRoute>}>
        <Route index element={<Navigate to="/projects" replace />} />
        <Route path="projects"      element={<Projects />} />
        <Route path="agents"        element={<Agents />} />
        <Route path="github-import" element={<GithubImport />} />
        <Route path="activity"      element={<Activity />} />
        <Route path="workspace/:projectId" element={<Workspace />} />
        <Route path="settings"      element={<Settings />} />
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/projects" replace />} />
    </Routes>
  );
}

export default function App({ clerkMode = false }) {
  return (
    <AuthProvider clerkMode={clerkMode}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}

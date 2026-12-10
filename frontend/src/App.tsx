import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { LoadingState } from "./components/PageStates";
import { authClient } from "./lib/authClient";
import { DashboardPage } from "./pages/DashboardPage";
import { LandingPage } from "./pages/LandingPage";
import { RepositoryPage } from "./pages/RepositoryPage";
import { SignInPage } from "./pages/SignInPage";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const session = authClient.useSession();
  if (session.isPending) {
    return (
      <main className="auth-loading">
        <LoadingState label="Checking your session..." />
      </main>
    );
  }
  if (!session.data?.user) {
    return <Navigate to="/sign-in" replace />;
  }
  return children;
}

function SignInRoute() {
  const session = authClient.useSession();
  if (session.isPending) {
    return (
      <main className="auth-loading">
        <LoadingState label="Checking your session..." />
      </main>
    );
  }
  if (session.data?.user) {
    return <Navigate to="/dashboard" replace />;
  }
  return <SignInPage />;
}

export default function App() {
  useEffect(() => {
    document.documentElement.lang = "en";
  }, []);

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/sign-in" element={<SignInRoute />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/repos/:id"
        element={
          <ProtectedRoute>
            <RepositoryPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

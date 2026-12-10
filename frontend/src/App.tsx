import React, { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { LoadingSpinner } from './components/common/LoadingSpinner';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';

// Lazy-loaded route pages for optimal bundle splitting
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CandidateListPage = lazy(() => import('./pages/candidates/CandidateListPage').then((m) => ({ default: m.CandidateListPage })));
const CandidateRegistrationForm = lazy(() => import('./pages/candidates/CandidateRegistrationForm').then((m) => ({ default: m.CandidateRegistrationForm })));
const JobListPage = lazy(() => import('./pages/jobs/JobListPage').then((m) => ({ default: m.JobListPage })));
const JobCreateForm = lazy(() => import('./pages/jobs/JobCreateForm').then((m) => ({ default: m.JobCreateForm })));
const ApplicationListPage = lazy(() => import('./pages/applications/ApplicationListPage').then((m) => ({ default: m.ApplicationListPage })));
const ResumeManagementPage = lazy(() => import('./pages/resumes/ResumeManagementPage').then((m) => ({ default: m.ResumeManagementPage })));
const AIAssistantPage = lazy(() => import('./pages/ai/AIAssistantPage').then((m) => ({ default: m.AIAssistantPage })));
const AIScreeningPage = lazy(() => import('./pages/ai/AIScreeningPage').then((m) => ({ default: m.AIScreeningPage })));
const EthicalGuardPage = lazy(() => import('./pages/ethical/EthicalGuardPage').then((m) => ({ default: m.EthicalGuardPage })));
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const CareersHomePage = lazy(() => import('./pages/careers/CareersHomePage').then((m) => ({ default: m.CareersHomePage })));
const PublicJobDetailPage = lazy(() => import('./pages/careers/PublicJobDetailPage').then((m) => ({ default: m.PublicJobDetailPage })));
const PublicJobApplyPage = lazy(() => import('./pages/careers/PublicJobApplyPage').then((m) => ({ default: m.PublicJobApplyPage })));

const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-800">
      <Navbar onToggleSidebar={() => setSidebarOpen((prev) => !prev)} />
      <div className="flex-1 flex overflow-hidden">
        <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
          {children}
        </main>
      </div>
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50"><LoadingSpinner /></div>}>
          <Routes>
          {/* ========================================================= */}
          {/* 1. PUBLIC CAREERS WEBSITE ROUTES (No Login Required)      */}
          {/* ========================================================= */}
          <Route path="/" element={<CareersHomePage />} />
          <Route path="/careers" element={<CareersHomePage />} />
          <Route path="/careers/jobs" element={<CareersHomePage />} />
          <Route path="/careers/jobs/:id" element={<PublicJobDetailPage />} />
          <Route path="/careers/apply/:jobId" element={<PublicJobApplyPage />} />

          {/* ========================================================= */}
          {/* 2. AUTHENTICATION ROUTES                                  */}
          {/* ========================================================= */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* ========================================================= */}
          {/* 3. PROTECTED HR RECRUITMENT MANAGEMENT PORTAL             */}
          {/* ========================================================= */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <DashboardPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/candidates"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <CandidateListPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/candidates/register"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <CandidateRegistrationForm />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/jobs"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <JobListPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/jobs/new"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <JobCreateForm />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/applications"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <ApplicationListPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/resumes"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <ResumeManagementPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <AIScreeningPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-assistant"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <AIAssistantPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/ethical-guard"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <EthicalGuardPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <SettingsPage />
                </AppLayout>
              </ProtectedRoute>
            }
          />

          {/* Catch-all redirect to public careers website */}
          <Route path="*" element={<Navigate to="/careers" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;

import { Routes, Route, Navigate } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import { AuthProvider } from './contexts/AuthContext'
import { ToastProvider } from './components/Toast'
import { AssistantProvider } from './contexts/AssistantContext'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { BuildUpdateNotice } from './components/BuildUpdateNotice'
import RootAssistantSettings from './components/RootAssistantSettings'
import { ProtectedRoute } from './components/ProtectedRoute'
import { NotificationsGate } from './components/NotificationsGate'

const AzyAgentDrawer = lazy(() => import('./components/AzyAgentDrawer').then(module => ({ default: module.AzyAgentDrawer })))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const AcceptInvitePage = lazy(() => import('./pages/AcceptInvitePage'))
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'))
const BoardPage = lazy(() => import('./pages/BoardPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'))
const AdminAttachmentsPage = lazy(() => import('./pages/AdminAttachmentsPage'))
const AdminFeaturesPage = lazy(() => import('./pages/AdminFeaturesPage'))
const AdminNotificationsPage = lazy(() => import('./pages/AdminNotificationsPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const ProjectDashboardPage = lazy(() => import('./pages/ProjectDashboardPage'))
const HelpPage = lazy(() => import('./pages/HelpPage'))
const OAuthAuthorizePage = lazy(() => import('./pages/OAuthAuthorizePage'))

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
      <AssistantProvider>
      <AppErrorBoundary>
      <Suspense fallback={<div className="flex items-center justify-center h-screen bg-background"><div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" /></div>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/accept-invite" element={<AcceptInvitePage />} />
          <Route path="/oauth/authorize" element={<ProtectedRoute><OAuthAuthorizePage /></ProtectedRoute>} />
          <Route path="/projects" element={<ProtectedRoute><ProjectsPage /></ProtectedRoute>} />
          <Route path="/projects/:projectId/board" element={<ProtectedRoute><BoardPage /></ProtectedRoute>} />
          <Route path="/projects/:projectId/dashboard" element={<ProtectedRoute><ProjectDashboardPage /></ProtectedRoute>} />
          <Route path="/projects/:projectId/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
          <Route path="/account" element={<ProtectedRoute><AccountPage /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><NotificationsGate><NotificationsPage /></NotificationsGate></ProtectedRoute>} />
          <Route path="/help" element={<ProtectedRoute><HelpPage /></ProtectedRoute>} />
          <Route path="/help/:slug" element={<ProtectedRoute><HelpPage /></ProtectedRoute>} />
          <Route path="/admin/users" element={<ProtectedRoute><AdminUsersPage /></ProtectedRoute>} />
          <Route path="/admin/attachments" element={<ProtectedRoute><AdminAttachmentsPage /></ProtectedRoute>} />
          <Route path="/admin/features" element={<ProtectedRoute><AdminFeaturesPage /></ProtectedRoute>} />
          <Route path="/admin/notifications" element={<ProtectedRoute><NotificationsGate><AdminNotificationsPage /></NotificationsGate></ProtectedRoute>} />
          <Route path="/admin/assistant" element={<ProtectedRoute><RootAssistantSettings /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/projects" replace />} />
        </Routes>
      </Suspense>
      </AppErrorBoundary>
      <BuildUpdateNotice />
      <Suspense fallback={null}>
        <AzyAgentDrawer />
      </Suspense>
      </AssistantProvider>
      </ToastProvider>
    </AuthProvider>
  )
}

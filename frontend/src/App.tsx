import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider } from './lib/auth'
import { ThemeProvider } from './lib/theme'
import { AuditPage } from './pages/AuditPage'
import { CertifyPage } from './pages/CertifyPage'
import { DashboardPage } from './pages/DashboardPage'
import { DocumentDetailPage } from './pages/DocumentDetailPage'
import { DocumentsPage } from './pages/DocumentsPage'
import { ExplorerPage } from './pages/ExplorerPage'
import { LandingPage } from './pages/LandingPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OrganizationsPage } from './pages/OrganizationsPage'
import { SettingsPage } from './pages/SettingsPage'
import { StudentPage } from './pages/StudentPage'
import { UsersPage } from './pages/UsersPage'
import { VerifyPage } from './pages/VerifyPage'

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/verify" element={<VerifyPage />} />

            <Route element={<ProtectedRoute allowedRoles={['ADMIN','ISSUER','STUDENT']} />}>
              <Route element={<Layout />}>
                <Route path="/documents" element={<DocumentsPage />} />
                <Route path="/documents/:id" element={<DocumentDetailPage />} />
                <Route path="/explorer" element={<ExplorerPage />} />
                <Route path="/settings" element={<SettingsPage />} />

                <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'ISSUER']} />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/audit" element={<AuditPage />} />
                  <Route path="/users" element={<UsersPage />} />
                </Route>

                <Route element={<ProtectedRoute allowedRoles={['STUDENT']} />}>
                  <Route path="/student" element={<StudentPage />} />
                </Route>

                <Route element={<ProtectedRoute allowedRoles={['ISSUER']} />}>
                  <Route path="/certify" element={<CertifyPage />} />
                </Route>

                <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
                  <Route path="/organizations" element={<OrganizationsPage />} />
                </Route>
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  )
}
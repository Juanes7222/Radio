import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router'
import { LazyMotion, domAnimation, MotionConfig } from 'framer-motion'
import '@fontsource-variable/ibm-plex-sans'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import './index.css'
import App from './App.tsx'
import { AdminAuthProvider } from './hooks/index.ts'
import { AudioPlayerProvider } from './contexts/AudioPlayerContext.tsx'
import { PublicLayout } from './components/layout/PublicLayout.tsx'
import { MaintenanceGate } from './components/layout/MaintenanceGate.tsx'
import { Toaster } from './components/ui/sonner.tsx'
import { RouteFallback } from './components/RouteFallback.tsx'

// Route-level code splitting: these chunks only load when the user
// visits the corresponding route, keeping the initial bundle small.
const ProgramacionPage = lazy(() => import('./pages/ProgramacionPage.tsx'))
const OpinionesPage = lazy(() => import('./pages/OpinionesPage.tsx'))
const ReadingTodayPage = lazy(() => import('./pages/ReadingTodayPage.tsx'))
const AboutPage = lazy(() => import('./pages/info/who-we-are.tsx'))
const PrivacyPolicyPage = lazy(() => import('./pages/info/privacy.tsx'))
const TermsPage = lazy(() => import('./pages/info/terms.tsx'))
const DataTreatmentPage = lazy(() => import('./pages/info/data-treatment.tsx'))
const CookiesPage = lazy(() => import('./pages/info/cookies.tsx'))

const AdminLogin = lazy(() => import('./pages/admin/AdminLogin.tsx'))
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout.tsx'))
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard.tsx'))
const AdminPlaylists = lazy(() => import('./pages/admin/AdminPlaylists.tsx'))
const AdminRotations = lazy(() => import('./pages/admin/AdminRotations.tsx'))
const AdminPrograms = lazy(() => import('./pages/admin/AdminPrograms.tsx'))
const AdminBumpers = lazy(() => import('./pages/admin/AdminBumpers.tsx'))
const AdminReadingHistory = lazy(() => import('./pages/admin/AdminReadingHistory.tsx'))
const AdminRequests = lazy(() => import('./pages/admin/AdminRequests.tsx'))
const AdminPrayerRequests = lazy(() => import('./pages/admin/AdminPrayerRequests.tsx'))
const AdminFeedback = lazy(() => import('./pages/admin/AdminFeedback.tsx'))
const AdminStreaming = lazy(() => import('./pages/admin/AdminStreaming.tsx'))
const AdminSchedule = lazy(() => import('./pages/admin/AdminSchedule.tsx'))
const AdminScheduleCategories = lazy(() => import('./pages/admin/AdminScheduleCategories.tsx'))
const AdminNotificationPrograms = lazy(() => import('./pages/admin/AdminNotificationPrograms.tsx'))
const AdminUpload = lazy(() => import('./pages/admin/AdminUpload.tsx'))
const AdminLocutor = lazy(() => import('./pages/admin/locutor/index.tsx'))
const AdminDevices = lazy(() => import('./pages/admin/AdminDevices.tsx'))
const DeviceRegistrySection = lazy(() => import('./pages/admin/devices/DeviceRegistrySection.tsx'))
const PushNotificationSection = lazy(() => import('./pages/admin/devices/PushNotificationSection.tsx'))
const ZoneRecalcSection = lazy(() => import('./pages/admin/devices/ZoneRecalcSection.tsx'))
const AdminNotices = lazy(() => import('./pages/admin/AdminNotices.tsx'))
const AdminYouTube = lazy(() => import('./pages/admin/AdminYouTube.tsx'))
const AdminLogs = lazy(() => import('./pages/admin/AdminLogs.tsx'))
const AdminJobs = lazy(() => import('./pages/admin/AdminJobs.tsx'))
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers.tsx'))
const AdminBackups = lazy(() => import('./pages/admin/AdminBackups.tsx'))
const AdminHealth = lazy(() => import('./pages/admin/AdminHealth.tsx'))
const AdminSettings = lazy(() => import('./pages/admin/AdminSettings.tsx'))
const AdminMaintenance = lazy(() => import('./pages/admin/AdminMaintenance.tsx'))
const AdminPlaybackHistory = lazy(() => import('./pages/admin/AdminPlaybackHistory.tsx'))
const AdminAudience = lazy(() => import('./pages/admin/AdminAudience.tsx'))
const AdminLive = lazy(() => import('./pages/admin/AdminLive.tsx'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.8 }}>
        <AdminAuthProvider>
          <AudioPlayerProvider>
            <BrowserRouter>
              <Toaster richColors position="bottom-center" />
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                {/* Rutas Publicas con Layout (incluye MiniPlayer). El gate
                    antecede al layout: durante un mantenimiento no se monta ni
                    el reproductor ni la navegación. */}
                <Route element={<MaintenanceGate><PublicLayout /></MaintenanceGate>}>
                  <Route path="/" element={<App />} />
                  <Route path="/programacion" element={<ProgramacionPage />} />
                  <Route path="/opiniones" element={<OpinionesPage />} />
                  <Route path="/lectura-de-hoy" element={<ReadingTodayPage />} />
                  <Route path="/info/who-we-are" element={<AboutPage />} />
                  <Route path="/info/privacy" element={<PrivacyPolicyPage />} />
                  <Route path="/info/terms" element={<TermsPage />} />
                  <Route path="/info/data-treatment" element={<DataTreatmentPage />} />
                  <Route path="/info/cookies" element={<CookiesPage />} />
                </Route>

                <Route path="/info/*" element={<Navigate to="/info/who-we-are" replace />} />

                {/* Panel de administracion */}
                <Route path="/admin/login" element={<AdminLogin />} />
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                  <Route path="dashboard" element={<AdminDashboard />} />
                  <Route path="playlists" element={<AdminPlaylists />} />
                  <Route path="rotations" element={<AdminRotations />} />
                  <Route path="programs" element={<AdminPrograms />} />
                  <Route path="bumpers" element={<AdminBumpers />} />
                  <Route path="reading-history" element={<AdminReadingHistory />} />
                  <Route path="requests" element={<AdminRequests />} />
                  <Route path="prayer" element={<AdminPrayerRequests />} />
                  <Route path="feedback" element={<AdminFeedback />} />
                  <Route path="streaming" element={<AdminStreaming />} />
                  <Route path="live" element={<AdminLive />} />
                  <Route path="schedule" element={<AdminSchedule />} />
                  <Route path="schedule/categories" element={<AdminScheduleCategories />} />
                  <Route path="notification-programs" element={<AdminNotificationPrograms />} />
                  <Route path="upload" element={<AdminUpload />} />
                  <Route path="locutor" element={<AdminLocutor />} />
                  <Route path="devices" element={<AdminDevices />}>
                    <Route index element={<Navigate to="dispositivos" replace />} />
                    <Route path="dispositivos" element={<DeviceRegistrySection />} />
                    <Route path="notificaciones" element={<PushNotificationSection />} />
                    <Route path="zonas" element={<ZoneRecalcSection />} />
                  </Route>
                  <Route path="notices" element={<AdminNotices />} />
                  <Route path="youtube" element={<AdminYouTube />} />
                  <Route path="logs" element={<AdminLogs />} />
                  <Route path="jobs" element={<AdminJobs />} />
                  <Route path="backups" element={<AdminBackups />} />
                  <Route path="health" element={<AdminHealth />} />
                  <Route path="settings" element={<AdminSettings />} />
                  <Route path="maintenance" element={<AdminMaintenance />} />
                  <Route path="playback-history" element={<AdminPlaybackHistory />} />
                  <Route path="audience" element={<AdminAudience />} />
                  <Route path="users" element={<AdminUsers />} />
                </Route>

                {/* Fallback */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
            </BrowserRouter>
          </AudioPlayerProvider>
        </AdminAuthProvider>
        </MotionConfig>
      </LazyMotion>
  </StrictMode>,
)

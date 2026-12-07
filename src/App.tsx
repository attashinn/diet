import { useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/hooks/useAuth";
import ProtectedRoute from "@/components/ProtectedRoute";

import LandingHome from "./pages/landing/LandingHome";
import ApplyPage from "./pages/landing/ApplyPage";
import FacultyMembersPage from "./pages/landing/FacultyMembersPage";
import VisionPage from "./pages/landing/VisionPage";
import AtAGlancePage from "./pages/landing/AtAGlancePage";
import AboutPage from "./pages/landing/AboutPage";
import OurVisionPage from "./pages/landing/OurVisionPage";
import ComputerEngineeringPage from "./pages/landing/departments/ComputerEngineeringPage";
import CivilEngineeringPage from "./pages/landing/departments/CivilEngineeringPage";
import ElectricalEngineeringPage from "./pages/landing/departments/ElectricalEngineeringPage";
import TextileEngineeringPage from "./pages/landing/departments/TextileEngineeringPage";
import MechanicalEngineeringPage from "./pages/landing/departments/MechanicalEngineeringPage";
import AutomobileEngineeringPage from "./pages/landing/departments/AutomobileEngineeringPage";

import Index from "./pages/Index";
import Auth from "./pages/Auth";
import TeacherDashboard from "./pages/TeacherDashboard";
import HodDashboard from "./pages/HodDashboard";
import Coursework from "./pages/Coursework";
import CourseMaterials from "./pages/CourseMaterials";
import StudentDashboard from "./pages/StudentDashboard";
import SubjectManagement from "./pages/SubjectManagement";
import TeacherAssignment from "./pages/TeacherAssignment";
import Attendance from "./pages/Attendance";
import AssessmentMarks from "./pages/AssessmentMarks";
import Examinations from "./pages/Examinations";
import ResultSheet from "./pages/ResultSheet";
import TeacherRegistration from "./pages/TeacherRegistration";
import TeacherList from "./pages/TeacherList";
import StudentList from "./pages/StudentList";
import FeeManagement from "./pages/FeeManagement";
import PaymentEntry from "./pages/PaymentEntry";
import FinancialReports from "./pages/FinancialReports";
import AdminPanel from "./pages/AdminPanel";
import Profile from "./pages/Profile";
import RoutineManagement from "./pages/RoutineManagement";
import TeacherPerformance from "./pages/TeacherPerformance";
import Notifications from "./pages/Notifications";
import NotificationSettings from "./pages/NotificationSettings";
import ScholarshipCalculator from "./pages/ScholarshipCalculator";
import BatchFeeDeclaration from "./pages/BatchFeeDeclaration";
import LedgerManagement from "./pages/LedgerManagement";
import StudentRegistration from "./pages/StudentRegistration";
import AccountsDashboard from "./pages/AccountsDashboard";
import FeeStructureAdmin from "./pages/FeeStructureAdmin";
import CustomInvoices from "./pages/CustomInvoices";
import ActivityLogs from "./pages/ActivityLogs";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const ScrollManager = () => {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const id = hash.replace(/^#/, "");
      const timer = setTimeout(() => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior: "smooth" });
        }
      }, 60);
      return () => clearTimeout(timer);
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return null;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="light" forcedTheme="light" enableSystem={false} disableTransitionOnChange>
      <TooltipProvider>
        <AuthProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <ScrollManager />
            <Routes>
              {/* Public Landing & Institutional Website Routes */}
              <Route path="/" element={<LandingHome />} />
              <Route path="/portals" element={<Index />} />
              <Route path="/apply" element={<ApplyPage />} />
              <Route path="/admission" element={<Navigate to="/apply" replace />} />
              <Route path="/faculty-members" element={<FacultyMembersPage />} />
              <Route path="/faculty" element={<Navigate to="/faculty-members" replace />} />
              <Route path="/vision" element={<VisionPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/our-vision" element={<OurVisionPage />} />
              <Route path="/at-a-glance" element={<AtAGlancePage />} />
              <Route path="/departments/computer-engineering" element={<ComputerEngineeringPage />} />
              <Route path="/departments/civil-engineering" element={<CivilEngineeringPage />} />
              <Route path="/departments/electrical-engineering" element={<ElectricalEngineeringPage />} />
              <Route path="/departments/textile-engineering" element={<TextileEngineeringPage />} />
              <Route path="/departments/mechanical-engineering" element={<MechanicalEngineeringPage />} />
              <Route path="/departments/automobile-engineering" element={<AutomobileEngineeringPage />} />
              <Route path="/diploma-in-computer-engineering" element={<Navigate to="/departments/computer-engineering" replace />} />
              <Route path="/diploma-in-civil-engineering" element={<Navigate to="/departments/civil-engineering" replace />} />
              <Route path="/diploma-in-electrical-engineering" element={<Navigate to="/departments/electrical-engineering" replace />} />
              <Route path="/diploma-in-textile-engineering" element={<Navigate to="/departments/textile-engineering" replace />} />
              <Route path="/diploma-in-mechanical-engineering" element={<Navigate to="/departments/mechanical-engineering" replace />} />
              <Route path="/diploma-in-automobile-engineering" element={<Navigate to="/departments/automobile-engineering" replace />} />
              <Route path="/auth" element={<Auth />} />

              {/* Admin Portal Routes */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminPanel />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher-registration"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <TeacherRegistration />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/accounts/fee-structure"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <FeeStructureAdmin />
                  </ProtectedRoute>
                }
              />

              {/* Accounts Portal Routes */}
              <Route
                path="/accounts"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <AccountsDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/accounts/custom-invoices"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <CustomInvoices />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/batch-fee-declaration"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <BatchFeeDeclaration />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/ledger"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <LedgerManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/payment-entry"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <PaymentEntry />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financial-reports"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <FinancialReports />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/fee-management"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <FeeManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/activity-logs"
                element={
                  <ProtectedRoute allowedRoles={['accountant', 'admin']}>
                    <ActivityLogs />
                  </ProtectedRoute>
                }
              />

              {/* Teacher Portal Routes */}
              <Route
                path="/teacher"
                element={
                  <ProtectedRoute allowedRoles={['teacher']} portalExclusive>
                    <TeacherDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/subjects"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                    <SubjectManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher-assignment"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'hod']}>
                    <TeacherAssignment />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/hod"
                element={
                  <ProtectedRoute allowedRoles={['hod']} portalExclusive>
                    <HodDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/attendance"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                    <Attendance />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/assessment-marks"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                    <AssessmentMarks />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher-list"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                    <TeacherList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/student-list"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                    <StudentList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/student-registration"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                    <StudentRegistration />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher-performance"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                    <TeacherPerformance />
                  </ProtectedRoute>
                }
              />

              {/* Student Portal Routes */}
              <Route
                path="/student"
                element={
                  <ProtectedRoute allowedRoles={['student']} portalExclusive>
                    <StudentDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/scholarship-calculator"
                element={
                  <ProtectedRoute allowedRoles={['student', 'teacher', 'admin']}>
                    <ScholarshipCalculator />
                  </ProtectedRoute>
                }
              />

              {/* Shared Academic & Common Routes */}
              <Route
                path="/examinations"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin', 'student']}>
                    <Examinations />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/result-sheet"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin', 'student']}>
                    <ResultSheet />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/routine"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin', 'student']}>
                    <RoutineManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/coursework"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin', 'student']}>
                    <Coursework />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/materials"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin', 'student']}>
                    <CourseMaterials />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <Profile />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/notifications"
                element={
                  <ProtectedRoute>
                    <Notifications />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/notification-settings"
                element={
                  <ProtectedRoute>
                    <NotificationSettings />
                  </ProtectedRoute>
                }
              />
              <Route path="/settings" element={<Navigate to="/notification-settings" replace />} />

              {/* Catch-all Not Found */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;

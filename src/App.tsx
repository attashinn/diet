import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/hooks/useAuth";
import ProtectedRoute from "@/components/ProtectedRoute";

import Index from "./pages/Index";
import Auth from "./pages/Auth";
import TeacherDashboard from "./pages/TeacherDashboard";
import StudentDashboard from "./pages/StudentDashboard";
import SubjectManagement from "./pages/SubjectManagement";
import TeacherAssignment from "./pages/TeacherAssignment";
import Attendance from "./pages/Attendance";
import AssessmentMarks from "./pages/AssessmentMarks";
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

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <TooltipProvider>
        <AuthProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<Index />} />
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
                  <ProtectedRoute allowedRoles={['admin']}>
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
                  <ProtectedRoute allowedRoles={['teacher', 'admin']} portalExclusive>
                    <TeacherDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/subjects"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                    <SubjectManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher-assignment"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                    <TeacherAssignment />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/attendance"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                    <Attendance />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/assessment-marks"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                    <AssessmentMarks />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher-list"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                    <TeacherList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/student-list"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin']}>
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
                  <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                    <TeacherPerformance />
                  </ProtectedRoute>
                }
              />

              {/* Student Portal Routes */}
              <Route
                path="/student"
                element={
                  <ProtectedRoute allowedRoles={['student', 'admin']} portalExclusive>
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
                path="/result-sheet"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin', 'student']}>
                    <ResultSheet />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/routine"
                element={
                  <ProtectedRoute allowedRoles={['teacher', 'admin', 'student']}>
                    <RoutineManagement />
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

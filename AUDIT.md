# Academic Assessment & Management System (DIET) — Codebase Audit

**Date:** December 1, 2026  
**Target Repository:** `/Users/tashin/Downloads/bteb-buddy-main`  
**Application:** Daffodil Institute of Engineering & Technology (DIET) Academic Assessment & Management Portal  
**Framework Stack:** React 18, Vite 5, Tailwind CSS, shadcn/ui, Supabase (PostgreSQL, GoTrue Auth, Edge Functions)

---

## 1. Executive Summary

This audit assesses the codebase of the Academic Assessment & Management System directly. The codebase was originally bootstrapped from a Lovable template (with historical artifacts referencing Dinajpur Polytechnic Institute / DPI) and has evolved through 39 Supabase SQL migrations. While it contains extensive domain modeling for technical diploma education under the Bangladesh Technical Education Board (BTEB), it suffers from severe systemic issues:

1. **Zero Route Protection:** None of the 30 routes in [App.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/App.tsx) are protected by router-level auth guards (`ProtectedRoute`). Any authenticated student or unauthenticated visitor can enter admin, accounting, grading, or fee management pages via direct URLs.
2. **Layout & Portal Disconnect:** Three completely different layout strategies exist simultaneously (`Sidebar`, `Header` alone, and `DashboardLayout`), causing severe page layout shifts, broken margins, and pages arbitrarily claiming another portal's identity.
3. **Severe Technology Identifier Fragmentation:** The database stores technology in three competing formats (`'85'` numeric string, `'Computer Science and Technology'` English, and `'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'` Bengali). Queries consistently fail to match across `subjects`, `students`, and `technology_fee_structure`.
4. **Duplicate, Conflicting Fee Engines:** An early fee structure (`fees`, `fee_type`, `amount`) coexists unmerged with an advanced BTEB fee billing system (`technology_fee_structure`, `late_fine_rules`, `custom_invoices`, RPC generators). Pages and student dashboards are split between the two models.
5. **PostgreSQL RLS Lockouts:** Critical database policies either miss `FOR UPDATE` or `FOR DELETE` (breaking marks updates and attendance recording) or restrict functions (`get_my_teacher_id`) such that anonymous or un-hydrated queries throw `42501 permission denied`.
6. **Hardcoded Mock Data & Broken Navigation:** Dashboards exhibit hardcoded values (e.g., student counts of 32, 87% attendance), while key navigation items (e.g., `/settings`) route to 404 pages.

---

## 2. System Architecture & Workflows

```mermaid
graph TD
    Client["Browser / Single Page App (Vite + React)"]
    Router["react-router-dom (App.tsx) - 30 Unguarded Routes"]
    
    subgraph Portals ["Target Portal Boundaries"]
        AdminPortal["Admin Portal (/admin, /activity-logs)"]
        TeacherPortal["Teacher Portal (/teacher, /attendance, /assessment-marks)"]
        StudentPortal["Student Portal (/student, /result-sheet)"]
        AccountsPortal["Accounts Portal (/accounts, /fee-management, /ledger, /financial-reports)"]
    end

    subgraph AuthLayer ["Auth & Role Verification"]
        useAuth["useAuth() (Supabase Session + Local Demo)"]
        useUserRole["useUserRole() (RPC get_user_role / profiles.role)"]
        profilesTable[("public.profiles")]
        userRolesTable[("public.user_roles (app_role enum)")]
    end

    subgraph Backend ["Supabase Backend"]
        Postgres[("PostgreSQL 15")]
        RLS["Row Level Security Policies"]
        EdgeFunctions["Deno Edge Functions (invite-user, send-welcome-email)"]
    end

    Client --> Router
    Router --> Portals
    Portals -.-> AuthLayer
    AuthLayer --> Postgres
    Portals --> Postgres
    Portals --> EdgeFunctions
    Postgres --- RLS
```

---

## 3. Focus Area Audits (Traced to Source Code)

### Focus Area 1: Teacher, Student, Admin and Accounts Portal Separation

#### 1.1 Inconsistent Layout Harnesses
The application contains three disjoint layout patterns with no unified portal container:
- **`Sidebar` Direct Embedding:** [TeacherDashboard.tsx#L54](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherDashboard.tsx#L54), [StudentDashboard.tsx#L106](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentDashboard.tsx#L106), [AdminPanel.tsx#L950](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AdminPanel.tsx#L950), [BatchFeeDeclaration.tsx#L168](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/BatchFeeDeclaration.tsx#L168), and [LedgerManagement.tsx#L142](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/LedgerManagement.tsx#L142) manually instantiate `<Sidebar />` with hardcoded `margin-left: 260px`.
- **`DashboardLayout` (Hybrid):** [AccountsDashboard.tsx#L160](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AccountsDashboard.tsx#L160), [CustomInvoices.tsx#L83](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/CustomInvoices.tsx#L83), [FeeStructureAdmin.tsx#L312](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/FeeStructureAdmin.tsx#L312), and [ActivityLogs.tsx#L274](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ActivityLogs.tsx#L274) use `<DashboardLayout />`. However, [DashboardLayout.tsx#L38](file:///Users/tashin/Downloads/bteb-buddy-main/src/components/DashboardLayout.tsx#L38) reads `userRole = (profile?.role as ...) || 'student'`. Since `profile.role` can only be `'teacher' | 'student'`, admins and accountants using `DashboardLayout` are misidentified as students or teachers in the navigation sidebar!
- **`Header` Only (No Sidebar):** 15 pages ([Attendance.tsx#L245](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/Attendance.tsx#L245), [AssessmentMarks.tsx#L432](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AssessmentMarks.tsx#L432), [ResultSheet.tsx#L294](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ResultSheet.tsx#L294), [StudentList.tsx#L382](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentList.tsx#L382), [TeacherList.tsx#L238](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherList.tsx#L238), [SubjectManagement.tsx#L155](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/SubjectManagement.tsx#L155), [FeeManagement.tsx#L145](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/FeeManagement.tsx#L145), [PaymentEntry.tsx#L235](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/PaymentEntry.tsx#L235), [FinancialReports.tsx#L240](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/FinancialReports.tsx#L240), etc.) omit the sidebar completely. Navigating from the dashboard to any sub-feature drops the user into an orphaned layout with only a back button.

#### 1.2 Portal Data Leaks
- **Result Sheet Data Leak:** [ResultSheet.tsx#L64-L120](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ResultSheet.tsx#L64-L120) is declared accessible to `'student'` in [Sidebar.tsx#L55](file:///Users/tashin/Downloads/bteb-buddy-main/src/components/Sidebar.tsx#L55). However, [ResultSheet.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ResultSheet.tsx) defaults to `viewMode === 'all-students'`, allowing any student to query marks, grades, and tabulations for all students across the institute.
- **Subject & Teacher Management Leaks:** [SubjectManagement.tsx#L1-L155](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/SubjectManagement.tsx#L1-L155) allows any authenticated user to create, edit, or delete subjects. [TeacherAssignment.tsx#L29-L59](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherAssignment.tsx#L29-L59) has no admin check, permitting teachers and students to modify teacher assignments.

---

### Focus Area 2: Authentication, Registration, Role Permissions & Route Protection

#### 2.1 Route Guard Absence
In [App.tsx#L48-L84](file:///Users/tashin/Downloads/bteb-buddy-main/src/App.tsx#L48-L84), every single `<Route>` is bare:
```tsx
<Route path="/admin" element={<AdminPanel />} />
<Route path="/accounts" element={<AccountsDashboard />} />
<Route path="/accounts/fee-structure" element={<FeeStructureAdmin />} />
<Route path="/teacher" element={<TeacherDashboard />} />
<Route path="/student" element={<StudentDashboard />} />
```
There is no higher-order `ProtectedRoute` or `RoleGuard`. When an unauthenticated user opens any route:
1. The route immediately mounts.
2. Sub-components trigger network queries against Supabase before local auth state even hydrates.
3. Only pages with manual `useEffect(() => { if (!user) navigate('/auth') })` redirect, while pages lacking it (like [AccountsDashboard.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AccountsDashboard.tsx) and [CustomInvoices.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/CustomInvoices.tsx)) mount completely unprotected.

#### 2.2 Dual Role Source of Truth
The schema stores roles in two disconnected places:
1. `public.profiles.role`: `CHECK (role IN ('teacher', 'student'))` ([20260117034301 migration](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260117034301_62495482-1275-4bda-87d1-7c0f7b8b70f3.sql#L9)).
2. `public.user_roles.role`: `app_role` enum (`'admin'`, `'teacher'`, `'student'`, `'accountant'`) ([20260118102721 migration](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260118102721_fec27960-e2f7-4694-b3c6-f32d6f92db6f.sql#L2)).

Hooks and components inconsistently check one or the other:
- [useUserRole.tsx#L29-L49](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useUserRole.tsx#L29-L49) calls RPC `get_user_role`, falling back to `profiles.role`.
- [DashboardLayout.tsx#L38](file:///Users/tashin/Downloads/bteb-buddy-main/src/components/DashboardLayout.tsx#L38) reads `profile?.role` directly, completely ignoring `user_roles`.
- [BatchFeeDeclaration.tsx#L38](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/BatchFeeDeclaration.tsx#L38) reads `profile?.role`.
- Registration in [Auth.tsx#L37](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/Auth.tsx#L37) only permits choosing `'teacher' | 'student'`, with no workflow for provisioning accountants.

#### 2.3 Registration Dependencies on Edge Functions
Both [TeacherRegistration.tsx#L117](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherRegistration.tsx#L117) and [StudentRegistration.tsx#L120](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentRegistration.tsx#L120) call the Supabase Edge Function `invite-user`:
- `invite-user` expects a valid Supabase `service_role` or admin token and attempts to dispatch emails via Resend API.
- If Resend API keys or valid domains are unconfigured, registration silently throws or fails to generate links, preventing onboarding.

---

### Focus Area 3: Shared Pages Layout & Data Bleed

#### 3.1 Hardcoded Header Props
Pages uniformly import [Header.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/components/Header.tsx) and pass hardcoded props:
- [FeeManagement.tsx#L145](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/FeeManagement.tsx#L145): `<Header userRole="teacher" ... />`
- [PaymentEntry.tsx#L235](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/PaymentEntry.tsx#L235): `<Header userRole="teacher" ... />`
- [FinancialReports.tsx#L240](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/FinancialReports.tsx#L240): `<Header userRole="teacher" ... />`
- [SubjectManagement.tsx#L155](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/SubjectManagement.tsx#L155): `<Header userRole="teacher" ... />`
- [TeacherRegistration.tsx#L157](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherRegistration.tsx#L157): `<Header userRole="teacher" ... />`
- [StudentRegistration.tsx#L174](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentRegistration.tsx#L174): `<Header userRole="teacher" ... />`

An Administrator or Accountant on any of these pages sees a badge stating they are a "Teacher".

#### 3.2 Monolithic Admin Panel Layout
[AdminPanel.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AdminPanel.tsx) is a single 2,427-line file containing tab implementations for Users, Teachers, Students, Subjects, Technologies, and Settings. It embeds duplicates of student registration, teacher editing, and subject forms rather than composing modular, reusable views.

---

### Focus Area 4: Technology, Semester, Subject & Student Relationship Breakdown

#### 4.1 Technology Identifier Mismatch
A catastrophic relationship break exists in how Technology is referenced:
1. In `public.subjects` ([20260118031052 migration](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260118031052_0159a079-6b41-4532-a788-72a13080a6a8.sql#L174)):
   - CST subjects are inserted with `technology = 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'`.
   - Civil subjects ([20260118095408 migration](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260118095408_ab098e76-bda1-42dd-8ebd-a6ba367e6137.sql#L10)) are inserted with `technology = '64'` (the code).
2. In `public.students` ([20260117034301 migration](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260117034301_62495482-1275-4bda-87d1-7c0f7b8b70f3.sql#L36)):
   - Technology defaults to `'অটোমোবাইল'`.
3. In `public.technology_fee_structure` ([20260604132303 migration](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260604132303_eb3f391a-9e53-4b03-bb80-20069e23cc39.sql#L15)):
   - Technology is keyed strictly by `technology_code` (`'85'`, `'64'`, `'67'`, etc.).
4. In [TechnologySelector.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/components/TechnologySelector.tsx):
   - Selecting a technology passes `tech.name_bn`.
5. In [useSubjects.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useSubjects.tsx) and [useStudents.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useStudents.tsx):
   - Queries execute `.eq('technology', technology)`. Because some subjects have `'85'` and others have `'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'`, queries fail to return subjects or students depending on whether the code or name was passed.
   - Database migration [20260604132303](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260604132303_eb3f391a-9e53-4b03-bb80-20069e23cc39.sql#L183) had to write an emergency SQL function `resolve_student_tech_code` using regex `IF v_tech ~ '^[0-9]+$'` to resolve this inconsistency on the database side.

```mermaid
classDiagram
    class Technology {
        +UUID id
        +string code "e.g. 85"
        +string name "Computer Science and Technology"
        +string name_bn "কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি"
    }

    class Subject {
        +UUID id
        +string code "e.g. 21011"
        +string name
        +string technology "MISMATCH: '85' vs 'কম্পিউটার...'"
        +int semester "1-8"
    }

    class Student {
        +UUID id
        +string roll_number
        +string technology "MISMATCH: 'অটোমোবাইল' vs '85'"
        +int semester
    }

    class TechnologyFeeStructure {
        +string technology_code "85"
        +numeric total_package
    }

    Technology .. Subject : Should reference code or FK
    Technology .. Student : Should reference code or FK
    Technology .. TechnologyFeeStructure : Keys on code
```

---

### Focus Area 5: Workflows (Attendance, Assessment Marks, Results, Fees)

#### 5.1 Attendance Workflow Flaws
- In [useAttendance.tsx#L55-L78](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useAttendance.tsx#L55-L78):
  ```ts
  await supabase.from('attendance').delete().eq('subject_id', ...).eq('date', ...);
  await supabase.from('attendance').insert(records);
  ```
  `saveAttendance` relies on a full delete-then-insert pattern.
- In [20260305043808 migration#L76-L77](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260305043808_b7e89d5d-9843-40d0-9f08-9bea8ad8b288.sql#L76-L77):
  ```sql
  CREATE POLICY "Teachers can manage attendance" ON public.attendance
  FOR INSERT WITH CHECK (has_role(auth.uid(), 'teacher'::app_role));
  ```
  The table ONLY has an `INSERT` policy. There is NO `DELETE` policy for `attendance`. Consequently, the delete statement fails or is silently ignored under RLS, and inserting duplicates causes duplicate key errors or ghost historical records.
  Furthermore, `has_role(..., 'admin')` is omitted from the policy, preventing administrators from taking or updating attendance.

#### 5.2 Assessment Marks Update Flaws
- In [useAssessmentMarks.tsx#L125-L129](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useAssessmentMarks.tsx#L125-L129):
  When marks already exist for a student and subject, it executes an `UPDATE` on `public.assessment_marks`.
- In [20260305043808 migration#L90-L91](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260305043808_b7e89d5d-9843-40d0-9f08-9bea8ad8b288.sql#L90-L91):
  `assessment_marks` ONLY has `FOR INSERT WITH CHECK (has_role(auth.uid(), 'teacher'::app_role))`! There is NO `FOR UPDATE` policy on `assessment_marks`! Any attempt by a teacher to update existing marks is rejected by Supabase RLS.

#### 5.3 Non-Standard Grading Scale
- In [ResultSheet.tsx#L54-L62](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ResultSheet.tsx#L54-L62):
  ```ts
  const getGrade = (percentage: number) => {
    if (percentage >= 80) return { grade: 'A+', gpa: 4.0 };
    if (percentage >= 70) return { grade: 'A', gpa: 3.5 };
    if (percentage >= 60) return { grade: 'A-', gpa: 3.25 };
    if (percentage >= 50) return { grade: 'B', gpa: 3.0 };
    if (percentage >= 40) return { grade: 'C', gpa: 2.0 };
    if (percentage >= 33) return { grade: 'D', gpa: 1.0 };
    return { grade: 'F', gpa: 0.0 };
  };
  ```
  This custom grading algorithm directly violates the official BTEB Diploma in Engineering grading formula:
  - BTEB Pass Mark is **40%**, not 33% (33% is secondary school SSC standard).
  - 75% to <80% is **A (3.75)**; 70% to <75% is **A- (3.50)**; 65% to <70% is **B+ (3.25)**; 60% to <65% is **B (3.00)**; 55% to <60% is **B- (2.75)**; 50% to <55% is **C+ (2.50)**; 45% to <50% is **C (2.25)**; 40% to <45% is **D (2.00)**.
- In [StudentDashboard.tsx#L79-L86](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentDashboard.tsx#L79-L86):
  A completely different formula `calculateGPA(percentage)` is used (`percentage >= 70 return 3.5; percentage >= 60 return 3.0`), leading to mismatched GPA calculations between the student portal and the result sheet.

#### 5.4 Two Conflicting Fee Management Systems
The codebase contains two unintegrated fee models:
1. **Model A (Scaffold):** [FeeManagement.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/FeeManagement.tsx) and [useFees.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useFees.tsx). Stores records in table `fees` (`fee_type`, `amount`, `deadline`).
2. **Model B (Enterprise BTEB Architecture):** [AccountsDashboard.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AccountsDashboard.tsx), [FeeStructureAdmin.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/FeeStructureAdmin.tsx), [CustomInvoices.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/CustomInvoices.tsx), and [useStudentDues.ts](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useStudentDues.tsx). Uses table `technology_fee_structure`, `fee_policy_config`, `late_fine_rules`, and SQL RPC functions `generate_admission_fees` and `generate_semester_fees`.
- `StudentDashboard.tsx#L37` queries Model A (`useStudentFees(studentId)`). However, fee payments entered through `AccountsDashboard` or `ReceivePaymentDialog` populate `payments` and update Model B. Thus, student accounts paid in the accounts department can still be marked as "Red Mark / Overdue" on the student dashboard!

```mermaid
flowchart LR
    subgraph ModelA ["Legacy Model A (/fee-management)"]
        FeesTable["public.fees"]
        FeeMgmt["FeeManagement.tsx"]
        StudentFeesA["public.student_fees (fee_id)"]
    end

    subgraph ModelB ["Modern BTEB Model B (/accounts)"]
        TechFee["public.technology_fee_structure"]
        Policy["public.fee_policy_config"]
        LateFine["public.late_fine_rules"]
        CustomInv["public.custom_invoices"]
        RPC["generate_admission_fees() & generate_semester_fees()"]
        StudentFeesB["public.student_fees (fee_category, semester_number)"]
        Payments["public.payments"]
    end

    FeeMgmt --> FeesTable --> StudentFeesA
    TechFee & Policy & LateFine --> RPC --> StudentFeesB
    CustomInv --> StudentFeesB
    StudentFeesB --> Payments

    StudentDashboard["StudentDashboard.tsx (useStudentFees)"] -.->|Queries Model A fee_id| StudentFeesA
```

---

### Focus Area 6: Hardcoded, Mock, Incorrect & Disconnected Data Inventory

1. **[TeacherDashboard.tsx#L31-L34](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherDashboard.tsx#L31-L34):**
   - Total Students hardcoded: `"32"`
   - Today's Attendance hardcoded: `"87%"`
   - Pending Marks hardcoded: `"5"`
   - Recent System Activity hardcoded array ([TeacherDashboard.tsx#L190-L195](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherDashboard.tsx#L190-L195))
2. **[receipt.ts#L36](file:///Users/tashin/Downloads/bteb-buddy-main/src/lib/pdf/receipt.ts#L36):**
   - Money Receipt header defaults to `'Dinajpur Polytechnic Institute'` instead of `'Daffodil Institute of Engineering & Technology'`.
3. **[send-welcome-email/index.ts#L51](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/functions/send-welcome-email/index.ts#L51):**
   - Skips emails ending with `"@student.dpi"` (residual DPI logic).
4. **[useSubjects.ts](file:///Users/tashin/Downloads/bteb-buddy-main/src/lib/subjects.ts):**
   - Contains a static array of 104 hardcoded subjects that is out of sync with the Supabase `public.subjects` table.
5. **[Index.tsx#L13-L32](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/Index.tsx#L13-L32):**
   - Dashboard stats query `supabase.from('teachers').select('id', { count: 'exact' })` and `students`. Since anon access to `teachers` and `students` is blocked by RLS policies checking `has_role`, counts resolve to null / 0 for unauthenticated visitors.

---

### Focus Area 7: Broken Navigation, Inconsistent Layouts & UI Components

1. **404 Dead Link in Sidebar Footer:**
   - [Sidebar.tsx#L178](file:///Users/tashin/Downloads/bteb-buddy-main/src/components/Sidebar.tsx#L178): `onClick={() => navigate('/settings')}` routes to `/settings`.
   - In [App.tsx#L48-L82](file:///Users/tashin/Downloads/bteb-buddy-main/src/App.tsx#L48-L82), no `/settings` route exists. Users clicking Settings are immediately dropped onto the `NotFound` (404) page.
2. **Duplicate Profile & Settings Routes:**
   - Route `/profile` exists ([Profile.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/Profile.tsx)), and route `/notification-settings` exists ([NotificationSettings.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/NotificationSettings.tsx)).
3. **Broken Responsive Sidebar Width:**
   - [TeacherDashboard.tsx#L56](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherDashboard.tsx#L56) has hardcoded `ml-[260px]`. When the sidebar is collapsed to 70px (`collapsed ? "w-[70px]" : "w-[260px]"`), the page content does not expand to fill the available space, leaving a 190px dead void.
4. **Unlocalized Residual Bengali Text:**
   - While the primary dashboards have been updated to English, nested components in [StudentDashboard.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentDashboard.tsx), [AdminPanel.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AdminPanel.tsx), [RoutineManagement.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/RoutineManagement.tsx), and dialogs retain Bengali strings (e.g., `অ্যাক্সেস নিষিদ্ধ`, `হোম পেজে ফিরে যান`, `রোল:`, `রেজি:`).

---

### Focus Area 8: Database Schema, RLS Policies & Backend Integrity

1. **`get_my_teacher_id()` Function Permission Denied:**
   - In migration [20260501094537#L50](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260501094537_a6dbbb10-e05a-4d88-9c94-9e9649dd6881.sql#L50): `REVOKE EXECUTE ON FUNCTION public.get_my_teacher_id() FROM PUBLIC, anon`.
   - Multiple RLS policies on `students`, `attendance`, and `teachers` invoke `get_my_teacher_id()`. When executed by unauthenticated users or before token initialization, PostgreSQL rejects the query with:
     ```
     {"code":"42501","details":null,"hint":null,"message":"permission denied for function get_my_teacher_id"}
     ```
2. **Missing `WITH CHECK` and `UPDATE` Policies on Core Tables:**
   - `attendance`: No `DELETE` policy ([20260305043808 migration](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260305043808_b7e89d5d-9843-40d0-9f08-9bea8ad8b288.sql#L73-L81)).
   - `assessment_marks`: No `UPDATE` policy ([20260305043808 migration](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260305043808_b7e89d5d-9843-40d0-9f08-9bea8ad8b288.sql#L87-L95)).
   - `teachers`: Column-level revoke on `nid_number, emergency_contact, blood_group` prevents standard `select('*')` queries from succeeding in [useTeachers.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useTeachers.tsx).
3. **Database Performance Indexing Gaps:**
   - `attendance` table has no composite index on `(subject_id, date)`.
   - `assessment_marks` table has no index on `(student_id, semester)`.
   - `student_fees` queries by `student_id` in [useStudentDues.ts](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useStudentDues.tsx) lack composite indexes on `(student_id, status)`.

---

## 4. Issue Classification: Verified Bugs vs. Potential Issues

### 4.1 Verified Bugs (Concrete Defects in Current Code)

| Bug ID | Severity | File & Line Reference | Description | Real Impact |
| :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | **Critical** | [App.tsx:49-81](file:///Users/tashin/Downloads/bteb-buddy-main/src/App.tsx#L49-L81) | No route protection guards on any portal route. | Any authenticated student can access `/admin`, `/accounts`, `/fee-management`, `/financial-reports`. |
| **BUG-02** | **Critical** | [20260305043808 migration:90](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260305043808_b7e89d5d-9843-40d0-9f08-9bea8ad8b288.sql#L90) | Missing `FOR UPDATE` RLS policy on `public.assessment_marks`. | Teachers cannot edit existing marks in [useAssessmentMarks.tsx#L125](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useAssessmentMarks.tsx#L125). |
| **BUG-03** | **Critical** | [20260305043808 migration:76](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260305043808_b7e89d5d-9843-40d0-9f08-9bea8ad8b288.sql#L76) | Missing `FOR DELETE` RLS policy on `public.attendance`. | Attendance overwrite workflow in [useAttendance.tsx#L60](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useAttendance.tsx#L60) is blocked by RLS. |
| **BUG-04** | **High** | [ResultSheet.tsx:64-120](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ResultSheet.tsx#L64-L120) | Data leak: Student sees entire institute mark tabulation. | Breaches student privacy; students can inspect grades/GPA of all other students. |
| **BUG-05** | **High** | [20260118031052 migration:174](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260118031052_0159a079-6b41-4532-a788-72a13080a6a8.sql#L174) vs [20260118095408 migration:10](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260118095408_ab098e76-bda1-42dd-8ebd-a6ba367e6137.sql#L10) | Technology column contains `'85'` for some subjects and Bangla text for others. | Querying subjects by technology code returns 0 subjects for CST. |
| **BUG-06** | **High** | [DashboardLayout.tsx:38](file:///Users/tashin/Downloads/bteb-buddy-main/src/components/DashboardLayout.tsx#L38) | Reads `userRole` from `profile?.role` (`'teacher' \| 'student'`). | Admins and Accountants using `DashboardLayout` are misidentified as students or teachers. |
| **BUG-07** | **Medium** | [Sidebar.tsx:178](file:///Users/tashin/Downloads/bteb-buddy-main/src/components/Sidebar.tsx#L178) | Sidebar footer navigates to non-existent `/settings`. | Users click Settings and land on 404 page. |
| **BUG-08** | **Medium** | [ResultSheet.tsx:54-62](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ResultSheet.tsx#L54-L62) | Non-BTEB grading scale (33% pass mark, incorrect grade cutoffs). | Incorrect letter grades and GPA calculations for students. |
| **BUG-09** | **Medium** | [StudentDashboard.tsx:37](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentDashboard.tsx#L37) vs [AccountsDashboard.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AccountsDashboard.tsx) | Student Dashboard reads legacy `fees` (Model A) instead of BTEB accounts fees (Model B). | Paid students continue to see "Red Mark / Overdue Fee" warnings. |
| **BUG-10** | **Medium** | [receipt.ts:36](file:///Users/tashin/Downloads/bteb-buddy-main/src/lib/pdf/receipt.ts#L36) | Hardcoded `'Dinajpur Polytechnic Institute'` institute header. | Generated PDF money receipts have the wrong institution branding. |
| **BUG-11** | **Medium** | [TeacherDashboard.tsx:56](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherDashboard.tsx#L56) | Hardcoded `ml-[260px]` does not react to sidebar toggle. | Collapsing the sidebar leaves an empty 190px gap on the left side of the screen. |
| **BUG-12** | **Low** | [FeeManagement.tsx:145](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/FeeManagement.tsx#L145) & [PaymentEntry.tsx:235](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/PaymentEntry.tsx#L235) | Hardcoded `userRole="teacher"` on header. | Shows incorrect role badge in header for accountant and admin accounts. |

---

### 4.2 Potential Issues & Technical Debt

| Issue ID | Risk Level | File & Line Reference | Description | Architectural Risk |
| :--- | :--- | :--- | :--- | :--- |
| **POT-01** | **High** | [20260501094537 migration:50](file:///Users/tashin/Downloads/bteb-buddy-main/supabase/migrations/20260501094537_a6dbbb10-e05a-4d88-9c94-9e9649dd6881.sql#L50) | `get_my_teacher_id()` execution revoked from `anon`. | Any policy evaluation on public views throws 42501 error before auth token hydration. |
| **POT-02** | **High** | [TeacherRegistration.tsx:117](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherRegistration.tsx#L117) | Tight coupling to `invite-user` Edge Function. | In local or sandbox environments with missing Resend API keys, onboarding is blocked. |
| **POT-03** | **Medium** | [AdminPanel.tsx:1-2427](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/AdminPanel.tsx#L1-L2427) | Monolithic 2,400+ line component. | High cognitive complexity, duplicate form code, extreme risk of state regressions. |
| **POT-04** | **Medium** | [SubjectManagement.tsx:1-155](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/SubjectManagement.tsx#L1-L155) | Unrestricted subject mutation permissions. | Teachers can alter curricula, subject codes, and credit hours institute-wide. |
| **POT-05** | **Medium** | [TeacherAssignment.tsx:29-59](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherAssignment.tsx#L29-L59) | Unrestricted teacher-to-subject assignment permissions. | Non-admins can assign or unassign faculty from courses. |
| **POT-06** | **Low** | [src/lib/subjects.ts](file:///Users/tashin/Downloads/bteb-buddy-main/src/lib/subjects.ts) | 104 static hardcoded subjects in client bundle. | Memory waste and potential drift from database course catalog. |
| **POT-07** | **Low** | [RoutineManagement.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/RoutineManagement.tsx) | Partial unlocalized Bengali strings in dialogs and selectors. | Inconsistent bilingual user experience. |

---

## 5. Target Architecture & Remediation Workflow

```mermaid
flowchart TD
    subgraph RouterWithGuards ["Target Route Architecture (App.tsx)"]
        PublicRoutes["Public: / (Index), /auth (Auth)"]
        
        subgraph ProtectedGroup ["ProtectedPortal (Unified Layout + Auth Guard)"]
            AdminGuarded["AdminGuard (/admin, /activity-logs, /teacher-registration)"]
            TeacherGuarded["TeacherGuard (/teacher, /attendance, /assessment-marks, /routine)"]
            StudentGuarded["StudentGuard (/student, /student/result)"]
            AccountsGuarded["AccountsGuard (/accounts, /accounts/fee-structure, /ledger, /financial-reports)"]
        end
    end

    PublicRoutes -->|Login| AuthSuccess["useAuth + useUserRole"]
    AuthSuccess --> ProtectedGroup
    
    subgraph SchemaReconciliation ["Database Reconciliation"]
        FixRLS["Fix RLS: Grant UPDATE on assessment_marks, DELETE on attendance"]
        UnifyTech["Standardize Technology: technology_code ('85','64',...) across all tables"]
        UnifyFees["Migrate StudentFees to Model B: fee_category & student_dues"]
    end
```

---

## 6. Prioritized Remediation Plan

### Phase 1: Security & Route Protection (Immediate Priority)
- **Goal:** Eliminate unauthorized access and data leaks.
- **Actions:**
  1. Create a reusable `<ProtectedRoute allowedRoles={['admin', ...]} />` component in `src/components/ProtectedRoute.tsx`.
  2. Wrap all portal routes in [App.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/App.tsx) with `<ProtectedRoute>`.
  3. Restrict `/admin`, `/teacher-registration`, `/activity-logs` to `admin`.
  4. Restrict `/accounts`, `/accounts/*`, `/ledger`, `/financial-reports`, `/payment-entry` to `accountant` and `admin`.
  5. Restrict `/teacher`, `/attendance`, `/assessment-marks`, `/teacher-assignment` to `teacher` and `admin`.
  6. Refactor [ResultSheet.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ResultSheet.tsx) so students only see their own individual result sheet, while teachers/admins retain the batch tabulation view.

### Phase 2: Supabase RLS & Schema Rectification
- **Goal:** Unblock database writes and eliminate SQL permission errors.
- **Actions:**
  1. Add missing RLS policies:
     - `public.attendance`: Add `FOR DELETE` and `FOR UPDATE` for `teacher` and `admin`.
     - `public.assessment_marks`: Add `FOR UPDATE` for `teacher` and `admin`.
  2. Grant execute permission safely on helper functions (`get_my_teacher_id`) or make them robust to unauthenticated callers (return `NULL` instead of throwing).
  3. Normalize technology identifiers: update `subjects` and `students` to consistently reference `technology_code` (`'85'`, `'64'`, etc.) rather than free-form Bengali text.

### Phase 3: Portal Layout & Navigation Unification
- **Goal:** Provide a seamless, responsive layout across all pages.
- **Actions:**
  1. Unify layout into a single responsive `<PortalLayout portalType="teacher|student|admin|accounts" />` combining the collapsible `Sidebar` and `Header`.
  2. Fix the responsive margin: tie content margin directly to `sidebarCollapsed` state (`ml-[70px]` vs `ml-[260px]`).
  3. Wire the `/settings` sidebar link to `/profile` or `/notification-settings` to remove the 404 dead link.
  4. Fix header props so user roles dynamically reflect the authenticated role instead of hardcoding `userRole="teacher"`.

### Phase 4: Academic & Financial Workflow Realignment
- **Goal:** Accurate BTEB compliance and unified accounting.
- **Actions:**
  1. Standardize BTEB grading logic: implement the official 8-tier BTEB scale (80%+ A+, 75%+ A, 70%+ A-, 65%+ B+, 60%+ B, 55%+ B-, 50%+ C+, 45%+ C, 40%+ D, <40% F). Share this single function across [ResultSheet.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/ResultSheet.tsx) and [StudentDashboard.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentDashboard.tsx).
  2. Deprecate legacy Model A `fees` in favor of Model B BTEB accounting (`technology_fee_structure` and `student_fees` categories).
  3. Connect [StudentDashboard.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/StudentDashboard.tsx) to [useStudentDues.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/hooks/useStudentDues.tsx) so red mark / overdue calculations reflect real accounting payments.
  4. Update [receipt.ts](file:///Users/tashin/Downloads/bteb-buddy-main/src/lib/pdf/receipt.ts) default institute title to "Daffodil Institute of Engineering & Technology".

### Phase 5: Language & UI Component Polish
- **Goal:** Clean English typography and connected dashboard metrics.
- **Actions:**
  1. Replace hardcoded mock stats in [TeacherDashboard.tsx](file:///Users/tashin/Downloads/bteb-buddy-main/src/pages/TeacherDashboard.tsx) with dynamic queries against real student counts and today's attendance.
  2. Translate remaining residual Bengali strings across student dashboard, admin dialogs, and routine management.
  3. Add composite database indexes on high-frequency tables (`attendance`, `assessment_marks`, `student_fees`).

---
*End of AUDIT.md. No application files have been modified.*

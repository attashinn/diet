# Teacher evaluation sheet exports

Extend the existing teacher assessment page so teachers can export a subject- and section/batch-specific evaluation sheet containing attendance and TC/PC marks.

## What will change
- Add a section/batch selector using the existing `students.batch` values, with an all-sections option.
- Show and save marks for the selected section only.
- Load attendance records for the selected subject and students; include held, present, absent, late, leave, and attendance percentage in the sheet.
- Add a formatted Excel workbook and a matching PDF export, keeping the existing teacher workflow and Bengali interface.

## Technical details
- Reuse the existing `AssessmentMarks` page, Supabase queries, `ExcelJS`, `jsPDF`, and `jspdf-autotable`; no schema change is needed.
- Keep attendance calculations and section filtering testable, then verify exports and the teacher page in the preview.
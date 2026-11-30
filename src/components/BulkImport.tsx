import { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { toast } from 'sonner';
import { Download, Upload, FileSpreadsheet, Loader2, CheckCircle, XCircle, AlertTriangle, SkipForward } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';

interface BulkImportProps {
  type: 'teacher' | 'student';
}

interface ImportResult {
  row: number;
  name: string;
  email: string;
  status: 'success' | 'error' | 'skipped';
  message: string;
  tempPassword?: string;
}

type DuplicateAction = 'skip' | 'update';

const TEACHER_COLUMNS = [
  'Employee ID*', 'Full Name*', 'Email*', 'Phone*', 'Designation*', 'Department*',
  'Role*', 'Joining Date*', 'LinkedIn ID', 'Google Sites', 'Emergency Contact',
  'NID Number', 'Blood Group'
];

const STUDENT_COLUMNS = [
  'Student ID (Diploma)*', 'Full Name*', 'Email*', 'Gender*', 'SSC Roll*', 'SSC Registration*',
  'SSC Passing Year*', 'SSC Board*', 'Date of Birth*', 'Technology*', 'Semester*',
  'Batch', 'Father Name', 'Mother Name', 'Guardian Phone', 'SSC Group',
  'Address', 'Permanent Address', 'Admission GPA'
];

const TEACHER_SAMPLE = [
  ['T001', 'Abdul Karim', 'karim@example.com', '01700000001', 'Lecturer', 'Computer Science & Technology',
   'teacher', '2024-01-15', '', '', '', '', 'A+']
];

const STUDENT_SAMPLE = [
  ['S001', 'Rahim Uddin', 'rahim@example.com', 'Male', '123456', '9876543210',
   '2023', 'Dhaka', '2006-05-15', 'Computer', '1', '2024', 'Abdul Rahman', 'Fatema Begum',
   '01800000001', 'Science', 'Dhaka', 'Dhaka', '4.50']
];

export default function BulkImport({ type }: BulkImportProps) {
  const [importing, setImporting] = useState(false);
  const [results, setResults] = useState<ImportResult[]>([]);
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(0);
  const [duplicateAction, setDuplicateAction] = useState<DuplicateAction>('skip');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const columns = type === 'teacher' ? TEACHER_COLUMNS : STUDENT_COLUMNS;
  const sampleData = type === 'teacher' ? TEACHER_SAMPLE : STUDENT_SAMPLE;

  const downloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    const cleanCols = columns.map(c => c.replace('*', '').trim());
    const ws = XLSX.utils.aoa_to_sheet([cleanCols, ...sampleData]);

    // Set column widths
    ws['!cols'] = cleanCols.map(() => ({ wch: 20 }));

    XLSX.utils.book_append_sheet(wb, ws, type === 'teacher' ? 'Teachers' : 'Students');
    XLSX.writeFile(wb, `${type}_template.xlsx`);
    toast.success('Template downloaded successfully');
  };

  const parseTeacherRow = (row: any, cols: string[]) => {
    const get = (i: number) => String(row[cols[i]] || '').trim();
    return {
      email: get(2),
      full_name: get(1),
      phone: get(3),
      role: 'teacher' as const,
      employee_id: get(0),
      designation: get(4),
      department: get(5),
      user_system_role: get(6) || 'teacher',
      joining_date: get(7),
      linkedin_id: get(8),
      google_sites: get(9),
      emergency_contact: get(10),
      nid_number: get(11),
      blood_group: get(12),
    };
  };

  const parseStudentRow = (row: any, cols: string[]) => {
    const get = (i: number) => String(row[cols[i]] || '').trim();
    return {
      email: get(2),
      full_name: get(1),
      role: 'student' as const,
      student_id_diploma: get(0),
      gender: get(3),
      ssc_roll: get(4),
      ssc_registration: get(5),
      ssc_passing_year: get(6),
      ssc_board: get(7),
      date_of_birth: get(8),
      technology: get(9),
      semester: parseInt(get(10)) || 1,
      batch: get(11),
      father_name: get(12),
      mother_name: get(13),
      guardian_phone: get(14),
      ssc_group: get(15),
      address: get(16),
      permanent_address: get(17),
      admission_gpa: parseFloat(get(18)) || undefined,
      personal_email: get(2),
      roll_number: get(4), // SSC Roll as roll_number
    };
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['xlsx', 'xls', 'csv'].includes(ext || '')) {
      toast.error('Only Excel (.xlsx, .xls) or CSV files are supported');
      return;
    }

    setImporting(true);
    setResults([]);
    setProgress(0);

    try {
      const data = await file.arrayBuffer();
      const wb = XLSX.read(data);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(ws) as Record<string, any>[];

      if (jsonData.length === 0) {
        toast.error('File contains no data');
        setImporting(false);
        return;
      }

      if (jsonData.length > 200) {
        toast.error('Maximum 200 rows can be uploaded at a time');
        setImporting(false);
        return;
      }

      const cols = Object.keys(jsonData[0]);
      setTotal(jsonData.length);
      const importResults: ImportResult[] = [];

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Active session not found. Please sign in again.');
        setImporting(false);
        return;
      }

      for (let i = 0; i < jsonData.length; i++) {
        const row = jsonData[i];
        let payload: any;

        try {
          payload = type === 'teacher' ? parseTeacherRow(row, cols) : parseStudentRow(row, cols);
          payload.duplicate_action = duplicateAction;

          if (!payload.email || !payload.full_name) {
            importResults.push({
              row: i + 2, name: payload.full_name || 'N/A', email: payload.email || 'N/A',
              status: 'error', message: 'Missing Name or Email'
            });
            setProgress(((i + 1) / jsonData.length) * 100);
            setResults([...importResults]);
            continue;
          }

          const { data: result, error } = await supabase.functions.invoke('invite-user', {
            body: payload,
            headers: { Authorization: `Bearer ${session.access_token}` }
          });

          if (error || result?.error) {
            importResults.push({
              row: i + 2, name: payload.full_name, email: payload.email,
              status: 'error', message: result?.error || error?.message || 'Unknown error'
            });
          } else if (result?.skipped) {
            importResults.push({
              row: i + 2, name: payload.full_name, email: payload.email,
              status: 'skipped', message: result?.message || 'Duplicate skipped'
            });
          } else {
            importResults.push({
              row: i + 2, name: payload.full_name, email: payload.email,
              status: 'success',
              message: result?.message?.includes('পুনরায়') || result?.message?.includes('updated') ? 'Updated successfully' : 'Successfully enrolled',
              tempPassword: result?.temp_password
            });
          }
        } catch (err: any) {
          importResults.push({
            row: i + 2, name: payload?.full_name || 'N/A', email: payload?.email || 'N/A',
            status: 'error', message: err.message || 'Unknown error'
          });
        }

        setProgress(((i + 1) / jsonData.length) * 100);
        setResults([...importResults]);

        // Small delay to avoid rate limiting
        if (i < jsonData.length - 1) await new Promise(r => setTimeout(r, 300));
      }

      const successCount = importResults.filter(r => r.status === 'success').length;
      const skippedCount = importResults.filter(r => r.status === 'skipped').length;
      const errorCount = importResults.filter(r => r.status === 'error').length;

      if (successCount > 0) toast.success(`${successCount} ${type === 'teacher' ? 'teachers' : 'students'} successfully ${duplicateAction === 'update' ? 'enrolled/updated' : 'enrolled'}`);
      if (skippedCount > 0) toast.info(`${skippedCount} duplicate entries skipped`);
      if (errorCount > 0) toast.error(`${errorCount} entries encountered errors`);

    } catch (err: any) {
      toast.error('Failed to parse file: ' + err.message);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const exportResults = () => {
    if (results.length === 0) return;
    const wb = XLSX.utils.book_new();
    const wsData = [
      ['Row', 'Name', 'Email', 'Status', 'Message', 'Temp Password'],
      ...results.map(r => [r.row, r.name, r.email,
        r.status === 'success' ? 'Success' : r.status === 'skipped' ? 'Skipped' : 'Failed',
        r.message, r.tempPassword || ''])
    ];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws['!cols'] = [{ wch: 6 }, { wch: 25 }, { wch: 30 }, { wch: 10 }, { wch: 35 }, { wch: 25 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Results');
    XLSX.writeFile(wb, `bulk_import_results_${type}.xlsx`);
  };

  const successCount = results.filter(r => r.status === 'success').length;
  const skippedCount = results.filter(r => r.status === 'skipped').length;
  const errorCount = results.filter(r => r.status === 'error').length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5" />
          Bulk {type === 'teacher' ? 'Teacher' : 'Student'} Import
        </CardTitle>
        <CardDescription>
          Enroll multiple {type === 'teacher' ? 'teachers' : 'students'} at once using an Excel or CSV spreadsheet.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Duplicate strategy selector */}
        <div className="rounded-md border p-3 bg-muted/30 space-y-2">
          <Label className="text-sm font-medium">Duplicate Resolution Strategy</Label>
          <p className="text-xs text-muted-foreground">
            {type === 'teacher'
              ? 'Matches checked against: Email & Employee ID'
              : 'Matches checked against: Email, Roll Number & Registration Number'}
          </p>
          <RadioGroup
            value={duplicateAction}
            onValueChange={(v) => setDuplicateAction(v as DuplicateAction)}
            className="flex flex-col sm:flex-row gap-3"
            disabled={importing}
          >
            <div className="flex items-start gap-2">
              <RadioGroupItem value="skip" id="dup-skip" className="mt-0.5" />
              <Label htmlFor="dup-skip" className="font-normal cursor-pointer">
                <span className="block font-medium">Skip Existing</span>
                <span className="text-xs text-muted-foreground">Ignore duplicate entries without altering data</span>
              </Label>
            </div>
            <div className="flex items-start gap-2">
              <RadioGroupItem value="update" id="dup-update" className="mt-0.5" />
              <Label htmlFor="dup-update" className="font-normal cursor-pointer">
                <span className="block font-medium">Update Existing</span>
                <span className="text-xs text-muted-foreground">Overwrite profile with new information from file</span>
              </Label>
            </div>
          </RadioGroup>
        </div>

        {/* Step 1: Download Template */}
        <div className="flex flex-col sm:flex-row gap-3">
          <Button variant="outline" onClick={downloadTemplate} className="gap-2">
            <Download className="h-4 w-4" />
            Download Excel Template
          </Button>

          <div className="relative">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              disabled={importing}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
            />
            <Button variant="default" disabled={importing} className="gap-2 w-full sm:w-auto pointer-events-none">
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {importing ? 'Importing Data...' : 'Upload & Process File'}
            </Button>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          * Marked columns are mandatory. Maximum 200 records per upload batch. Supported formats: .xlsx, .xls, .csv
        </p>

        {/* Progress */}
        {importing && (
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Processing rows...</span>
              <span>{results.length}/{total}</span>
            </div>
            <Progress value={progress} />
          </div>
        )}

        {/* Results Summary */}
        {results.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              <Badge variant="default" className="gap-1">
                <CheckCircle className="h-3 w-3" /> Success: {successCount}
              </Badge>
              <Badge variant="secondary" className="gap-1">
                <SkipForward className="h-3 w-3" /> Skipped: {skippedCount}
              </Badge>
              <Badge variant="destructive" className="gap-1">
                <XCircle className="h-3 w-3" /> Failed: {errorCount}
              </Badge>
              {!importing && (
                <Button variant="outline" size="sm" onClick={exportResults} className="gap-1 ml-auto">
                  <Download className="h-3 w-3" /> Export Report
                </Button>
              )}
            </div>

            <ScrollArea className="h-[250px] rounded-md border">
              <div className="p-3 space-y-2">
                {results.map((r, i) => (
                  <div key={i} className={`flex items-start gap-2 p-2 rounded text-sm ${
                    r.status === 'success' ? 'bg-green-50 dark:bg-green-950/20'
                    : r.status === 'skipped' ? 'bg-yellow-50 dark:bg-yellow-950/20'
                    : 'bg-red-50 dark:bg-red-950/20'
                  }`}>
                    {r.status === 'success' ?
                      <CheckCircle className="h-4 w-4 text-green-600 mt-0.5 shrink-0" /> :
                      r.status === 'skipped' ?
                      <SkipForward className="h-4 w-4 text-yellow-600 mt-0.5 shrink-0" /> :
                      <AlertTriangle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
                    }
                    <div className="min-w-0">
                      <span className="font-medium">{r.name}</span>
                      <span className="text-muted-foreground ml-2">({r.email})</span>
                      <p className="text-xs text-muted-foreground">{r.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

import { useState, useEffect } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2, Search, RefreshCw, Filter, Clock, User, Activity, Download, FileSpreadsheet, Calendar, Hash, GraduationCap, ChevronLeft, ChevronRight, Copy, AlertTriangle, FileJson, CheckCircle2, XCircle, Zap, Bug, Info, ShieldAlert } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from '@/hooks/use-toast';
import * as XLSX from 'xlsx';

interface ActivityLog {
  id: string;
  action: string;
  user_id: string | null;
  user_name: string | null;
  user_role: string | null;
  target_type: string | null;
  target_id: string | null;
  details: any;
  ip_address: string | null;
  created_at: string;
}

const eventNameLabels: Record<string, string> = {
  auto_generate_admission_fees: 'Generate Admission Fees',
  auto_generate_admission_fees_failed: 'Generate Admission Fees (Failed)',
  auto_generate_semester_fees: 'Generate Semester Fees',
  auto_generate_semester_fees_failed: 'Generate Semester Fees (Failed)',
  auto_generate_fees_exception: 'Fee Generation Exception',
  create: 'Create',
  update: 'Update',
  delete: 'Delete',
  'soft-delete': 'Soft Delete',
  restore: 'Restore',
  'permanent-delete': 'Permanent Delete',
  're-enroll': 'Re-enroll',
  login: 'Sign In',
  logout: 'Sign Out',
  'role-change': 'Role Modified',
  'resolve-role-conflict': 'Role Conflict Resolved',
  'account-suspend': 'Account Suspended',
  'permissions-revoke': 'Permissions Revoked',
  'account-reactivate': 'Account Reactivated',
  'legacy-mapping-review': 'Legacy Mapping Reviewed',
  'settings-update': 'Settings Updated',
};

const actionColors: Record<string, string> = {
  create: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
  update: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  delete: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  'soft-delete': 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
  restore: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
  'permanent-delete': 'bg-red-200 text-red-900 dark:bg-red-950 dark:text-red-200',
  're-enroll': 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
  login: 'bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200',
  logout: 'bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-200',
  'role-change': 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
  auto_generate_admission_fees: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200 border-emerald-300',
  auto_generate_semester_fees: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200 border-emerald-300',
  auto_generate_admission_fees_failed: 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200 border-rose-300',
  auto_generate_semester_fees_failed: 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200 border-rose-300',
  auto_generate_fees_exception: 'bg-red-200 text-red-900 dark:bg-red-950 dark:text-red-200 border-red-400',
};

const eventIconConfig: Record<string, { icon: React.ElementType; color: string }> = {
  auto_generate_admission_fees: { icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-400' },
  auto_generate_semester_fees: { icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-400' },
  auto_generate_admission_fees_failed: { icon: XCircle, color: 'text-rose-600 dark:text-rose-400' },
  auto_generate_semester_fees_failed: { icon: XCircle, color: 'text-rose-600 dark:text-rose-400' },
  auto_generate_fees_exception: { icon: Bug, color: 'text-red-600 dark:text-red-400' },
  create: { icon: CheckCircle2, color: 'text-green-600 dark:text-green-400' },
  update: { icon: Zap, color: 'text-blue-600 dark:text-blue-400' },
  delete: { icon: XCircle, color: 'text-red-600 dark:text-red-400' },
  'soft-delete': { icon: AlertTriangle, color: 'text-orange-600 dark:text-orange-400' },
  restore: { icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-400' },
  'permanent-delete': { icon: ShieldAlert, color: 'text-red-700 dark:text-red-300' },
  're-enroll': { icon: Zap, color: 'text-purple-600 dark:text-purple-400' },
  login: { icon: CheckCircle2, color: 'text-sky-600 dark:text-sky-400' },
  logout: { icon: Info, color: 'text-slate-600 dark:text-slate-400' },
  'role-change': { icon: Zap, color: 'text-amber-600 dark:text-amber-400' },
};

const eventNameOptions = [
  { value: 'all', label: 'All Events' },
  { value: 'auto_generate_admission_fees', label: 'Admission Fee Generation (Success)' },
  { value: 'auto_generate_admission_fees_failed', label: 'Admission Fee Generation (Failed)' },
  { value: 'auto_generate_semester_fees', label: 'Semester Fee Generation (Success)' },
  { value: 'auto_generate_semester_fees_failed', label: 'Semester Fee Generation (Failed)' },
  { value: 'auto_generate_fees_exception', label: 'Fee Generation Exception' },
  { value: 'create', label: 'Create' },
  { value: 'update', label: 'Update' },
  { value: 'delete', label: 'Delete' },
  { value: 'soft-delete', label: 'Soft Delete' },
  { value: 'restore', label: 'Restore' },
  { value: 'login', label: 'Sign In' },
  { value: 'logout', label: 'Sign Out' },
];

export default function ActivityLogs() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 50;

  // Filters
  const [studentId, setStudentId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [eventName, setEventName] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [targetType, setTargetType] = useState('all');

  // Detail panel
  const [selectedLog, setSelectedLog] = useState<ActivityLog | null>(null);

  const copyJson = (value: any, label: string) => {
    try {
      const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
      navigator.clipboard.writeText(text);
      toast({ title: 'Copied', description: `${label} copied to clipboard` });
    } catch {
      toast({ title: 'Copy failed', variant: 'destructive' });
    }
  };

  const fetchLogs = async () => {
    setLoading(true);
    try {
      let countQuery = supabase
        .from('activity_logs')
        .select('*', { count: 'exact', head: true });

      let query = supabase
        .from('activity_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize - 1);

      if (eventName !== 'all') {
        if (eventName.startsWith('auto_generate')) {
          query = query.eq('details->>event_name', eventName);
          countQuery = countQuery.eq('details->>event_name', eventName);
        } else {
          query = query.eq('action', eventName);
          countQuery = countQuery.eq('action', eventName);
        }
      }

      if (targetType !== 'all') {
        query = query.eq('target_type', targetType);
        countQuery = countQuery.eq('target_type', targetType);
      }

      if (studentId.trim()) {
        query = query.or(`target_id.eq.${studentId.trim()},details->>student_id.eq.${studentId.trim()}`);
        countQuery = countQuery.or(`target_id.eq.${studentId.trim()},details->>student_id.eq.${studentId.trim()}`);
      }

      if (semesterId.trim()) {
        query = query.eq('details->>semester_id', semesterId.trim());
        countQuery = countQuery.eq('details->>semester_id', semesterId.trim());
      }

      if (dateFrom) {
        const fromDate = new Date(dateFrom);
        fromDate.setHours(0, 0, 0, 0);
        query = query.gte('created_at', fromDate.toISOString());
        countQuery = countQuery.gte('created_at', fromDate.toISOString());
      }

      if (dateTo) {
        const toDate = new Date(dateTo);
        toDate.setHours(23, 59, 59, 999);
        query = query.lte('created_at', toDate.toISOString());
        countQuery = countQuery.lte('created_at', toDate.toISOString());
      }

      const [{ data, error }, countRes] = await Promise.all([query, countQuery]);
      if (error) throw error;
      setLogs(data || []);
      setCount(countRes.count || 0);
    } catch (err: any) {
      console.error('Error fetching logs:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [page]);

  const handleSearch = () => {
    setPage(0);
    fetchLogs();
  };

  const handleReset = () => {
    setStudentId('');
    setSemesterId('');
    setEventName('all');
    setDateFrom('');
    setDateTo('');
    setTargetType('all');
    setPage(0);
    setTimeout(fetchLogs, 0);
  };

  const exportData = (format: 'csv' | 'excel') => {
    if (logs.length === 0) return;
    const rows = logs.map(log => ({
      Timestamp: new Date(log.created_at).toLocaleString(),
      User: log.user_name || 'System',
      Role: log.user_role || '-',
      Action: log.action,
      TargetType: log.target_type || '-',
      TargetId: log.target_id || '-',
      Details: getDetailsText(log.details),
      IP: log.ip_address || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Activity Logs');
    if (format === 'csv') {
      XLSX.writeFile(wb, 'activity_logs.csv', { bookType: 'csv' });
    } else {
      XLSX.writeFile(wb, 'activity_logs.xlsx');
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getDetailsText = (details: any): string => {
    if (!details) return '-';
    if (typeof details === 'string') return details;
    const parts: string[] = [];
    if (details.event_name) parts.push(`Event: ${details.event_name}`);
    if (details.student_id) parts.push(`Student: ${details.student_id}`);
    if (details.semester_id) parts.push(`Semester: ${details.semester_id}`);
    if (details.name) parts.push(`Name: ${details.name}`);
    if (details.email) parts.push(`Email: ${details.email}`);
    if (details.role) parts.push(`Role: ${details.role}`);
    if (details.reason) parts.push(`Reason: ${details.reason}`);
    if (details.payload_summary) parts.push(`Payload: ${JSON.stringify(details.payload_summary)}`);
    if (details.admission_fee_batch_ids) parts.push(`Admission Batches: ${details.admission_fee_batch_ids.join(', ')}`);
    if (details.semester_fee_batch_ids) parts.push(`Semester Batches: ${details.semester_fee_batch_ids.join(', ')}`);
    return parts.length > 0 ? parts.join(' | ') : JSON.stringify(details).slice(0, 200);
  };

  const totalPages = Math.ceil(count / pageSize);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Activity className="w-6 h-6 text-primary" />
              Activity Log & Audit Trail
            </h1>
            <p className="text-muted-foreground mt-1">
              Inspect administrative activity, batch jobs, role changes, and security events
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => exportData('csv')} disabled={logs.length === 0}>
              <Download className="w-4 h-4 mr-1" /> CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportData('excel')} disabled={logs.length === 0}>
              <FileSpreadsheet className="w-4 h-4 mr-1" /> Excel
            </Button>
          </div>
        </div>

        {/* Filters Card */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Filter className="w-4 h-4" />
              Filter Logs
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {/* Event Name */}
              <div className="space-y-1.5">
                <Label className="text-xs flex items-center gap-1">
                  <Activity className="w-3 h-3" /> Event Name
                </Label>
                <Select value={eventName} onValueChange={setEventName}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select Event" />
                  </SelectTrigger>
                  <SelectContent>
                    {eventNameOptions.map(opt => (
                      <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Student ID */}
              <div className="space-y-1.5">
                <Label className="text-xs flex items-center gap-1">
                  <Hash className="w-3 h-3" /> Student ID / Target ID
                </Label>
                <Input
                  placeholder="e.g. STU-2024-001..."
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                />
              </div>

              {/* Semester ID */}
              <div className="space-y-1.5">
                <Label className="text-xs flex items-center gap-1">
                  <GraduationCap className="w-3 h-3" /> Semester ID
                </Label>
                <Input
                  placeholder="Semester..."
                  value={semesterId}
                  onChange={(e) => setSemesterId(e.target.value)}
                />
              </div>

              {/* Target Type */}
              <div className="space-y-1.5">
                <Label className="text-xs flex items-center gap-1">
                  <Filter className="w-3 h-3" /> Target Entity
                </Label>
                <Select value={targetType} onValueChange={setTargetType}>
                  <SelectTrigger>
                    <SelectValue placeholder="Target Entity" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Entities</SelectItem>
                    <SelectItem value="student">Student</SelectItem>
                    <SelectItem value="teacher">Teacher</SelectItem>
                    <SelectItem value="student_fee">Student Fee</SelectItem>
                    <SelectItem value="fee">Fee Schedule</SelectItem>
                    <SelectItem value="payment">Payment Record</SelectItem>
                    <SelectItem value="notification">Notification</SelectItem>
                    <SelectItem value="role">User Role</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Date From */}
              <div className="space-y-1.5">
                <Label className="text-xs flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Start Date
                </Label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
              </div>

              {/* Date To */}
              <div className="space-y-1.5">
                <Label className="text-xs flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> End Date
                </Label>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </div>
            </div>

            {/* Filter Actions */}
            <div className="flex gap-2 pt-2">
              <Button onClick={handleSearch} className="gap-2 gradient-primary text-primary-foreground">
                <Search className="w-4 h-4" />
                Apply Filters
              </Button>
              <Button variant="outline" onClick={handleReset} className="gap-2">
                <RefreshCw className="w-4 h-4" />
                Reset
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Legend */}
        <Card>
          <CardContent className="pt-4 pb-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span className="text-muted-foreground font-medium mr-1">Status Legend:</span>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-300 font-medium">Success</span>
                <span className="text-[10px] text-muted-foreground">(Fees generated, Logins, Created)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span className="text-rose-700 dark:text-rose-300 font-medium">Failed</span>
                <span className="text-[10px] text-muted-foreground">(Job or creation errors)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Bug className="w-4 h-4 text-red-600 dark:text-red-400" />
                <span className="text-red-700 dark:text-red-300 font-medium">Exception</span>
                <span className="text-[10px] text-muted-foreground">(System crashes / DB errors)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="text-blue-700 dark:text-blue-300 font-medium">Update</span>
                <span className="text-[10px] text-muted-foreground">(Data modifications)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                <span className="text-orange-700 dark:text-orange-300 font-medium">Soft Delete</span>
                <span className="text-[10px] text-muted-foreground">(Moved to Recycle Bin)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-700 dark:text-red-300" />
                <span className="text-red-800 dark:text-red-300 font-medium">Permanent Delete</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Results Table */}
        <Card>
          <CardContent className="space-y-4 pt-6">
            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : logs.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Activity className="w-12 h-12 mx-auto mb-3 opacity-40" />
                <p>No activity logs found</p>
                <p className="text-xs mt-1">Try expanding your search filter range</p>
              </div>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[160px] whitespace-nowrap">
                        <Clock className="w-4 h-4 inline mr-1" /> Timestamp
                      </TableHead>
                      <TableHead className="whitespace-nowrap">
                        <User className="w-4 h-4 inline mr-1" /> User
                      </TableHead>
                      <TableHead className="whitespace-nowrap">Action / Event</TableHead>
                      <TableHead className="whitespace-nowrap">Target</TableHead>
                      <TableHead className="whitespace-nowrap min-w-[250px]">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((log) => {
                      const eventNameFromDetails = log.details?.event_name;
                      const displayAction = eventNameFromDetails || log.action;
                      return (
                        <TableRow
                          key={log.id}
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() => setSelectedLog(log)}
                        >
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {formatDate(log.created_at)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="text-sm font-medium">{log.user_name || 'System'}</div>
                            {log.user_role && (
                              <span className="text-xs text-muted-foreground capitalize">{log.user_role}</span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              {(() => {
                                const cfg = eventIconConfig[displayAction];
                                const Icon = cfg?.icon || Info;
                                const iconColor = cfg?.color || 'text-muted-foreground';
                                return <Icon className={`w-4 h-4 ${iconColor}`} />;
                              })()}
                              <Badge
                                className={actionColors[displayAction] || 'bg-muted text-muted-foreground'}
                                variant="secondary"
                              >
                                {eventNameLabels[displayAction] || displayAction}
                              </Badge>
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="flex flex-col gap-0.5">
                              <Badge variant="outline">
                                {log.target_type || '-'}
                              </Badge>
                              {log.target_id && (
                                <span className="text-[10px] text-muted-foreground font-mono truncate max-w-[120px]">
                                  {log.target_id}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm max-w-[400px]">
                            <div className="truncate" title={getDetailsText(log.details)}>
                              {getDetailsText(log.details)}
                            </div>
                            {log.details?.student_id && (
                              <span className="text-[10px] text-muted-foreground font-mono block mt-0.5">
                                SID: {log.details.student_id}
                              </span>
                            )}
                            {log.details?.semester_id && (
                              <span className="text-[10px] text-muted-foreground font-mono block">
                                Sem: {log.details.semester_id}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Pagination */}
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                Total {count} entry(ies) • Page {page + 1} of {Math.max(1, totalPages)}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
                  <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                </Button>
                <Button variant="outline" size="sm" disabled={logs.length < pageSize || (page + 1) >= totalPages} onClick={() => setPage(p => p + 1)}>
                  Next <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Detail Side Panel */}
      <Sheet open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <SheetContent className="w-full sm:max-w-2xl p-0 flex flex-col">
          {selectedLog && (() => {
            const d = selectedLog.details || {};
            const eventName = d.event_name || selectedLog.action;
            const isFailure = typeof eventName === 'string' && (eventName.includes('failed') || eventName.includes('exception'));
            const errorInfo = d.error || d.exception || d.extra?.error || d.extra?.exception || d.extra?.message;
            const stack = d.stack || d.extra?.stack;
            const payloadSummary = d.payload_summary;
            const admissionBatches: string[] = d.admission_fee_batch_ids || d.extra?.admission_fee_batch_ids || [];
            const semesterBatches: string[] = d.semester_fee_batch_ids || d.extra?.semester_fee_batch_ids || [];
            const byCategory = d.by_category || d.extra?.by_category;

            return (
              <>
                <SheetHeader className="p-6 pb-3 border-b">
                  <SheetTitle className="flex items-center gap-2 text-base">
                    {isFailure ? (
                      <AlertTriangle className="w-5 h-5 text-destructive" />
                    ) : (
                      <FileJson className="w-5 h-5 text-primary" />
                    )}
                    <span className="font-mono">{eventName}</span>
                    <Badge variant={isFailure ? 'destructive' : 'secondary'} className="ml-1">
                      {isFailure ? 'Failed' : 'Success'}
                    </Badge>
                  </SheetTitle>
                  <SheetDescription>
                    {formatDate(selectedLog.created_at)} • {selectedLog.user_name || 'System'}
                  </SheetDescription>
                </SheetHeader>

                <ScrollArea className="flex-1 px-6 py-4">
                  <div className="space-y-5">
                    {/* Meta grid */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                      <div className="text-muted-foreground">Log ID</div>
                      <div className="font-mono break-all">{selectedLog.id}</div>
                      <div className="text-muted-foreground">Target Type</div>
                      <div>{selectedLog.target_type || '-'}</div>
                      <div className="text-muted-foreground">Target ID</div>
                      <div className="font-mono break-all">{selectedLog.target_id || '-'}</div>
                      <div className="text-muted-foreground">Student ID</div>
                      <div className="font-mono break-all">{d.student_id || '-'}</div>
                      <div className="text-muted-foreground">Semester ID</div>
                      <div className="font-mono break-all">{d.semester_id || '-'}</div>
                      <div className="text-muted-foreground">User Role</div>
                      <div className="capitalize">{selectedLog.user_role || '-'}</div>
                      <div className="text-muted-foreground">IP Address</div>
                      <div className="font-mono">{selectedLog.ip_address || '-'}</div>
                    </div>

                    {/* Batch IDs */}
                    {(admissionBatches.length > 0 || semesterBatches.length > 0) && (
                      <div className="space-y-2">
                        <h4 className="text-sm font-semibold">Batch Invoicing References</h4>
                        {admissionBatches.length > 0 && (
                          <div className="text-xs">
                            <div className="text-muted-foreground mb-1">Admission Fee Batches ({admissionBatches.length})</div>
                            <div className="flex flex-wrap gap-1">
                              {admissionBatches.map((id) => (
                                <Badge key={id} variant="outline" className="font-mono text-[10px]">{id}</Badge>
                              ))}
                            </div>
                          </div>
                        )}
                        {semesterBatches.length > 0 && (
                          <div className="text-xs">
                            <div className="text-muted-foreground mb-1">Semester Fee Batches ({semesterBatches.length})</div>
                            <div className="flex flex-wrap gap-1">
                              {semesterBatches.map((id) => (
                                <Badge key={id} variant="outline" className="font-mono text-[10px]">{id}</Badge>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {byCategory && (
                      <div className="space-y-2">
                        <h4 className="text-sm font-semibold">Category Breakdown</h4>
                        <pre className="bg-muted rounded-md p-3 text-xs overflow-x-auto">
{JSON.stringify(byCategory, null, 2)}
                        </pre>
                      </div>
                    )}

                    {/* Payload Summary */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold">Payload Summary</h4>
                        {payloadSummary && (
                          <Button variant="ghost" size="sm" className="h-7 gap-1" onClick={() => copyJson(payloadSummary, 'Payload')}>
                            <Copy className="w-3 h-3" /> Copy
                          </Button>
                        )}
                      </div>
                      {payloadSummary ? (
                        <pre className="bg-muted rounded-md p-3 text-xs overflow-x-auto whitespace-pre-wrap break-words">
{JSON.stringify(payloadSummary, null, 2)}
                        </pre>
                      ) : (
                        <p className="text-xs text-muted-foreground italic">No payload summary attached</p>
                      )}
                    </div>

                    {/* Exception / Error */}
                    {(isFailure || errorInfo || stack) && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-semibold flex items-center gap-1 text-destructive">
                            <AlertTriangle className="w-4 h-4" /> Exception / Error Trace
                          </h4>
                          {(errorInfo || stack) && (
                            <Button variant="ghost" size="sm" className="h-7 gap-1" onClick={() => copyJson({ error: errorInfo, stack }, 'Error')}>
                              <Copy className="w-3 h-3" /> Copy
                            </Button>
                          )}
                        </div>
                        {errorInfo ? (
                          <pre className="bg-destructive/10 border border-destructive/30 rounded-md p-3 text-xs overflow-x-auto whitespace-pre-wrap break-words text-destructive-foreground">
{typeof errorInfo === 'string' ? errorInfo : JSON.stringify(errorInfo, null, 2)}
                          </pre>
                        ) : (
                          <p className="text-xs text-muted-foreground italic">No error message</p>
                        )}
                        {stack && (
                          <pre className="bg-muted rounded-md p-3 text-[10px] overflow-x-auto whitespace-pre-wrap break-words font-mono">
{typeof stack === 'string' ? stack : JSON.stringify(stack, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}

                    {/* Full Raw JSON */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold">Raw JSON Payload</h4>
                        <Button variant="ghost" size="sm" className="h-7 gap-1" onClick={() => copyJson(selectedLog, 'Raw log')}>
                          <Copy className="w-3 h-3" /> Copy
                        </Button>
                      </div>
                      <pre className="bg-muted rounded-md p-3 text-[11px] overflow-x-auto whitespace-pre-wrap break-words">
{JSON.stringify(selectedLog, null, 2)}
                      </pre>
                    </div>
                  </div>
                </ScrollArea>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
}
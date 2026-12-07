import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useLiveSync } from '@/lib/realtime-sync';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Loader2, Search, RefreshCw, Filter, Clock, User, Activity, Download, FileSpreadsheet } from 'lucide-react';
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

const actionLabels: Record<string, string> = {
  create: 'Create',
  update: 'Update',
  delete: 'Delete',
  'soft-delete': 'Soft Delete',
  restore: 'Restore',
  'permanent-delete': 'Permanent Delete',
  're-enroll': 'Re-enroll',
  login: 'Sign In',
  logout: 'Sign Out',
  'role-change': 'Role Assignment',
  'resolve-role-conflict': 'Role Conflict Resolved',
  'account-suspend': 'Account Suspended',
  'permissions-revoke': 'Permissions Revoked',
  'account-reactivate': 'Account Reactivated',
  'legacy-mapping-review': 'Legacy Mapping Reviewed',
  'settings-update': 'Institutional Settings Updated',
};

const targetLabels: Record<string, string> = {
  teacher: 'Teacher',
  student: 'Student',
  subject: 'Subject',
  fee: 'Fee Structure',
  payment: 'Payment',
  notification: 'Notification',
  role: 'User Role',
  department: 'Department',
  academic_session: 'Academic Session',
  academic_batch: 'Academic Batch',
  academic_section: 'Academic Section',
  academic_mapping: 'Legacy Mapping',
  institution_settings: 'Institution Settings',
  attendance_policy: 'Attendance Policy',
};

const actionColors: Record<string, string> = {
  create: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
  update: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  delete: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  'soft-delete': 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
  restore: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
  'permanent-delete': 'bg-red-200 text-red-900 dark:bg-red-950 dark:text-red-200',
  're-enroll': 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
  'role-change': 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
  'resolve-role-conflict': 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-200',
  'account-suspend': 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
  'permissions-revoke': 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  'account-reactivate': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
  'legacy-mapping-review': 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200',
  'settings-update': 'bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200',
};

const ActivityLogViewer = () => {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [targetFilter, setTargetFilter] = useState('all');
  const [page, setPage] = useState(0);
  const pageSize = 50;

  const fetchLogs = useCallback(async () => {
    try {
      let query = supabase
        .from('activity_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize - 1);

      if (actionFilter !== 'all') {
        query = query.eq('action', actionFilter);
      }
      if (targetFilter !== 'all') {
        query = query.eq('target_type', targetFilter);
      }
      if (searchQuery) {
        query = query.or(`user_name.ilike.%${searchQuery}%,action.ilike.%${searchQuery}%,target_id.ilike.%${searchQuery}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      setLogs(data || []);
    } catch (err: any) {
      console.error('Error fetching logs:', err.message);
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter, targetFilter, searchQuery]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  useLiveSync(['activity-logs'], fetchLogs, { intervalMs: 5000 });

  const handleSearch = () => {
    setPage(0);
    fetchLogs();
  };

  const exportData = (format: 'csv' | 'excel') => {
    if (logs.length === 0) return;
    const rows = logs.map(log => ({
      'Timestamp': new Date(log.created_at).toLocaleString('en-US'),
      'User': log.user_name || 'System',
      'Role': log.user_role || '-',
      'Action': actionLabels[log.action] || log.action,
      'Target': targetLabels[log.target_type || ''] || log.target_type || '-',
      'Details': getDetailsText(log.details),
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
    return new Date(dateStr).toLocaleString('en-US', {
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
    if (details.name) parts.push(`Name: ${details.name}`);
    if (details.email) parts.push(`Email: ${details.email}`);
    if (details.role) parts.push(`Role: ${details.role}`);
    if (details.reason) parts.push(`Reason: ${details.reason}`);
    return parts.length > 0 ? parts.join(', ') : JSON.stringify(details).slice(0, 100);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="flex items-center gap-2">
            <Activity className="w-5 h-5" />
            System Activity Audit Logs
          </CardTitle>
          <Badge variant="outline" className="gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live Sync
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Filter by user name, action, or target ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              className="pl-10"
            />
          </div>
          <Select value={actionFilter} onValueChange={(v) => { setActionFilter(v); setPage(0); }}>
            <SelectTrigger className="w-[180px]">
              <Filter className="w-4 h-4 mr-2" />
              <SelectValue placeholder="Action Filter" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Actions</SelectItem>
              {Object.entries(actionLabels).map(([key, label]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={targetFilter} onValueChange={(v) => { setTargetFilter(v); setPage(0); }}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Target Filter" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Targets</SelectItem>
              {Object.entries(targetLabels).map(([key, label]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => exportData('csv')} disabled={logs.length === 0}>
              <Download className="w-4 h-4 mr-1" /> CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportData('excel')} disabled={logs.length === 0}>
              <FileSpreadsheet className="w-4 h-4 mr-1" /> Excel
            </Button>
            <Button variant="outline" size="icon" onClick={() => { setPage(0); fetchLogs(); }}>
              <RefreshCw className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Activity className="w-12 h-12 mx-auto mb-3 opacity-40" />
            <p>No activity records found matching criteria</p>
          </div>
        ) : (
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[180px]">
                    <Clock className="w-4 h-4 inline mr-1" /> Timestamp
                  </TableHead>
                  <TableHead>
                    <User className="w-4 h-4 inline mr-1" /> Executed By
                  </TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Target Entity</TableHead>
                  <TableHead>Event Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatDate(log.created_at)}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm font-medium">{log.user_name || 'System'}</div>
                      {log.user_role && (
                        <span className="text-xs text-muted-foreground capitalize">
                          {log.user_role}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge className={actionColors[log.action] || 'bg-muted text-muted-foreground'} variant="secondary">
                        {actionLabels[log.action] || log.action}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {targetLabels[log.target_type || ''] || log.target_type || '-'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm max-w-[300px] truncate">
                      {getDetailsText(log.details)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Page {page + 1} • {logs.length} entries shown
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={logs.length < pageSize} onClick={() => setPage(p => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default ActivityLogViewer;

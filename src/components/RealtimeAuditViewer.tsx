import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, RefreshCw, ShieldAlert, ShieldCheck, Radio } from 'lucide-react';
import { toast } from 'sonner';

interface AuditRow {
  id: string;
  user_id: string | null;
  topic: string;
  allowed: boolean;
  reason: string | null;
  created_at: string;
}

const RealtimeAuditViewer = () => {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'denied' | 'allowed'>('all');
  const [stats, setStats] = useState({ total: 0, denied: 0, allowed: 0 });
  const [probeTopic, setProbeTopic] = useState('');
  const [probing, setProbing] = useState(false);

  const fetchRows = useCallback(async () => {
    try {
      let q = supabase
        .from('realtime_subscription_audit')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (filter === 'denied') q = q.eq('allowed', false);
      if (filter === 'allowed') q = q.eq('allowed', true);

      const { data, error } = await q;
      if (error) throw error;
      setRows((data || []) as AuditRow[]);

      // Stats from last 24h
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const [{ count: total }, { count: denied }] = await Promise.all([
        supabase.from('realtime_subscription_audit')
          .select('*', { count: 'exact', head: true }).gte('created_at', since),
        supabase.from('realtime_subscription_audit')
          .select('*', { count: 'exact', head: true }).gte('created_at', since).eq('allowed', false),
      ]);
      setStats({
        total: total || 0,
        denied: denied || 0,
        allowed: (total || 0) - (denied || 0),
      });
    } catch (err) {
      console.error('Audit fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  useLiveSync(['realtime-audit'], fetchRows, { intervalMs: 5000 });

  const runProbe = async () => {
    const topic = probeTopic.trim() || 'user:self-probe';
    setProbing(true);
    try {
      const { data: allowed, error } = await supabase.rpc('audit_realtime_subscription', {
        _topic: topic,
      });
      if (error) throw error;
      toast.info(allowed ? `Topic "${topic}" authorized` : `Topic "${topic}" flagged & audited`);
      setProbeTopic('');
      emitSync(['realtime-audit', 'notifications']);
      await fetchRows();
    } catch (err: any) {
      toast.error(err.message || 'Audit probe failed');
    } finally {
      setProbing(false);
    }
  };

  return (
    <Card className="glass-card">
      <CardHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="flex items-center gap-2">
            <Radio className="w-5 h-5" />
            Realtime Subscription Security Audit
          </CardTitle>
          <Badge variant="outline" className="gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live Sync
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg border bg-muted/40 p-3">
            <div className="text-xs text-muted-foreground">Total Requests (24h)</div>
            <div className="text-2xl font-bold">{stats.total}</div>
          </div>
          <div className="rounded-lg border bg-emerald-500/10 p-3">
            <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" /> Authorized
            </div>
            <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{stats.allowed}</div>
          </div>
          <div className="rounded-lg border bg-red-500/10 p-3">
            <div className="text-xs text-red-700 dark:text-red-400 flex items-center gap-1">
              <ShieldAlert className="w-3 h-3" /> Flagged / Denied
            </div>
            <div className="text-2xl font-bold text-red-700 dark:text-red-400">{stats.denied}</div>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Entries</SelectItem>
                <SelectItem value="denied">Only Denied / Flagged</SelectItem>
                <SelectItem value="allowed">Only Authorized</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={fetchRows} disabled={loading}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={probeTopic}
              onChange={(e) => setProbeTopic(e.target.value)}
              placeholder="Test topic (e.g. admin:probe)"
              className="w-56 h-9 text-xs font-mono"
            />
            <Button variant="outline" size="sm" onClick={runProbe} disabled={probing}>
              {probing && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
              Run Audit Probe
            </Button>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-muted-foreground">No audit entries found matching filter</div>
        ) : (
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>User ID</TableHead>
                  <TableHead>Channel Topic</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Audit Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs whitespace-nowrap">
                      {new Date(r.created_at).toLocaleString('en-US')}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.user_id?.slice(0, 8) || '—'}</TableCell>
                    <TableCell className="font-mono text-xs break-all">{r.topic}</TableCell>
                    <TableCell>
                      {r.allowed ? (
                        <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                          Allowed
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-red-500/10 text-red-700 dark:text-red-400">
                          Blocked
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{r.reason || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default RealtimeAuditViewer;

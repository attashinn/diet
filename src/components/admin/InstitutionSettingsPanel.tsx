import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, ClipboardCheck, ExternalLink, Loader2, Save, Shield, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { validateInstitutionSettings, type InstitutionSettingsInput } from '@/lib/admin-utils';
import { updateAttendancePolicyRpc, updateInstitutionSettingsRpc } from '@/lib/neon-admin';
import { useLiveSync } from '@/lib/realtime-sync';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

export const InstitutionSettingsPanel = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [settings, setSettings] = useState<InstitutionSettingsInput>({
    institute_name: 'Daffodil Institute of Engineering & Technology (DIET)',
    short_code: 'DIET',
    bteb_code: '',
    eiin_number: '',
    email: '',
    phone: '',
    website: '',
    address: '',
    current_academic_year: '2026',
    principal_name: '',
    registrar_name: '',
    allow_public_student_signup: true,
    allow_public_teacher_signup: true,
    require_approval_for_self_signup: false,
    enforce_single_role_per_user: true,
  });

  const [attPolicy, setAttPolicy] = useState({
    min_attendance_percentage: '80',
    warning_threshold_percentage: '70',
    count_late_as_present: true,
    late_weight: '1',
    count_excused_as_present: false,
    exclude_excused_from_total: true,
  });

  const loadAll = useCallback(async () => {
    try {
      const [instRes, attRes] = await Promise.all([
        supabase.from('institution_settings').select('*').limit(1).maybeSingle(),
        supabase
          .from('attendance_policies')
          .select('*')
          .eq('is_active', true)
          .is('technology_code', null)
          .is('semester', null)
          .limit(1)
          .maybeSingle(),
      ]);

      if (instRes.data) {
        setSettings({
          institute_name: instRes.data.institute_name,
          short_code: instRes.data.short_code,
          bteb_code: instRes.data.bteb_code || '',
          eiin_number: instRes.data.eiin_number || '',
          email: instRes.data.email || '',
          phone: instRes.data.phone || '',
          website: instRes.data.website || '',
          address: instRes.data.address || '',
          current_academic_year: instRes.data.current_academic_year || '2026',
          principal_name: instRes.data.principal_name || '',
          registrar_name: instRes.data.registrar_name || '',
          allow_public_student_signup: Boolean(instRes.data.allow_public_student_signup),
          allow_public_teacher_signup: Boolean(instRes.data.allow_public_teacher_signup),
          require_approval_for_self_signup: Boolean(instRes.data.require_approval_for_self_signup),
          enforce_single_role_per_user: Boolean(instRes.data.enforce_single_role_per_user),
        });
      }

      if (attRes.data) {
        setAttPolicy({
          min_attendance_percentage: String(attRes.data.min_attendance_percentage),
          warning_threshold_percentage: String(attRes.data.warning_threshold_percentage),
          count_late_as_present: Boolean(attRes.data.count_late_as_present),
          late_weight: String(attRes.data.late_weight),
          count_excused_as_present: Boolean(attRes.data.count_excused_as_present),
          exclude_excused_from_total: Boolean(attRes.data.exclude_excused_from_total),
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load institutional settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useLiveSync(['settings', 'attendance'], () => void loadAll());

  const handleSaveSettings = async () => {
    const check = validateInstitutionSettings(settings);
    if (!check.valid) {
      toast.error(check.errors[0]);
      return;
    }
    setSavingSettings(true);
    try {
      await updateInstitutionSettingsRpc(settings);
      toast.success('Institutional settings saved');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save institutional settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveAttendancePolicy = async () => {
    const minPct = Number(attPolicy.min_attendance_percentage);
    const warnPct = Number(attPolicy.warning_threshold_percentage);
    const lateWeight = Number(attPolicy.late_weight);
    if (!Number.isFinite(minPct) || !Number.isFinite(warnPct) || !Number.isFinite(lateWeight)) {
      toast.error('Attendance thresholds and weights must be numeric');
      return;
    }
    setSavingPolicy(true);
    try {
      await updateAttendancePolicyRpc({
        min_attendance_percentage: minPct,
        warning_threshold_percentage: warnPct,
        count_late_as_present: attPolicy.count_late_as_present,
        late_weight: lateWeight,
        count_excused_as_present: attPolicy.count_excused_as_present,
        exclude_excused_from_total: attPolicy.exclude_excused_from_total,
      });
      toast.success('Attendance policy updated');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save attendance policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Card className="surface-card">
        <CardHeader className="border-b border-border/60 py-4 px-5">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-primary" />
            <div>
              <CardTitle className="text-base">Institutional Profile &amp; Governance Settings</CardTitle>
              <CardDescription className="text-xs">
                Official DIET identity, registration controls, and authorization defaults
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Institute Full Name *</Label>
              <Input
                data-testid="inst-name-input"
                value={settings.institute_name}
                onChange={(e) => setSettings({ ...settings, institute_name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Short Code *</Label>
              <Input
                data-testid="inst-short-code-input"
                value={settings.short_code}
                onChange={(e) => setSettings({ ...settings, short_code: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">BTEB Institute Code</Label>
              <Input
                data-testid="inst-bteb-code-input"
                value={settings.bteb_code || ''}
                onChange={(e) => setSettings({ ...settings, bteb_code: e.target.value })}
                placeholder="Verified BTEB code"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">EIIN Number</Label>
              <Input
                value={settings.eiin_number || ''}
                onChange={(e) => setSettings({ ...settings, eiin_number: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Current Academic Year</Label>
              <Input
                value={settings.current_academic_year || ''}
                onChange={(e) => setSettings({ ...settings, current_academic_year: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Official Contact Email</Label>
              <Input
                type="email"
                value={settings.email || ''}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Phone</Label>
              <Input
                value={settings.phone || ''}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Website</Label>
              <Input
                value={settings.website || ''}
                onChange={(e) => setSettings({ ...settings, website: e.target.value })}
                placeholder="https://diet.edu.bd"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Principal Name</Label>
              <Input
                value={settings.principal_name || ''}
                onChange={(e) => setSettings({ ...settings, principal_name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Registrar Name</Label>
              <Input
                value={settings.registrar_name || ''}
                onChange={(e) => setSettings({ ...settings, registrar_name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label className="text-xs">Campus Address</Label>
              <Input
                value={settings.address || ''}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t">
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div>
                <p className="text-xs font-medium">Public Student Sign-up</p>
                <p className="text-[11px] text-muted-foreground">Allow student self-registration</p>
              </div>
              <Switch
                checked={settings.allow_public_student_signup}
                onCheckedChange={(v) => setSettings({ ...settings, allow_public_student_signup: v })}
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div>
                <p className="text-xs font-medium">Public Teacher Sign-up</p>
                <p className="text-[11px] text-muted-foreground">Enforced by PostgreSQL signup guard</p>
              </div>
              <Switch
                data-testid="toggle-public-teacher-signup"
                checked={settings.allow_public_teacher_signup}
                onCheckedChange={(v) => setSettings({ ...settings, allow_public_teacher_signup: v })}
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div>
                <p className="text-xs font-medium">Single Exclusive Role Policy</p>
                <p className="text-[11px] text-muted-foreground">Block Admin + Accountant overlap</p>
              </div>
              <Switch
                checked={settings.enforce_single_role_per_user}
                disabled
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              size="sm"
              data-testid="save-institution-settings-btn"
              disabled={savingSettings}
              onClick={handleSaveSettings}
            >
              {savingSettings ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Save className="w-4 h-4 mr-1.5" />}
              Save Institutional Settings
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="surface-card">
        <CardHeader className="border-b border-border/60 py-4 px-5">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-primary" />
            <div>
              <CardTitle className="text-base">Institutional Attendance Policy</CardTitle>
              <CardDescription className="text-xs">
                Thresholds governing exam eligibility &amp; warning indicators across DIET
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Minimum Exam Attendance (%)</Label>
              <Input
                type="number"
                data-testid="att-min-pct-input"
                value={attPolicy.min_attendance_percentage}
                onChange={(e) => setAttPolicy({ ...attPolicy, min_attendance_percentage: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Warning Threshold (%)</Label>
              <Input
                type="number"
                value={attPolicy.warning_threshold_percentage}
                onChange={(e) => setAttPolicy({ ...attPolicy, warning_threshold_percentage: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Late Attendance Weight (0–1)</Label>
              <Input
                type="number"
                step="0.25"
                value={attPolicy.late_weight}
                onChange={(e) => setAttPolicy({ ...attPolicy, late_weight: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-xs">
              <span>Count Late as Present</span>
              <Switch
                checked={attPolicy.count_late_as_present}
                onCheckedChange={(v) => setAttPolicy({ ...attPolicy, count_late_as_present: v })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-xs">
              <span>Count Excused as Present</span>
              <Switch
                checked={attPolicy.count_excused_as_present}
                onCheckedChange={(v) => setAttPolicy({ ...attPolicy, count_excused_as_present: v })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-xs">
              <span>Exclude Excused from Total</span>
              <Switch
                checked={attPolicy.exclude_excused_from_total}
                onCheckedChange={(v) => setAttPolicy({ ...attPolicy, exclude_excused_from_total: v })}
              />
            </label>
          </div>

          <div className="flex justify-end">
            <Button
              size="sm"
              data-testid="save-attendance-policy-btn"
              disabled={savingPolicy}
              onClick={handleSaveAttendancePolicy}
            >
              {savingPolicy ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Save className="w-4 h-4 mr-1.5" />}
              Save Attendance Policy
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Connected Policy Consoles (reused, not duplicated) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="surface-card">
          <CardContent className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Wallet className="w-5 h-5 text-primary mt-0.5" />
              <div>
                <p className="text-sm font-semibold">Institutional Fee &amp; Clearance Policies</p>
                <p className="text-xs text-muted-foreground">
                  Manage tuition schedules, exam clearance due limits, scholarships, and Accountant permissions.
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate('/accounts/fee-structure')}>
              Open <ExternalLink className="w-3.5 h-3.5 ml-1" />
            </Button>
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-primary mt-0.5" />
              <div>
                <p className="text-sm font-semibold">BTEB Grading Regulations</p>
                <p className="text-xs text-muted-foreground">
                  Configure and verify official GPA, pass mark, and referred-subject grading regulations.
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate('/examinations')}>
              Open <ExternalLink className="w-3.5 h-3.5 ml-1" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

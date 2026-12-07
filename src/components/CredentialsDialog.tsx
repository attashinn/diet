import { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Loader2, Mail, RefreshCw } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { requestNeonPasswordReset, setUserTemporaryPassword } from '@/lib/neon-admin';
import { toast } from 'sonner';

export interface CredentialsTarget {
  userId?: string;
  email: string;
  fullName: string;
  roleLabel?: string;
  employeeOrRoll?: string | null;
  tempPassword?: string;
}

interface CredentialsDialogProps {
  target: CredentialsTarget | null;
  onClose: () => void;
}

export default function CredentialsDialog({ target, onClose }: CredentialsDialogProps) {
  const [password, setPassword] = useState(target?.tempPassword || '');
  const [customPassword, setCustomPassword] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    setPassword(target?.tempPassword || '');
    setCustomPassword('');
    setShowPassword(true);
    setCopiedField(null);
  }, [target]);

  if (!target) return null;

  const loginUrl = `${window.location.origin}/auth`;

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      toast.success(`${label} copied`);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      toast.error('Copy failed — please copy manually');
    }
  };

  const handleGeneratePassword = async () => {
    if (customPassword.trim() && customPassword.trim().length < 6) {
      toast.error('Custom password must be at least 6 characters');
      return;
    }
    setGenerating(true);
    try {
      const res = await setUserTemporaryPassword({
        userId: target.userId,
        email: target.email,
        password: customPassword.trim() || undefined,
      });
      setPassword(res.tempPassword);
      setCustomPassword('');
      toast.success('Temporary password is active and ready to share');
    } catch (err: any) {
      toast.error(err.message || 'Failed to set temporary password');
    } finally {
      setGenerating(false);
    }
  };

  const handleSendResetEmail = async () => {
    setSendingReset(true);
    try {
      await requestNeonPasswordReset(target.email, loginUrl);
      toast.success(`Password reset link dispatched to ${target.email}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to send reset email');
    } finally {
      setSendingReset(false);
    }
  };

  const shareSummary = [
    `DIET Portal Login Credentials`,
    `Name: ${target.fullName}`,
    target.roleLabel ? `Role: ${target.roleLabel}` : null,
    target.employeeOrRoll ? `ID: ${target.employeeOrRoll}` : null,
    `Login URL: ${loginUrl}`,
    `Email / ID: ${target.email}`,
    password ? `Temporary Password: ${password}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <KeyRound className="w-4 h-4 text-primary" />
            Portal Login Credentials
          </DialogTitle>
          <DialogDescription className="text-xs">
            Share these credentials with <strong>{target.fullName}</strong> so they can sign in at the DIET Portal.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="rounded-lg border bg-muted/40 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Portal Login URL</span>
              <div className="flex items-center gap-1.5 font-mono">
                <span className="truncate max-w-[200px]">{loginUrl}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => copyText('Login URL', loginUrl)}
                >
                  {copiedField === 'Login URL' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Login Email</span>
              <div className="flex items-center gap-1.5 font-mono">
                <span className="font-medium text-foreground">{target.email}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => copyText('Email', target.email)}
                >
                  {copiedField === 'Email' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                </Button>
              </div>
            </div>

            {target.employeeOrRoll && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Employee / Roll ID</span>
                <span className="font-mono font-medium">{target.employeeOrRoll}</span>
              </div>
            )}
          </div>

          {password ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
              <Label className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Active Temporary Password
              </Label>
              <div className="flex items-center gap-1.5">
                <Input
                  readOnly
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  className="h-8 font-mono text-xs bg-background"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  onClick={() => copyText('Password', password)}
                >
                  {copiedField === 'Password' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              For security, existing passwords are encrypted and cannot be read back. Generate a new temporary password below or send a password reset email.
            </div>
          )}

          <div className="space-y-1.5 pt-1">
            <Label className="text-xs">Optional Custom Password (min 6 chars)</Label>
            <div className="flex gap-2">
              <Input
                value={customPassword}
                onChange={(e) => setCustomPassword(e.target.value)}
                placeholder="Leave blank to auto-generate"
                className="h-8 text-xs font-mono"
              />
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs shrink-0"
                disabled={generating}
                onClick={handleGeneratePassword}
              >
                {generating ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}
                {password ? 'Regenerate' : 'Set Temp Password'}
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2 sm:justify-between pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-xs"
            disabled={sendingReset}
            onClick={handleSendResetEmail}
          >
            {sendingReset ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Mail className="w-3.5 h-3.5 mr-1" />}
            Send Reset Link
          </Button>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="text-xs"
              onClick={() => copyText('All Login Details', shareSummary)}
            >
              {copiedField === 'All Login Details' ? <Check className="w-3.5 h-3.5 mr-1 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
              Copy All
            </Button>
            <Button type="button" size="sm" className="text-xs" onClick={onClose}>
              Done
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  trend?: 'up' | 'down' | 'neutral';
  color?: 'primary' | 'secondary' | 'success' | 'warning' | 'destructive';
}

const StatCard = ({ title, value, subtitle, icon: Icon, color = 'primary' }: StatCardProps) => {
  const iconAccentClasses = {
    primary: 'text-primary bg-primary/[0.08] border-primary/15',
    secondary: 'text-foreground bg-muted border-border/80',
    success: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/[0.08] border-emerald-500/15',
    warning: 'text-amber-600 dark:text-amber-400 bg-amber-500/[0.08] border-amber-500/15',
    destructive: 'text-destructive bg-destructive/[0.08] border-destructive/15',
  };

  return (
    <div className="surface-card p-4 sm:p-5 hover:border-border transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground truncate">{title}</p>
          <p className="text-2xl font-semibold tracking-tight text-foreground mt-1.5 tabular-nums">
            {value}
          </p>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-1 truncate">{subtitle}</p>
          )}
        </div>
        <div className={cn('h-8 w-8 rounded-lg border flex items-center justify-center shrink-0', iconAccentClasses[color])}>
          <Icon className="w-4 h-4" strokeWidth={1.75} />
        </div>
      </div>
    </div>
  );
};

export default StatCard;

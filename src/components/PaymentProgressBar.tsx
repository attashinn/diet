import { cn } from '@/lib/utils';

interface PaymentProgressBarProps {
  totalDue: number;
  totalPaid: number;
  deadline?: string | null;
  className?: string;
}

const PaymentProgressBar = ({ totalDue, totalPaid, deadline, className }: PaymentProgressBarProps) => {
  const percentage = totalDue > 0 ? Math.min(Math.round((totalPaid / totalDue) * 100), 100) : 100;
  const remaining = totalDue - totalPaid;
  const isOverdue = deadline ? new Date(deadline) < new Date() && remaining > 0 : false;

  const getBarColor = () => {
    if (percentage >= 100) return 'bg-success';
    if (isOverdue) return 'bg-destructive';
    if (percentage >= 50) return 'bg-warning';
    return 'bg-destructive';
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Payment Progress</span>
        <span className={cn(
          "font-semibold",
          percentage >= 100 ? "text-success" : isOverdue ? "text-destructive" : "text-foreground"
        )}>
          {percentage}%
        </span>
      </div>
      <div className="h-3 bg-muted rounded-full overflow-hidden">
        <div
          className={cn("h-full rounded-full transition-all duration-500", getBarColor())}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>Paid: ৳{totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
        <span>Total Due: ৳{totalDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
      </div>
      {isOverdue && (
        <div className="flex items-center gap-1 text-xs text-destructive font-medium">
          <span className="inline-block w-2 h-2 rounded-full bg-destructive animate-pulse" />
          Overdue Deadline! ({new Date(deadline!).toLocaleDateString('en-US')})
        </div>
      )}
    </div>
  );
};

export default PaymentProgressBar;

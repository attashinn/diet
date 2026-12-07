import { CheckCircle, XCircle, AlertCircle } from "lucide-react";

interface AttendanceIndicatorProps {
  percentage: number;
  showLabel?: boolean;
  size?: 'sm' | 'md' | 'lg';
  minThreshold?: number;
  warningThreshold?: number;
}

const AttendanceIndicator = ({
  percentage,
  showLabel = true,
  size = 'md',
  minThreshold = 80,
  warningThreshold = 70,
}: AttendanceIndicatorProps) => {
  const isEligible = percentage >= minThreshold;
  const isWarning = !isEligible && percentage >= warningThreshold;

  const getColor = () => {
    if (isEligible) return 'text-success';
    if (isWarning) return 'text-warning';
    return 'text-destructive';
  };

  const getBgColor = () => {
    if (isEligible) return 'bg-success/10';
    if (isWarning) return 'bg-warning/10';
    return 'bg-destructive/10';
  };

  const getIcon = () => {
    const sizeClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-8 h-8' : 'w-5 h-5';
    if (isEligible) return <CheckCircle className={sizeClass} />;
    if (isWarning) return <AlertCircle className={sizeClass} />;
    return <XCircle className={sizeClass} />;
  };

  const sizeClasses = {
    sm: 'px-2 py-1 text-xs gap-1',
    md: 'px-3 py-1.5 text-sm gap-1.5',
    lg: 'px-4 py-2 text-base gap-2',
  };

  return (
    <div className={`flex items-center ${sizeClasses[size]} rounded-full ${getBgColor()} ${getColor()}`}>
      {getIcon()}
      <span className="font-semibold">{percentage.toFixed(1)}%</span>
      {showLabel && (
        <>
          {' '}
          <span className="ml-1">
            {isEligible ? 'Eligible' : isWarning ? 'Warning' : `Below ${minThreshold}%`}
          </span>
        </>
      )}
    </div>
  );
};

export default AttendanceIndicator;

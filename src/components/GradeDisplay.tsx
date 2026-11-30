import { getGrade } from "@/lib/subjects";

interface GradeDisplayProps {
  percentage: number;
  size?: 'sm' | 'md' | 'lg';
}

const GradeDisplay = ({ percentage, size = 'md' }: GradeDisplayProps) => {
  const gradeInfo = getGrade(percentage);
  
  const sizeClasses = {
    sm: 'w-12 h-12 text-lg',
    md: 'w-16 h-16 text-xl',
    lg: 'w-24 h-24 text-3xl'
  };

  const getGradeColor = () => {
    if (gradeInfo.grade === 'F') return 'bg-destructive text-destructive-foreground';
    if (gradeInfo.grade.startsWith('A')) return 'bg-success text-success-foreground';
    if (gradeInfo.grade.startsWith('B')) return 'bg-primary text-primary-foreground';
    return 'bg-warning text-warning-foreground';
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`${sizeClasses[size]} ${getGradeColor()} rounded-full flex items-center justify-center font-bold shadow-lg`}>
        {gradeInfo.grade}
      </div>
      <div className="text-center">
        <p className="text-sm font-medium text-foreground">GP: {gradeInfo.point.toFixed(2)}</p>
        <p className="text-xs text-muted-foreground">{percentage.toFixed(1)}%</p>
      </div>
    </div>
  );
};

export default GradeDisplay;

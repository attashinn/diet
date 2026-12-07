import { Book, Beaker, Settings } from "lucide-react";

interface Subject {
  code: string;
  nameEn: string;
  nameBn: string;
  credit: string;
  semester?: number;
  type: string;
}

interface SubjectCardProps {
  subject: Subject;
  onClick?: () => void;
  attendancePercentage?: number;
  minAttendancePercentage?: number;
  totalMarks?: number;
  maxMarks?: number;
}

const SubjectCard = ({
  subject,
  onClick,
  attendancePercentage,
  minAttendancePercentage = 80,
  totalMarks,
  maxMarks,
}: SubjectCardProps) => {
  const getTypeIcon = () => {
    switch (subject.type) {
      case 'theory':
        return <Book className="w-5 h-5" />;
      case 'practical':
        return <Beaker className="w-5 h-5" />;
      default:
        return <Settings className="w-5 h-5" />;
    }
  };

  const getTypeLabel = () => {
    switch (subject.type) {
      case 'theory':
        return 'Theory';
      case 'practical':
        return 'Practical';
      default:
        return 'Theory & Practical';
    }
  };

  return (
    <div
      onClick={onClick}
      className="glass-card p-5 cursor-pointer hover:shadow-elevated transition-all duration-300 hover:-translate-y-1 group"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="p-2.5 rounded-lg bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
          {getTypeIcon()}
        </div>
        <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-secondary/10 text-secondary">
          {subject.code}
        </span>
      </div>
      
      <h3 className="font-semibold text-foreground mb-1 group-hover:text-primary transition-colors">
        {subject.nameEn || subject.nameBn}
      </h3>
      {subject.nameBn && subject.nameBn !== subject.nameEn && (
        <p className="text-sm text-muted-foreground mb-3">{subject.nameBn}</p>
      )}
      
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
          {getTypeLabel()}
        </span>
        <span className="font-medium">Credits: {subject.credit}</span>
      </div>

      {(attendancePercentage !== undefined || totalMarks !== undefined) && (
        <div className="mt-4 pt-3 border-t border-border/50 flex items-center justify-between">
          {attendancePercentage !== undefined && (
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Attendance</p>
              <p
                className={`font-bold ${
                  attendancePercentage >= minAttendancePercentage
                    ? 'text-success'
                    : 'text-destructive'
                }`}
              >
                {attendancePercentage}%
              </p>
            </div>
          )}
          {totalMarks !== undefined && (
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Released Marks</p>
              <p className="font-bold text-primary">
                {totalMarks}
                {maxMarks ? <span className="text-xs font-normal text-muted-foreground"> / {maxMarks}</span> : null}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SubjectCard;

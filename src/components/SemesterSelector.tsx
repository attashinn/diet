import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GraduationCap } from "lucide-react";

interface SemesterSelectorProps {
  value: number;
  onChange: (value: number) => void;
  className?: string;
}

const semesters = [
  { value: 1, label: '1st Semester' },
  { value: 2, label: '2nd Semester' },
  { value: 3, label: '3rd Semester' },
  { value: 4, label: '4th Semester' },
  { value: 5, label: '5th Semester' },
  { value: 6, label: '6th Semester' },
  { value: 7, label: '7th Semester' },
  { value: 8, label: '8th Semester' },
];

const SemesterSelector = ({ value, onChange, className }: SemesterSelectorProps) => {
  return (
    <Select value={value.toString()} onValueChange={(v) => onChange(parseInt(v))}>
      <SelectTrigger className={className}>
        <div className="flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-muted-foreground" />
          <SelectValue placeholder="Select Semester" />
        </div>
      </SelectTrigger>
      <SelectContent className="bg-popover border shadow-lg z-50">
        {semesters.map((sem) => (
          <SelectItem key={sem.value} value={sem.value.toString()}>
            <span className="font-medium text-sm">{sem.label}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export default SemesterSelector;

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface TCMarks {
  midterm: number;
  classTest: number;
  quiz: number;
  assignment: number;
  attendance: number;
}

interface PCMarks {
  job: number;
  report: number;
  oral: number;
  homework: number;
  attendance: number;
  behavior: number;
}

interface MarksTableProps {
  subjectName: string;
  tcMarks?: TCMarks;
  pcMarks?: PCMarks;
}

const MarksTable = ({ subjectName, tcMarks, pcMarks }: MarksTableProps) => {
  const tcTotal = tcMarks ? 
    tcMarks.midterm + tcMarks.classTest + tcMarks.quiz + tcMarks.assignment + tcMarks.attendance : 0;
  
  const pcTotal = pcMarks ?
    pcMarks.job + pcMarks.report + pcMarks.oral + pcMarks.homework + pcMarks.attendance + pcMarks.behavior : 0;

  return (
    <div className="glass-card overflow-hidden">
      <div className="p-4 border-b border-border/50">
        <h3 className="font-semibold text-foreground">{subjectName}</h3>
      </div>
      
      <div className="p-4 space-y-6">
        {/* Theory Continuous (TC) */}
        {tcMarks && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground mb-3">Theory Continuous (TC) - Total 40</h4>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Midterm (20)</TableHead>
                  <TableHead className="text-xs">Class Test (06)</TableHead>
                  <TableHead className="text-xs">Quiz (04)</TableHead>
                  <TableHead className="text-xs">Assignment (05)</TableHead>
                  <TableHead className="text-xs">Attendance (05)</TableHead>
                  <TableHead className="text-xs font-semibold">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium">{tcMarks.midterm}</TableCell>
                  <TableCell className="font-medium">{tcMarks.classTest}</TableCell>
                  <TableCell className="font-medium">{tcMarks.quiz}</TableCell>
                  <TableCell className="font-medium">{tcMarks.assignment}</TableCell>
                  <TableCell className="font-medium">{tcMarks.attendance}</TableCell>
                  <TableCell className="font-bold text-primary">{tcTotal}/40</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}

        {/* Practical Continuous (PC) */}
        {pcMarks && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground mb-3">Practical Continuous (PC) - Total 50</h4>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Job Practice (25)</TableHead>
                  <TableHead className="text-xs">Report (05)</TableHead>
                  <TableHead className="text-xs">Viva / Oral (05)</TableHead>
                  <TableHead className="text-xs">Homework (05)</TableHead>
                  <TableHead className="text-xs">Attendance (08)</TableHead>
                  <TableHead className="text-xs">Conduct (02)</TableHead>
                  <TableHead className="text-xs font-semibold">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium">{pcMarks.job}</TableCell>
                  <TableCell className="font-medium">{pcMarks.report}</TableCell>
                  <TableCell className="font-medium">{pcMarks.oral}</TableCell>
                  <TableCell className="font-medium">{pcMarks.homework}</TableCell>
                  <TableCell className="font-medium">{pcMarks.attendance}</TableCell>
                  <TableCell className="font-medium">{pcMarks.behavior}</TableCell>
                  <TableCell className="font-bold text-primary">{pcTotal}/50</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
};

export default MarksTable;

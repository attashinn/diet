import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import {
  ASSESSMENT_CATEGORY_LABELS,
  computeAssessmentTotals,
  formatWorkflowStatusLabel,
  getMarkComponentValue,
  type AssessmentBlueprintComponent,
  type AssessmentCategory,
  type MarkValuesShape,
} from '@/lib/assessment-utils';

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
  components?: AssessmentBlueprintComponent[];
  markValues?: MarkValuesShape;
  regulationName?: string;
  isCurriculumVerified?: boolean;
  workflowStatus?: string;
  isReleased?: boolean;
  remarks?: string | null;
}

const CATEGORY_ORDER: AssessmentCategory[] = [
  'theory_continuous',
  'practical_continuous',
  'theory_exam',
  'practical_exam',
];

const MarksTable = ({
  subjectName,
  tcMarks,
  pcMarks,
  components,
  markValues,
  regulationName,
  isCurriculumVerified,
  workflowStatus,
  isReleased,
  remarks,
}: MarksTableProps) => {
  const activeComponents = (components || []).filter((c) => c.is_active);
  const useBlueprintView = activeComponents.length > 0 && Boolean(markValues);

  if (useBlueprintView && markValues) {
    const totals = computeAssessmentTotals(markValues, activeComponents);

    return (
      <div className="glass-card overflow-hidden">
        <div className="p-4 border-b border-border/50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-foreground">{subjectName}</h3>
            {regulationName && (
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {regulationName}{' '}
                {!isCurriculumVerified && '• Editable Template'}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {totals.weightedGrandMax > 0 && (
              <Badge variant="secondary" className="font-mono text-xs">
                {totals.weightedGrandTotal} / {totals.weightedGrandMax}
                {totals.percentage !== null ? ` (${totals.percentage}%)` : ''}
              </Badge>
            )}
            {workflowStatus && (
              <Badge variant={isReleased ? 'default' : 'outline'} className="text-[10px]">
                {formatWorkflowStatusLabel(workflowStatus, isReleased)}
              </Badge>
            )}
          </div>
        </div>

        <div className="p-4 space-y-5">
          {CATEGORY_ORDER.map((cat) => {
            const catComps = activeComponents.filter((c) => c.category === cat);
            if (catComps.length === 0) return null;
            const breakdown = totals.byCategory[cat];
            return (
              <div key={cat}>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {ASSESSMENT_CATEGORY_LABELS[cat]}
                  </h4>
                  <span className="text-xs font-mono font-medium text-primary">
                    {breakdown.weightedObtained} / {breakdown.weightedMax}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {catComps.map((c) => (
                          <TableHead key={c.component_key} className="text-xs whitespace-nowrap">
                            {c.label} ({c.max_marks})
                            {c.weight_percentage !== 100 && (
                              <span className="text-[10px] text-muted-foreground ml-1">
                                @{c.weight_percentage}%
                              </span>
                            )}
                          </TableHead>
                        ))}
                        <TableHead className="text-xs font-semibold">Category Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        {catComps.map((c) => (
                          <TableCell key={c.component_key} className="font-medium tabular-nums">
                            {getMarkComponentValue(markValues, c.component_key)}
                          </TableCell>
                        ))}
                        <TableCell className="font-bold text-primary tabular-nums">
                          {breakdown.weightedObtained}/{breakdown.weightedMax}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>
            );
          })}

          {remarks && (
            <p className="text-xs text-muted-foreground bg-muted/40 px-3 py-2 rounded-lg">
              <span className="font-medium text-foreground">Instructor Remarks:</span> {remarks}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Fallback legacy layout when custom blueprint props are not passed
  const tcTotal = tcMarks
    ? tcMarks.midterm + tcMarks.classTest + tcMarks.quiz + tcMarks.assignment + tcMarks.attendance
    : 0;

  const pcTotal = pcMarks
    ? pcMarks.job + pcMarks.report + pcMarks.oral + pcMarks.homework + pcMarks.attendance + pcMarks.behavior
    : 0;

  return (
    <div className="glass-card overflow-hidden">
      <div className="p-4 border-b border-border/50">
        <h3 className="font-semibold text-foreground">{subjectName}</h3>
      </div>

      <div className="p-4 space-y-6">
        {tcMarks && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground mb-3">Theory Continuous (TC)</h4>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Midterm</TableHead>
                  <TableHead className="text-xs">Class Test</TableHead>
                  <TableHead className="text-xs">Quiz</TableHead>
                  <TableHead className="text-xs">Assignment</TableHead>
                  <TableHead className="text-xs">Attendance</TableHead>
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
                  <TableCell className="font-bold text-primary">{tcTotal}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}

        {pcMarks && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground mb-3">Practical Continuous (PC)</h4>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Job Practice</TableHead>
                  <TableHead className="text-xs">Report</TableHead>
                  <TableHead className="text-xs">Viva / Oral</TableHead>
                  <TableHead className="text-xs">Homework</TableHead>
                  <TableHead className="text-xs">Attendance</TableHead>
                  <TableHead className="text-xs">Conduct</TableHead>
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
                  <TableCell className="font-bold text-primary">{pcTotal}</TableCell>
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

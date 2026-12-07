import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Award, BadgeCheck, Calculator, Percent } from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { useScholarships } from "@/hooks/useScholarships";
import TechnologySelector from "@/components/TechnologySelector";
import { useTechnologies } from "@/hooks/useTechnologies";
import { normalizeTechnologyCode } from "@/hooks/useSubjects";

const ScholarshipCalculator = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { technologies } = useTechnologies();
  const { scholarships, feeStructures, calculateTotalFee, getScholarshipName, loading } = useScholarships();

  const [selectedTechnology, setSelectedTechnology] = useState<string>('Computer Science and Technology');
  const [gpa, setGpa] = useState<string>('');
  const [isGolden, setIsGolden] = useState<boolean>(false);
  const [calculatedResult, setCalculatedResult] = useState<any>(null);

  const getTechnologyCode = (name: string) => {
    if (!name) return '85';
    const tech = technologies.find(t => t.name === name || t.code === name || t.name_bn === name);
    return tech?.code || normalizeTechnologyCode(name) || '85';
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const handleCalculate = () => {
    const gpaNum = isGolden ? 5.0 : parseFloat(gpa);
    if (isNaN(gpaNum) || gpaNum < 0 || gpaNum > 5) {
      return;
    }
    const techCode = getTechnologyCode(selectedTechnology);
    const result = calculateTotalFee(techCode, gpaNum, isGolden);
    setCalculatedResult(result);
  };

  const groupAStruct = feeStructures.find(f => f.fee_group === 'A') || {
    admission_fee: 5000,
    lab_dev_fee: 5000,
    board_registration_fee: 2000,
    semester_fee: 19000,
    monthly_fee: 2000,
    special_course_total: 20000,
    total_package: 280000,
  };
  const groupBStruct = feeStructures.find(f => f.fee_group === 'B') || {
    admission_fee: 5000,
    lab_dev_fee: 5000,
    board_registration_fee: 2000,
    semester_fee: 12700,
    monthly_fee: 1800,
    special_course_total: 20000,
    total_package: 220000,
  };

  const effectiveGpa = isGolden ? 5.0 : parseFloat(gpa);

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Merit Financial Aid
          </span>
          <h1 className="text-2xl font-semibold text-foreground tracking-tight mt-1">
            Scholarship & Fee Calculator
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Compute DIET tuition fee waivers and net 4-year package based on SSC GPA & Golden A+
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Calculator Card */}
          <Card className="surface-card">
            <CardHeader>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Calculator className="w-4 h-4 text-primary" />
                Calculate Package
              </CardTitle>
              <CardDescription className="text-xs">
                Select engineering department and enter SSC GPA to compute applicable merit waiver
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div>
                <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-medium">SSC GPA *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max="5"
                  placeholder="e.g. 4.50"
                  value={isGolden ? '5.00' : gpa}
                  disabled={isGolden}
                  onChange={(e) => {
                    setGpa(e.target.value);
                    if (parseFloat(e.target.value) < 5) setIsGolden(false);
                  }}
                />
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <Switch
                      id="golden-a-plus"
                      checked={isGolden}
                      onCheckedChange={(checked) => {
                        setIsGolden(checked);
                        if (checked) setGpa('5.00');
                      }}
                    />
                    <Label htmlFor="golden-a-plus" className="text-xs cursor-pointer">
                      Golden A+ (All Subjects A+ in SSC → 100% Tuition Waiver)
                    </Label>
                  </div>
                </div>
              </div>

              <Button onClick={handleCalculate} className="w-full" disabled={(!gpa && !isGolden) || loading}>
                <Calculator className="w-4 h-4 mr-2" />
                Calculate Package
              </Button>

              {calculatedResult && (
                <div className="p-5 rounded-xl bg-primary/[0.04] border border-primary/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Scholarship Tier</span>
                    <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 font-medium">
                      {getScholarshipName(effectiveGpa, isGolden)}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Tuition Waiver</span>
                    <span className="text-xl font-bold text-primary tabular-nums">
                      {calculatedResult.waiverPercentage}%
                    </span>
                  </div>

                  <hr className="border-border/70" />

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Standard 4-Year Package</span>
                    <span className="line-through text-muted-foreground font-mono">
                      ৳{calculatedResult.totalBeforeWaiver.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">48-Month Tuition Base</span>
                    <span className="font-mono text-foreground">
                      ৳{calculatedResult.tuitionBeforeWaiver.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Merit Waiver Discount</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
                      - ৳{calculatedResult.waiverAmount.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-primary/20">
                    <span className="font-semibold text-sm">Net Payable Package</span>
                    <span className="text-2xl font-bold text-primary font-mono tabular-nums">
                      ৳{calculatedResult.totalAfterWaiver.toLocaleString()}
                    </span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Scholarship Tiers + Official DIET Fee Groups */}
          <div className="space-y-6">
            <Card className="surface-card">
              <CardHeader>
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4 text-emerald-600" />
                  DIET Merit Scholarship Matrix
                </CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="text-center py-6">
                    <div className="animate-spin w-5 h-5 border-2 border-primary border-t-transparent rounded-full mx-auto" />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30">
                        <TableHead className="text-xs">SSC GPA / Criteria</TableHead>
                        <TableHead className="text-xs">Tier</TableHead>
                        <TableHead className="text-right text-xs">Tuition Waiver</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {scholarships.map((s) => (
                        <TableRow key={s.id}>
                          <TableCell className="font-medium font-mono text-xs">
                            {s.name.toLowerCase().includes('golden')
                              ? 'Golden A+ (5.00)'
                              : s.min_gpa === s.max_gpa
                              ? Number(s.min_gpa).toFixed(2)
                              : `${Number(s.min_gpa).toFixed(2)} – ${Number(s.max_gpa).toFixed(2)}`}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{s.name_bn || s.name}</TableCell>
                          <TableCell className="text-right">
                            <Badge variant="outline" className="font-mono text-xs bg-primary/[0.06] text-primary border-primary/20">
                              {s.waiver_percentage}%
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card className="surface-card">
              <CardHeader>
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <Percent className="w-4 h-4 text-primary" />
                  Official Course Fee Structures
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-4 rounded-xl bg-primary/[0.04] border border-primary/20">
                  <h4 className="font-semibold text-sm mb-2.5">Group A — Civil, Electrical & Computer Science</h4>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                    <div className="flex justify-between"><span className="text-muted-foreground">Admission Fee:</span><span className="font-mono">৳{Number(groupAStruct.admission_fee).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Lab, Lib & Dev:</span><span className="font-mono">৳{Number(groupAStruct.lab_dev_fee).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Semester (×8):</span><span className="font-mono">৳{Number(groupAStruct.semester_fee).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Monthly (×48):</span><span className="font-mono">৳{Number(groupAStruct.monthly_fee).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Skill Practice:</span><span className="font-mono">৳{Number(groupAStruct.special_course_total ?? 20000).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Board Reg:</span><span className="font-mono">৳{Number(groupAStruct.board_registration_fee ?? 2000).toLocaleString()}</span></div>
                  </div>
                  <p className="text-right font-semibold text-sm mt-3 pt-2 border-t border-primary/15 text-primary font-mono">
                    Total Package: ৳{Number(groupAStruct.total_package).toLocaleString()}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-muted/40 border border-border/80">
                  <h4 className="font-semibold text-sm mb-2.5">Group B — Textile, Mechanical & Automobile</h4>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                    <div className="flex justify-between"><span className="text-muted-foreground">Admission Fee:</span><span className="font-mono">৳{Number(groupBStruct.admission_fee).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Lab, Lib & Dev:</span><span className="font-mono">৳{Number(groupBStruct.lab_dev_fee).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Semester (×8):</span><span className="font-mono">৳{Number(groupBStruct.semester_fee).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Monthly (×48):</span><span className="font-mono">৳{Number(groupBStruct.monthly_fee).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Skill Practice:</span><span className="font-mono">৳{Number(groupBStruct.special_course_total ?? 20000).toLocaleString()}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Board Reg:</span><span className="font-mono">৳{Number(groupBStruct.board_registration_fee ?? 2000).toLocaleString()}</span></div>
                  </div>
                  <p className="text-right font-semibold text-sm mt-3 pt-2 border-t border-border/70 text-foreground font-mono">
                    Total Package: ৳{Number(groupBStruct.total_package).toLocaleString()}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default ScholarshipCalculator;

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Award, Calculator, ArrowLeft, Percent, BadgeCheck } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useScholarships } from "@/hooks/useScholarships";
import TechnologySelector from "@/components/TechnologySelector";
import { useTechnologies } from "@/hooks/useTechnologies";
import { normalizeTechnologyCode } from "@/hooks/useSubjects";

const ScholarshipCalculator = () => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();
  const { scholarships, calculateTotalFee, getScholarshipName, loading } = useScholarships();

  const [selectedTechnology, setSelectedTechnology] = useState<string>('Computer Science and Technology');
  const [gpa, setGpa] = useState<string>('');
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

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const handleCalculate = () => {
    const gpaNum = parseFloat(gpa);
    if (isNaN(gpaNum) || gpaNum < 0 || gpaNum > 5) {
      return;
    }

    const techCode = getTechnologyCode(selectedTechnology);
    const result = calculateTotalFee(techCode, gpaNum);
    setCalculatedResult(result);
  };

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'Teacher';

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header userName={userName} onLogout={handleLogout} />

      <main className="container mx-auto px-4 py-8">
        {/* Back Button */}
        <Button 
          variant="ghost" 
          className="mb-4" 
          onClick={() => navigate('/teacher')}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>

        {/* Page Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <Award className="w-8 h-8 text-primary" />
            Scholarship & Fee Calculator
          </h1>
          <p className="text-muted-foreground mt-1">Calculate tuition fee waivers and net payable packages based on SSC GPA</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Calculator Card */}
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calculator className="w-5 h-5" />
                Calculate Package
              </CardTitle>
              <CardDescription>
                Select department and enter SSC GPA to compute applicable scholarship
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
              </div>

              <div>
                <Label>SSC GPA *</Label>
                <Input 
                  type="number"
                  step="0.01"
                  min="0"
                  max="5"
                  placeholder="e.g. 4.50"
                  value={gpa}
                  onChange={(e) => setGpa(e.target.value)}
                />
                <p className="text-xs text-muted-foreground mt-1">Enter GPA between 0.00 and 5.00</p>
              </div>

              <Button onClick={handleCalculate} className="w-full gradient-primary" disabled={!gpa || loading}>
                <Calculator className="w-4 h-4 mr-2" />
                Calculate Package
              </Button>

              {/* Result */}
              {calculatedResult && (
                <div className="mt-6 p-6 rounded-xl bg-primary/5 border border-primary/20 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Scholarship Tier:</span>
                    <Badge variant="default" className="text-base px-3 py-1">
                      {getScholarshipName(parseFloat(gpa))}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Tuition Waiver:</span>
                    <span className="text-2xl font-bold text-primary">
                      {calculatedResult.waiverPercentage}%
                    </span>
                  </div>

                  <hr className="border-primary/20" />

                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Total Standard Package:</span>
                    <span className="line-through text-muted-foreground font-mono">
                      ৳{calculatedResult.totalBeforeWaiver.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Waiver Discount:</span>
                    <span className="text-emerald-600 font-semibold font-mono">
                      - ৳{calculatedResult.waiverAmount.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between bg-primary/10 -mx-6 px-6 py-3 rounded-b-xl">
                    <span className="font-bold text-lg">Net Payable Amount:</span>
                    <span className="text-3xl font-bold text-primary font-mono">
                      ৳{calculatedResult.totalAfterWaiver.toLocaleString()}
                    </span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Scholarship Tiers */}
          <div className="space-y-6">
            {/* Scholarship Rules */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BadgeCheck className="w-5 h-5 text-emerald-600" />
                  Scholarship Policy Matrix
                </CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="text-center py-4">
                    <div className="animate-spin w-6 h-6 border-4 border-primary border-t-transparent rounded-full mx-auto"></div>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>SSC GPA Range</TableHead>
                        <TableHead>Scholarship Tier</TableHead>
                        <TableHead className="text-right">Waiver</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {scholarships.map((s) => (
                        <TableRow key={s.id}>
                          <TableCell className="font-medium font-mono">
                            {s.min_gpa === s.max_gpa 
                              ? s.min_gpa.toFixed(2) 
                              : `${s.min_gpa.toFixed(2)} - ${s.max_gpa.toFixed(2)}`}
                          </TableCell>
                          <TableCell>{s.name_bn || s.name}</TableCell>
                          <TableCell className="text-right">
                            <Badge variant={s.waiver_percentage >= 50 ? "default" : "secondary"}>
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

            {/* Fee Structure by Group */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Percent className="w-5 h-5" />
                  Department Fee Structures
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {/* Group A */}
                  <div className="p-4 rounded-lg bg-primary/5 border border-primary/20">
                    <h4 className="font-bold mb-2">Group A (CST, ET, Civil)</h4>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Admission Fee:</span>
                        <span className="font-mono">৳6,000</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Lab & Dev:</span>
                        <span className="font-mono">৳6,000</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Semester Fee:</span>
                        <span className="font-mono">৳14,000 / sem</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Monthly Fee:</span>
                        <span className="font-mono">৳2,000</span>
                      </div>
                    </div>
                    <p className="text-right font-bold mt-2 text-primary font-mono">Total Package: ৳2,20,000</p>
                  </div>

                  {/* Group B */}
                  <div className="p-4 rounded-lg bg-secondary/5 border border-secondary/20">
                    <h4 className="font-bold mb-2">Group B (AT, MT, TT)</h4>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Admission Fee:</span>
                        <span className="font-mono">৳6,000</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Lab & Dev:</span>
                        <span className="font-mono">৳6,000</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Semester Fee:</span>
                        <span className="font-mono">৳12,700 / sem</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Monthly Fee:</span>
                        <span className="font-mono">৳1,800</span>
                      </div>
                    </div>
                    <p className="text-right font-bold mt-2 text-secondary font-mono">Total Package: ৳2,00,000</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
};

export default ScholarshipCalculator;
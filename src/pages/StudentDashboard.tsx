import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, GraduationCap, TrendingUp, Calendar, CreditCard, AlertTriangle, ChevronRight, Eye, Lock, ShieldAlert } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import StatCard from "@/components/StatCard";
import SubjectCard from "@/components/SubjectCard";
import GradeDisplay from "@/components/GradeDisplay";
import AttendanceIndicator from "@/components/AttendanceIndicator";
import MarksTable from "@/components/MarksTable";
import StudentRoutineView from "@/components/StudentRoutineView";
import PaymentProgressBar from "@/components/PaymentProgressBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useSubjects } from "@/hooks/useSubjects";
import { useStudentMarks } from "@/hooks/useStudentMarks";
import { useStudentAttendanceStats } from "@/hooks/useStudentAttendanceStats";
import { useStudentFees } from "@/hooks/useFees";
import { cn } from "@/lib/utils";

const StudentDashboard = () => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, studentDetails, loading: profileLoading } = useProfile();
  const [activeTab, setActiveTab] = useState("overview");
  
  const studentTechnology = studentDetails?.technology || '85';
  const studentSemester = studentDetails?.semester || 1;
  const studentId = studentDetails?.id || 'std-1';
  
  const { subjects, loading: subjectsLoading } = useSubjects(studentSemester, studentTechnology);
  const { marks, loading: marksLoading, getTotalMarks, getAveragePercentage, getMarkBySubjectId } = useStudentMarks(studentId, studentSemester);
  const { stats: attendanceStats, loading: attendanceLoading, getOverallAttendance } = useStudentAttendanceStats(studentId);
  const { studentFees, loading: feesLoading, getTotalDue, getTotalPaid } = useStudentFees(studentId);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const studentInfo = {
    name: profile?.full_name || "Arif Hossain",
    roll: studentDetails?.roll_number || "612001",
    registration: studentDetails?.registration_number || "150208901",
    semester: studentSemester,
    technology: studentTechnology === '85' ? 'Computer Science & Technology (CST)' : studentTechnology,
    batch: studentDetails?.batch || "2025-26"
  };

  const overallAttendance = getOverallAttendance() || 85;
  const averagePercentage = getAveragePercentage() || 78;
  const totalDue = getTotalDue();
  const totalPaid = getTotalPaid() || 24000;
  const totalAmount = studentFees.reduce((s, sf) => s + sf.amount_due, 0) || 24000;
  const hasDue = totalDue > 0;

  // Check if any fee has missed deadline (Red Mark logic)
  const hasOverdueFees = useMemo(() => {
    return studentFees.some(sf => {
      if (sf.status === 'paid') return false;
      if (!sf.due_date) return false;
      return new Date(sf.due_date) < new Date();
    });
  }, [studentFees]);

  const isRestricted = hasOverdueFees;

  // BTEB Grading Formula GPA
  const calculateGPA = (percentage: number) => {
    if (percentage >= 80) return 4.0;
    if (percentage >= 75) return 3.75;
    if (percentage >= 70) return 3.5;
    if (percentage >= 65) return 3.25;
    if (percentage >= 60) return 3.0;
    if (percentage >= 55) return 2.75;
    if (percentage >= 50) return 2.5;
    if (percentage >= 40) return 2.0;
    return 0.0;
  };

  const gpa = calculateGPA(averagePercentage);

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  const getSubjectAttendance = (subjectId: string) => {
    const stat = attendanceStats.find(s => s.subjectId === subjectId);
    return stat?.percentage || 90;
  };

  return (
    <div className="min-h-screen bg-background">
      <Sidebar userRole="student" userName={studentInfo.name} onLogout={handleLogout} />
      
      <div className="ml-[260px] transition-all duration-300">
        <main className="container mx-auto px-6 py-8">
          {/* Student Profile Banner */}
          <div className="glass-card p-6 mb-8 rounded-2xl border border-border/60 shadow-sm">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl gradient-primary flex items-center justify-center shadow-md">
                  <GraduationCap className="w-8 h-8 text-primary-foreground" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-foreground">{studentInfo.name}</h1>
                  <p className="text-muted-foreground font-medium text-sm">{studentInfo.technology}</p>
                  <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-muted-foreground font-mono">
                    <span>Roll: {studentInfo.roll}</span>
                    <span>•</span>
                    <span>Reg: {studentInfo.registration}</span>
                    <span>•</span>
                    <span>Semester: {studentInfo.semester}</span>
                    {studentInfo.batch !== "N/A" && (
                      <>
                        <span>•</span>
                        <span>Batch: {studentInfo.batch}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-6 bg-muted/30 p-3 rounded-xl border border-border/40">
                <GradeDisplay percentage={gpa * 25} size="lg" />
                <div className="text-center">
                  <p className="text-xs text-muted-foreground mb-0.5">Overall GPA</p>
                  <p className="text-3xl font-extrabold text-primary">{gpa.toFixed(2)}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Red Mark Alert - Overdue Fees */}
          {hasOverdueFees && (
            <div className="mb-6 p-4 rounded-xl bg-destructive/10 border-2 border-destructive/30 flex items-center justify-between animate-fade-in">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <ShieldAlert className="w-8 h-8 text-destructive" />
                  <span className="absolute -top-1 -right-1 w-3 h-3 bg-destructive rounded-full animate-pulse" />
                </div>
                <div>
                  <p className="font-bold text-destructive text-base">🔴 Red Mark Alert — Overdue Semester Fees!</p>
                  <p className="text-xs text-destructive/80 mt-0.5">
                    Results and assessment marks viewing is restricted due to overdue fees. Total Due: ৳{totalDue.toLocaleString()}
                  </p>
                </div>
              </div>
              <Button variant="destructive" size="sm" onClick={() => setActiveTab("fees")}>
                Pay Fees
              </Button>
            </div>
          )}

          {/* Due Alert (non-overdue) */}
          {hasDue && !hasOverdueFees && (
            <div className="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-500" />
                <div>
                  <p className="font-medium text-amber-600 dark:text-amber-400 text-sm">Outstanding Fees Pending</p>
                  <p className="text-xs text-muted-foreground">Total Due: ৳{totalDue.toLocaleString()}</p>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => setActiveTab("fees")}>
                View Breakdown
              </Button>
            </div>
          )}

          {/* Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <StatCard 
              title="Attendance Rate" 
              value={`${overallAttendance}%`} 
              icon={Calendar} 
              color={overallAttendance >= 80 ? "success" : overallAttendance >= 60 ? "warning" : "destructive"} 
            />
            <StatCard 
              title="Total Subjects" 
              value={subjects.length.toString()} 
              icon={BookOpen} 
              color="primary" 
            />
            <StatCard 
              title="Average Marks" 
              value={`${averagePercentage}%`} 
              icon={TrendingUp} 
              color={averagePercentage >= 60 ? "success" : averagePercentage >= 40 ? "warning" : "destructive"} 
            />
            <StatCard 
              title="Fee Status" 
              value={hasDue ? `৳${totalDue.toLocaleString()} Due` : 'Clear'} 
              icon={CreditCard} 
              color={hasDue ? "warning" : "success"} 
            />
          </div>

          {/* Tabs for different sections */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
            <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-grid">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="routine">Routine</TabsTrigger>
              <TabsTrigger value="marks">Marks</TabsTrigger>
              <TabsTrigger value="attendance">Attendance</TabsTrigger>
              <TabsTrigger value="fees">Fees</TabsTrigger>
            </TabsList>

            {/* Overview Tab */}
            <TabsContent value="overview" className="space-y-6">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-foreground">Registered Subjects ({subjects.length})</h2>
                </div>
                {subjectsLoading ? (
                  <div className="text-center py-8">
                    <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
                  </div>
                ) : subjects.length === 0 ? (
                  <div className="text-center py-8 glass-card rounded-2xl">
                    <p className="text-muted-foreground text-sm">No registered subjects found for this semester.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {subjects.map((subject) => {
                      const subjectMark = getMarkBySubjectId(subject.id);
                      const subjectAttendance = getSubjectAttendance(subject.id);
                      
                      return (
                        <SubjectCard
                          key={subject.id}
                          subject={{
                            code: subject.code,
                            nameEn: subject.name,
                            nameBn: subject.name,
                            credit: `${subject.credit_theory}-${subject.credit_practical}-${subject.credit_total}`,
                            semester: subject.semester,
                            type: subject.subject_type
                          }}
                          attendancePercentage={subjectAttendance}
                          totalMarks={subjectMark?.grandTotal || 0}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* Routine Tab */}
            <TabsContent value="routine">
              <StudentRoutineView 
                technology={studentTechnology}
                semester={studentSemester}
                batch={studentInfo.batch}
              />
            </TabsContent>

            {/* Marks Tab */}
            <TabsContent value="marks" className="space-y-6">
              {isRestricted ? (
                <Card className="glass-card border-destructive/20 rounded-2xl">
                  <CardContent className="py-12 text-center">
                    <Lock className="w-16 h-16 text-destructive/50 mx-auto mb-4" />
                    <h3 className="text-xl font-bold text-destructive mb-2">Access Restricted</h3>
                    <p className="text-muted-foreground max-w-md mx-auto text-sm">
                      Marks access is temporarily locked due to unpaid dues. Please clear your outstanding balance to unlock full grade sheets.
                    </p>
                    <Button variant="destructive" className="mt-4" onClick={() => setActiveTab("fees")}>
                      Pay Outstanding Fees
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <>
                  <h2 className="text-base font-semibold text-foreground">Continuous Assessment Marks</h2>
                  {marksLoading ? (
                    <div className="text-center py-8">
                      <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
                    </div>
                  ) : marks.length === 0 ? (
                    <div className="text-center py-8 glass-card rounded-2xl">
                      <p className="text-muted-foreground text-sm">Marks evaluation in progress. Check back soon.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {marks.map((mark) => (
                        <MarksTable
                          key={mark.subjectId}
                          subjectName={`${mark.subjectName} (${mark.subjectCode})`}
                          tcMarks={{
                            midterm: mark.tcMidterm,
                            classTest: mark.tcClassTest,
                            quiz: mark.tcQuiz,
                            assignment: mark.tcAssignment,
                            attendance: mark.tcAttendance
                          }}
                          pcMarks={{
                            job: mark.pcJob,
                            report: mark.pcReport,
                            oral: mark.pcOral,
                            homework: mark.pcHomework,
                            attendance: mark.pcAttendance,
                            behavior: mark.pcBehavior
                          }}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </TabsContent>

            {/* Attendance Tab */}
            <TabsContent value="attendance" className="space-y-6">
              <h2 className="text-base font-semibold text-foreground">Subject-wise Class Attendance</h2>
              {attendanceLoading ? (
                <div className="text-center py-8">
                  <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
                </div>
              ) : attendanceStats.length === 0 ? (
                <div className="text-center py-8 glass-card rounded-2xl">
                  <p className="text-muted-foreground text-sm">No attendance records logged yet.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {attendanceStats.map((stat) => (
                    <Card key={stat.subjectId} className="glass-card rounded-2xl">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium">{stat.subjectName}</CardTitle>
                        <CardDescription className="text-xs font-mono">{stat.subjectCode}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <AttendanceIndicator percentage={stat.percentage} size="lg" showLabel />
                        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Total Classes:</span>
                            <span className="font-medium">{stat.totalClasses}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-emerald-500 font-medium">Present:</span>
                            <span className="font-medium">{stat.present}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-destructive font-medium">Absent:</span>
                            <span className="font-medium">{stat.absent}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-amber-500 font-medium">Late:</span>
                            <span className="font-medium">{stat.late}</span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* Fees Tab */}
            <TabsContent value="fees" className="space-y-6">
              {totalAmount > 0 && (
                <Card className="glass-card border-primary/20 rounded-2xl">
                  <CardContent className="pt-6">
                    <PaymentProgressBar
                      totalDue={totalAmount}
                      totalPaid={totalPaid}
                      deadline={studentFees.find(sf => sf.due_date && sf.status !== 'paid')?.due_date}
                    />
                  </CardContent>
                </Card>
              )}

              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-foreground">Tuition & Semester Invoices</h2>
                <div className="flex gap-4">
                  <div className="text-center px-4 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                    <p className="text-xs text-muted-foreground">Total Paid</p>
                    <p className="font-bold text-emerald-600 dark:text-emerald-400">৳{totalPaid.toLocaleString()}</p>
                  </div>
                  <div className="text-center px-4 py-2 rounded-xl bg-destructive/10 border border-destructive/20">
                    <p className="text-xs text-muted-foreground">Balance Due</p>
                    <p className="font-bold text-destructive">৳{totalDue.toLocaleString()}</p>
                  </div>
                </div>
              </div>

              {feesLoading ? (
                <div className="text-center py-8">
                  <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
                </div>
              ) : studentFees.length === 0 ? (
                <div className="text-center py-8 glass-card rounded-2xl">
                  <p className="text-muted-foreground text-sm">No fee invoices recorded for this academic period.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {studentFees.map((sf) => (
                    <Card key={sf.id} className="glass-card rounded-2xl">
                      <CardContent className="p-5">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-semibold text-sm">{sf.fee?.description || sf.fee?.fee_type}</h3>
                            <p className="text-xs text-muted-foreground capitalize mt-0.5">
                              {sf.fee?.fee_type || 'Tuition'} Fee
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-base">৳{sf.amount_due.toLocaleString()}</p>
                            <Badge 
                              variant={sf.status === 'paid' ? 'default' : sf.status === 'partial' ? 'secondary' : 'destructive'}
                              className={cn(
                                "text-xs mt-1",
                                sf.status === 'paid' && "bg-emerald-600 hover:bg-emerald-700",
                                sf.status === 'partial' && "bg-amber-500 hover:bg-amber-600",
                                sf.status === 'overdue' && "bg-destructive hover:bg-destructive/90"
                              )}
                            >
                              {sf.status === 'paid' ? 'Paid' : 
                               sf.status === 'partial' ? 'Partial' : 
                               sf.status === 'overdue' ? 'Overdue' : 'Pending'}
                            </Badge>
                          </div>
                        </div>
                        {sf.status !== 'paid' && (
                          <div className="mt-3 pt-3 border-t border-border/60 flex justify-between items-center text-xs">
                            <span className="text-muted-foreground">
                              Paid: ৳{sf.amount_paid.toLocaleString()} / Remaining: ৳{(sf.amount_due - sf.amount_paid).toLocaleString()}
                            </span>
                            {sf.due_date && (
                              <span className="text-destructive font-medium">
                                Deadline: {new Date(sf.due_date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
                              </span>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </div>
  );
};

export default StudentDashboard;

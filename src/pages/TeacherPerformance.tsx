import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { TrendingUp, Clock, Users, Award, BarChart3, ArrowLeft, CheckCircle, XCircle, LogIn, LogOut } from "lucide-react";
import Header from "@/components/Header";
import PerformanceChart from "@/components/PerformanceChart";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useTeacherPerformance } from "@/hooks/useTeacherPerformance";
import { useTeacherAttendance } from "@/hooks/useTeacherAttendance";
import { useRoutines } from "@/hooks/useRoutines";
import { useTechnologies } from "@/hooks/useTechnologies";

const TeacherPerformance = () => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, teacherDetails, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();
  
  const teacherId = teacherDetails?.id;
  
  const { performance, history, loading: perfLoading, getGrade } = useTeacherPerformance(teacherId);
  const { todayRecords, checkIn, checkOut, isWithinClassTime, getTodayRecord } = useTeacherAttendance(teacherId);
  const { routines, getDayName, formatTime, loading: routinesLoading } = useRoutines();

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'Teacher';

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  // Get today's routines for this teacher
  const todayDay = new Date().getDay();
  const todayRoutines = routines.filter(r => 
    r.day_of_week === todayDay && r.teacher_id === teacherId
  ).sort((a, b) => a.start_time.localeCompare(b.start_time));

  const overallGrade = performance ? getGrade(performance.overallScore) : null;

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
            <TrendingUp className="w-8 h-8 text-primary" />
            Faculty Performance Dashboard
          </h1>
          <p className="text-muted-foreground mt-1">Review teaching evaluations, student engagement, and attendance metrics</p>
        </div>

        <Tabs defaultValue="overview" className="space-y-6">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="attendance">Class Attendance</TabsTrigger>
            <TabsTrigger value="history">Historical Analytics</TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-6">
            {/* Overall Score Card */}
            <Card className="glass-card">
              <CardContent className="p-8">
                <div className="flex flex-col md:flex-row items-center justify-between gap-6">
                  <div className="text-center md:text-left">
                    <h2 className="text-2xl font-bold mb-2">Overall Performance Score</h2>
                    <p className="text-muted-foreground">
                      Calculated from student evaluation results, class attendance, and punctuality
                    </p>
                  </div>
                  
                  {perfLoading ? (
                    <div className="animate-spin w-12 h-12 border-4 border-primary border-t-transparent rounded-full"></div>
                  ) : performance ? (
                    <div className="text-center">
                      <div className="relative w-32 h-32">
                        <svg className="w-32 h-32 transform -rotate-90">
                          <circle
                            cx="64"
                            cy="64"
                            r="56"
                            stroke="currentColor"
                            strokeWidth="8"
                            fill="none"
                            className="text-muted"
                          />
                          <circle
                            cx="64"
                            cy="64"
                            r="56"
                            stroke="currentColor"
                            strokeWidth="8"
                            fill="none"
                            strokeDasharray={`${(performance.overallScore / 100) * 352} 352`}
                            className={overallGrade?.color || 'text-primary'}
                          />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-3xl font-bold">{performance.overallScore}</span>
                          <span className="text-sm text-muted-foreground">/ 100</span>
                        </div>
                      </div>
                      <Badge className={`mt-2 ${overallGrade?.color}`} variant="outline">
                        {overallGrade?.grade} - {overallGrade?.label}
                      </Badge>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No evaluation records available</p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Metrics Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Student Performance */}
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Award className="w-5 h-5 text-primary" />
                    Student Results
                  </CardTitle>
                  <CardDescription>Average student marks in assigned subjects</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold text-primary mb-2">
                    {performance?.avgStudentMarks || 0}%
                  </div>
                  <Progress value={performance?.studentPerformanceScore || 0} className="h-2" />
                  <p className="text-sm text-muted-foreground mt-2">
                    Score: {performance?.studentPerformanceScore || 0}/100 (40% Weight)
                  </p>
                </CardContent>
              </Card>

              {/* Student Attendance */}
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Users className="w-5 h-5 text-success" />
                    Student Attendance
                  </CardTitle>
                  <CardDescription>Average attendance in conducted classes</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold text-success mb-2">
                    {performance?.avgStudentAttendance || 0}%
                  </div>
                  <Progress value={performance?.studentAttendanceScore || 0} className="h-2 bg-muted [&>div]:bg-success" />
                  <p className="text-sm text-muted-foreground mt-2">
                    Score: {performance?.studentAttendanceScore || 0}/100 (30% Weight)
                  </p>
                </CardContent>
              </Card>

              {/* Punctuality */}
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Clock className="w-5 h-5 text-warning" />
                    Punctuality
                  </CardTitle>
                  <CardDescription>Timely class arrival and departure</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold text-warning mb-2">
                    {performance?.avgPunctuality >= 0 ? '+' : ''}{performance?.avgPunctuality || 0} mins
                  </div>
                  <Progress value={performance?.punctualityScore || 0} className="h-2 bg-muted [&>div]:bg-warning" />
                  <p className="text-sm text-muted-foreground mt-2">
                    Score: {performance?.punctualityScore || 0}/100 (30% Weight)
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Class Stats */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5" />
                  Class Metrics
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
                  <div>
                    <p className="text-3xl font-bold text-primary">{performance?.totalClasses || 0}</p>
                    <p className="text-sm text-muted-foreground">Total Scheduled</p>
                  </div>
                  <div>
                    <p className="text-3xl font-bold text-success">{performance?.classesTaken || 0}</p>
                    <p className="text-sm text-muted-foreground">Conducted</p>
                  </div>
                  <div>
                    <p className="text-3xl font-bold text-warning">
                      {performance?.totalClasses ? Math.round((performance.classesTaken / performance.totalClasses) * 100) : 0}%
                    </p>
                    <p className="text-sm text-muted-foreground">Completion Rate</p>
                  </div>
                  <div>
                    <p className="text-3xl font-bold">{todayRoutines.length}</p>
                    <p className="text-sm text-muted-foreground">Today's Classes</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Attendance Tab - Check-in/out */}
          <TabsContent value="attendance" className="space-y-6">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="w-5 h-5" />
                  Today's Schedule & Attendance ({getDayName(todayDay)})
                </CardTitle>
                <CardDescription>
                  Check-in window opens 15 minutes before scheduled start time
                </CardDescription>
              </CardHeader>
              <CardContent>
                {routinesLoading ? (
                  <div className="text-center py-8">
                    <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto"></div>
                  </div>
                ) : todayRoutines.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    No classes scheduled for today
                  </div>
                ) : (
                  <div className="space-y-4">
                    {todayRoutines.map((routine) => {
                      const record = getTodayRecord(routine.id);
                      const canCheckIn = isWithinClassTime(routine.start_time, routine.end_time);
                      const isCheckedIn = record?.status === 'checked_in';
                      const isCheckedOut = record?.status === 'checked_out';

                      return (
                        <div key={routine.id} className="flex items-center justify-between p-4 rounded-xl bg-muted/50">
                          <div className="flex items-center gap-4">
                            <div className="text-center min-w-[80px]">
                              <p className="text-lg font-bold text-primary">{formatTime(routine.start_time)}</p>
                              <p className="text-xs text-muted-foreground">{formatTime(routine.end_time)}</p>
                            </div>
                            <div>
                              <p className="font-semibold">{routine.subject?.name || routine.subject?.name_bn}</p>
                              <p className="text-sm text-muted-foreground">{routine.subject?.code}</p>
                              {routine.room_number && (
                                <p className="text-xs text-muted-foreground">Room: {routine.room_number}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            {isCheckedOut ? (
                              <Badge variant="default" className="bg-success">
                                <CheckCircle className="w-4 h-4 mr-1" />
                                Completed
                              </Badge>
                            ) : isCheckedIn ? (
                              <Button 
                                variant="destructive" 
                                size="sm"
                                onClick={() => record && checkOut(record.id)}
                              >
                                <LogOut className="w-4 h-4 mr-1" />
                                Check-out
                              </Button>
                            ) : canCheckIn ? (
                              <Button 
                                className="gradient-primary" 
                                size="sm"
                                onClick={() => checkIn(routine.id, routine.start_time, routine.end_time)}
                              >
                                <LogIn className="w-4 h-4 mr-1" />
                                Check-in
                              </Button>
                            ) : (
                              <Badge variant="secondary">
                                <XCircle className="w-4 h-4 mr-1" />
                                Outside Window
                              </Badge>
                            )}

                            {record?.punctuality_score !== undefined && record.punctuality_score !== 0 && (
                              <Badge variant={record.punctuality_score >= 0 ? "outline" : "destructive"}>
                                {record.punctuality_score >= 0 ? '+' : ''}{record.punctuality_score} mins
                              </Badge>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* History Tab */}
          <TabsContent value="history">
            <PerformanceChart history={history} loading={perfLoading} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

export default TeacherPerformance;

import { useMemo } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, BarChart, Bar, Legend } from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { format, parseISO } from "date-fns";

interface PerformanceRecord {
  id: string;
  teacher_id: string;
  period_type: 'daily' | 'weekly' | 'monthly';
  period_start: string;
  period_end: string;
  student_performance_score: number;
  student_attendance_score: number;
  punctuality_score: number;
  overall_score: number;
  total_classes: number;
  classes_taken: number;
}

interface PerformanceChartProps {
  history: PerformanceRecord[];
  loading?: boolean;
}

const PerformanceChart = ({ history, loading }: PerformanceChartProps) => {
  const chartData = useMemo(() => {
    if (!history || history.length === 0) return [];

    // Sort by period_start date
    const sortedHistory = [...history].sort((a, b) => 
      new Date(a.period_start).getTime() - new Date(b.period_start).getTime()
    );

    return sortedHistory.map(record => ({
      date: format(parseISO(record.period_start), 'dd MMM'),
      fullDate: record.period_start,
      overall: record.overall_score || 0,
      studentPerformance: record.student_performance_score || 0,
      studentAttendance: record.student_attendance_score || 0,
      punctuality: record.punctuality_score || 0,
      classesCompleted: record.classes_taken || 0,
      totalClasses: record.total_classes || 0,
      periodType: record.period_type
    }));
  }, [history]);

  // Calculate trend
  const trend = useMemo(() => {
    if (chartData.length < 2) return { value: '0', isPositive: true };
    
    const recent = chartData[chartData.length - 1]?.overall || 0;
    const previous = chartData[chartData.length - 2]?.overall || 0;
    const diff = recent - previous;
    
    return {
      value: Math.abs(diff).toFixed(1),
      isPositive: diff >= 0
    };
  }, [chartData]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Card className="glass-card">
          <CardContent className="py-12">
            <div className="flex items-center justify-center">
              <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (chartData.length === 0) {
    return (
      <Card className="glass-card">
        <CardHeader>
          <CardTitle>Performance Trends</CardTitle>
          <CardDescription>Evaluation history and progress over time</CardDescription>
        </CardHeader>
        <CardContent className="py-12">
          <p className="text-center text-muted-foreground">
            Insufficient data. Trend charts will populate as classes and evaluations are completed.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Overall Score Trend */}
      <Card className="glass-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Overall Score Trend</CardTitle>
              <CardDescription>Overall performance score progression</CardDescription>
            </div>
            {chartData.length >= 2 && (
              <div className={`text-sm font-medium ${trend.isPositive ? 'text-success' : 'text-destructive'}`}>
                {trend.isPositive ? '↑' : '↓'} {trend.value} points
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="overallGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis 
                  dataKey="date" 
                  tick={{ fontSize: 12 }} 
                  className="text-muted-foreground"
                />
                <YAxis 
                  domain={[0, 100]} 
                  tick={{ fontSize: 12 }} 
                  className="text-muted-foreground"
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px'
                  }}
                  labelStyle={{ color: 'hsl(var(--foreground))' }}
                />
                <Area
                  type="monotone"
                  dataKey="overall"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  fill="url(#overallGradient)"
                  name="Overall Score"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Metrics Breakdown */}
      <Card className="glass-card">
        <CardHeader>
          <CardTitle>Metric Analytics</CardTitle>
          <CardDescription>Comparative breakdown of individual KPI metrics</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis 
                  dataKey="date" 
                  tick={{ fontSize: 12 }} 
                  className="text-muted-foreground"
                />
                <YAxis 
                  domain={[0, 100]} 
                  tick={{ fontSize: 12 }} 
                  className="text-muted-foreground"
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px'
                  }}
                  labelStyle={{ color: 'hsl(var(--foreground))' }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="studentPerformance"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                  name="Student Performance"
                />
                <Line
                  type="monotone"
                  dataKey="studentAttendance"
                  stroke="hsl(var(--success))"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                  name="Student Attendance"
                />
                <Line
                  type="monotone"
                  dataKey="punctuality"
                  stroke="hsl(var(--warning))"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                  name="Punctuality"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Classes Completed Chart */}
      <Card className="glass-card">
        <CardHeader>
          <CardTitle>Classes Completion Rate</CardTitle>
          <CardDescription>Scheduled classes versus conducted classes</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis 
                  dataKey="date" 
                  tick={{ fontSize: 12 }} 
                  className="text-muted-foreground"
                />
                <YAxis 
                  tick={{ fontSize: 12 }} 
                  className="text-muted-foreground"
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px'
                  }}
                  labelStyle={{ color: 'hsl(var(--foreground))' }}
                />
                <Legend />
                <Bar 
                  dataKey="totalClasses" 
                  fill="hsl(var(--muted-foreground))" 
                  name="Total Scheduled"
                  opacity={0.5}
                />
                <Bar 
                  dataKey="classesCompleted" 
                  fill="hsl(var(--success))" 
                  name="Classes Conducted"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default PerformanceChart;

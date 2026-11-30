import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useRoutines } from '@/hooks/useRoutines';
import { Clock, MapPin, User, Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StudentRoutineViewProps {
  technology: string;
  semester: number;
  batch?: string;
}

const StudentRoutineView = ({ technology, semester, batch }: StudentRoutineViewProps) => {
  const { routines, loading, getDayName, formatTime } = useRoutines(technology, semester, batch);
  const [selectedDay, setSelectedDay] = useState<string>('today');

  const todayIndex = new Date().getDay();

  // Get current time in HH:mm format
  const currentTime = useMemo(() => {
    const now = new Date();
    return `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
  }, []);

  // Filter routines by day
  const getRoutinesForDay = (dayIndex: number) => {
    return routines
      .filter(r => r.day_of_week === dayIndex)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  };

  const todayRoutines = getRoutinesForDay(todayIndex);

  // Check if a routine is ongoing
  const isOngoing = (startTime: string, endTime: string) => {
    return currentTime >= startTime && currentTime <= endTime;
  };

  // Check if a routine is upcoming today
  const isUpcomingToday = (startTime: string) => {
    return currentTime < startTime;
  };

  const weekDays = [0, 1, 2, 3, 4, 5, 6]; // Sun-Sat

  const ClassCard = ({ routine, showDay = false }: { routine: any; showDay?: boolean }) => {
    const isCurrent = routine.day_of_week === todayIndex && isOngoing(routine.start_time, routine.end_time);
    const isUpcoming = routine.day_of_week === todayIndex && isUpcomingToday(routine.start_time);

    return (
      <div 
        className={cn(
          "p-4 rounded-xl border transition-all duration-200",
          isCurrent && "bg-primary/5 border-primary shadow-md ring-1 ring-primary/20",
          !isCurrent && "bg-card hover:bg-muted/50 border-border/50"
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              {showDay && (
                <Badge variant="outline" className="text-xs">
                  {getDayName(routine.day_of_week)}
                </Badge>
              )}
              {isCurrent && (
                <Badge className="bg-primary animate-pulse text-xs">
                  Ongoing
                </Badge>
              )}
              {isUpcoming && !isCurrent && (
                <Badge variant="secondary" className="text-xs">
                  Upcoming
                </Badge>
              )}
            </div>
            <h4 className="font-semibold text-foreground">
              {routine.subject?.name || routine.subject?.name_bn}
            </h4>
            <p className="text-sm text-muted-foreground">{routine.subject?.code}</p>
          </div>
          
          <div className="text-right">
            <div className="flex items-center gap-1 text-primary font-medium">
              <Clock className="w-4 h-4" />
              <span>{formatTime(routine.start_time)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Until {formatTime(routine.end_time)}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
          {routine.room_number && (
            <div className="flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              <span>Room: {routine.room_number}</span>
            </div>
          )}
          {routine.teacher?.profile?.full_name && (
            <div className="flex items-center gap-1">
              <User className="w-3 h-3" />
              <span>{routine.teacher.profile.full_name}</span>
            </div>
          )}
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <Card className="glass-card">
        <CardContent className="py-8">
          <div className="flex items-center justify-center">
            <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="w-5 h-5 text-primary" />
          Class Routine & Schedule
        </CardTitle>
        <CardDescription>
          Semester {semester} • Batch: {batch || 'All'} • {technology}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs value={selectedDay} onValueChange={setSelectedDay}>
          <TabsList className="grid w-full grid-cols-4 lg:grid-cols-8 mb-4">
            <TabsTrigger value="today" className="text-xs">
              Today
            </TabsTrigger>
            {weekDays.filter(d => d !== 5).map(dayIndex => ( // Exclude Friday (5)
              <TabsTrigger 
                key={dayIndex} 
                value={dayIndex.toString()}
                className={cn(
                  "text-xs",
                  dayIndex === todayIndex && "bg-primary/10"
                )}
              >
                {getDayName(dayIndex).slice(0, 3)}
              </TabsTrigger>
            ))}
            <TabsTrigger value="week" className="text-xs">
              Full Week
            </TabsTrigger>
          </TabsList>

          <TabsContent value="today" className="mt-0">
            {todayRoutines.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No classes scheduled for today! 🎉
              </div>
            ) : (
              <div className="space-y-3">
                {todayRoutines.map(routine => (
                  <ClassCard key={routine.id} routine={routine} />
                ))}
              </div>
            )}
          </TabsContent>

          {weekDays.filter(d => d !== 5).map(dayIndex => (
            <TabsContent key={dayIndex} value={dayIndex.toString()} className="mt-0">
              {getRoutinesForDay(dayIndex).length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  No classes scheduled for {getDayName(dayIndex)}
                </div>
              ) : (
                <div className="space-y-3">
                  {getRoutinesForDay(dayIndex).map(routine => (
                    <ClassCard key={routine.id} routine={routine} />
                  ))}
                </div>
              )}
            </TabsContent>
          ))}

          <TabsContent value="week" className="mt-0">
            <div className="space-y-4">
              {weekDays.filter(d => d !== 5).map(dayIndex => {
                const dayRoutines = getRoutinesForDay(dayIndex);
                if (dayRoutines.length === 0) return null;
                
                return (
                  <div key={dayIndex}>
                    <h4 className={cn(
                      "font-medium mb-2 flex items-center gap-2",
                      dayIndex === todayIndex && "text-primary"
                    )}>
                      {getDayName(dayIndex)}
                      {dayIndex === todayIndex && (
                        <Badge variant="outline" className="text-xs">Today</Badge>
                      )}
                      <span className="text-xs text-muted-foreground">
                        ({dayRoutines.length} classes)
                      </span>
                    </h4>
                    <div className="space-y-2 pl-4 border-l-2 border-muted">
                      {dayRoutines.map(routine => (
                        <ClassCard key={routine.id} routine={routine} showDay={false} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
};

export default StudentRoutineView;

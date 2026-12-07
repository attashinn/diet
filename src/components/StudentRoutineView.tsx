import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useRoutines, Routine } from '@/hooks/useRoutines';
import { Clock, MapPin, User, Calendar, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StudentRoutineViewProps {
  technology: string;
  semester: number;
  batch?: string;
  sectionId?: string;
  sessionId?: string;
}

const StudentRoutineView = ({
  technology,
  semester,
  batch,
  sectionId,
  sessionId,
}: StudentRoutineViewProps) => {
  const {
    routines,
    workingDays,
    loading,
    isWorkingDay,
    getHolidayForDate,
    getDayName,
    formatTime,
  } = useRoutines(technology, semester, batch, {
    sectionId,
    sessionId,
    enabled: Boolean(technology && semester),
  });
  const [selectedDay, setSelectedDay] = useState<string>('today');

  const todayIndex = new Date().getDay();
  const todayHoliday = getHolidayForDate(new Date());

  const currentTime = useMemo(() => {
    const now = new Date();
    return `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
  }, []);

  const getRoutinesForDay = (dayIndex: number) => {
    return routines
      .filter((r) => r.day_of_week === dayIndex)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  };

  const todayRoutines = getRoutinesForDay(todayIndex).filter((r) => r.status !== 'cancelled');

  const isOngoing = (startTime: string, endTime: string) => {
    const s = startTime.slice(0, 5);
    const e = endTime.slice(0, 5);
    return currentTime >= s && currentTime <= e;
  };

  const isUpcomingToday = (startTime: string) => {
    return currentTime < startTime.slice(0, 5);
  };

  const activeWeekDays = workingDays.length > 0
    ? workingDays.filter((d) => d.is_working_day || routines.some((r) => r.day_of_week === d.day_of_week)).map((d) => d.day_of_week)
    : [0, 1, 2, 3, 4, 6];

  const ClassCard = ({ routine, showDay = false }: { routine: Routine; showDay?: boolean }) => {
    const isCancelled = routine.status === 'cancelled';
    const teacherName = routine.teacher?.profile?.full_name || routine.teacher_name;
    const isCurrent =
      !isCancelled &&
      !todayHoliday &&
      isWorkingDay(todayIndex) &&
      routine.day_of_week === todayIndex &&
      isOngoing(routine.start_time, routine.end_time);
    const isUpcoming =
      !isCancelled &&
      !todayHoliday &&
      isWorkingDay(todayIndex) &&
      routine.day_of_week === todayIndex &&
      isUpcomingToday(routine.start_time);

    return (
      <div
        className={cn(
          'p-4 rounded-xl border transition-all duration-200',
          isCancelled && 'bg-destructive/5 border-destructive/20 opacity-80',
          isCurrent && 'bg-primary/5 border-primary shadow-md ring-1 ring-primary/20',
          !isCurrent && !isCancelled && 'bg-card hover:bg-muted/50 border-border/50',
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              {showDay && (
                <Badge variant="outline" className="text-xs">
                  {getDayName(routine.day_of_week)}
                </Badge>
              )}
              <Badge variant="outline" className="text-[10px] capitalize">
                {routine.class_type || 'theory'}
              </Badge>
              {routine.section && (
                <Badge variant="secondary" className="text-[10px]">
                  Section {routine.section.section_code}
                </Badge>
              )}
              {isCancelled && (
                <Badge variant="destructive" className="text-xs">
                  Cancelled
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
            <p className="text-sm text-muted-foreground font-mono">{routine.subject?.code}</p>
            {isCancelled && routine.cancellation_reason && (
              <p className="text-xs text-destructive mt-1">Reason: {routine.cancellation_reason}</p>
            )}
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
          {teacherName && (
            <div className="flex items-center gap-1">
              <User className="w-3 h-3" />
              <span>{teacherName}</span>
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
            <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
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
          Semester {semester} • Batch: {batch || 'All'} • Technology {technology}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {todayHoliday && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Holiday today: <strong>{todayHoliday.title}</strong>
            </span>
          </div>
        )}

        <Tabs value={selectedDay} onValueChange={setSelectedDay}>
          <TabsList className="flex flex-wrap h-auto gap-1 mb-4">
            <TabsTrigger value="today" className="text-xs">
              Today
            </TabsTrigger>
            {activeWeekDays.map((dayIndex) => (
              <TabsTrigger
                key={dayIndex}
                value={dayIndex.toString()}
                className={cn('text-xs', dayIndex === todayIndex && 'bg-primary/10')}
              >
                {getDayName(dayIndex).slice(0, 3)}
              </TabsTrigger>
            ))}
            <TabsTrigger value="week" className="text-xs">
              Full Week
            </TabsTrigger>
          </TabsList>

          <TabsContent value="today" className="mt-0">
            {todayHoliday ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No regular classes today ({todayHoliday.title})
              </div>
            ) : !isWorkingDay(todayIndex) ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                {getDayName(todayIndex)} is configured as a non-working day
              </div>
            ) : todayRoutines.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No classes scheduled for today
              </div>
            ) : (
              <div className="space-y-3">
                {todayRoutines.map((routine) => (
                  <ClassCard key={routine.id} routine={routine} />
                ))}
              </div>
            )}
          </TabsContent>

          {activeWeekDays.map((dayIndex) => (
            <TabsContent key={dayIndex} value={dayIndex.toString()} className="mt-0">
              {getRoutinesForDay(dayIndex).length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  No classes scheduled for {getDayName(dayIndex)}
                </div>
              ) : (
                <div className="space-y-3">
                  {getRoutinesForDay(dayIndex).map((routine) => (
                    <ClassCard key={routine.id} routine={routine} />
                  ))}
                </div>
              )}
            </TabsContent>
          ))}

          <TabsContent value="week" className="mt-0">
            {routines.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No published class routine entries available yet
              </div>
            ) : (
              <div className="space-y-4">
                {activeWeekDays.map((dayIndex) => {
                  const dayRoutines = getRoutinesForDay(dayIndex);
                  if (dayRoutines.length === 0) return null;
                  const activeDayCount = dayRoutines.filter((r) => r.status !== 'cancelled').length;

                  return (
                    <div key={dayIndex}>
                      <h4
                        className={cn(
                          'font-medium mb-2 flex items-center gap-2',
                          dayIndex === todayIndex && 'text-primary',
                        )}
                      >
                        {getDayName(dayIndex)}
                        {dayIndex === todayIndex && (
                          <Badge variant="outline" className="text-xs">
                            Today
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground">
                          ({activeDayCount} class{activeDayCount === 1 ? '' : 'es'})
                        </span>
                      </h4>
                      <div className="space-y-2 pl-4 border-l-2 border-muted">
                        {dayRoutines.map((routine) => (
                          <ClassCard key={routine.id} routine={routine} showDay={false} />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
};

export default StudentRoutineView;

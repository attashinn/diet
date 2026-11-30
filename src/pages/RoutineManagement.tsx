import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Calendar, Clock, Plus, Edit2, Trash2, Users, ArrowLeft } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useRoutines } from "@/hooks/useRoutines";
import { useSubjects, normalizeTechnologyCode } from "@/hooks/useSubjects";
import { useTeachers } from "@/hooks/useTeachers";
import TechnologySelector from "@/components/TechnologySelector";
import SemesterSelector from "@/components/SemesterSelector";
import { useTechnologies } from "@/hooks/useTechnologies";

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const RoutineManagement = () => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();
  
  const [selectedTechnology, setSelectedTechnology] = useState<string>('Computer Science and Technology');
  const [selectedSemester, setSelectedSemester] = useState<number>(1);
  const [selectedBatch, setSelectedBatch] = useState<string>('2025');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<any>(null);
  
  // Form state
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formTeacherId, setFormTeacherId] = useState('');
  const [formDayOfWeek, setFormDayOfWeek] = useState('0');
  const [formStartTime, setFormStartTime] = useState('09:00');
  const [formEndTime, setFormEndTime] = useState('10:00');
  const [formRoom, setFormRoom] = useState('');

  const getTechnologyCode = (name: string) => {
    if (!name) return '85';
    const tech = technologies.find(t => t.name === name || t.code === name || t.name_bn === name);
    return tech?.code || normalizeTechnologyCode(name) || '85';
  };

  const technologyCode = getTechnologyCode(selectedTechnology);
  
  const { routines, loading, createRoutine, updateRoutine, deleteRoutine, formatTime } = useRoutines(
    technologyCode || undefined, 
    selectedSemester, 
    selectedBatch
  );
  const { subjects } = useSubjects(selectedSemester, selectedTechnology);
  const { teachers } = useTeachers();

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const resetForm = () => {
    setFormSubjectId('');
    setFormTeacherId('');
    setFormDayOfWeek('0');
    setFormStartTime('09:00');
    setFormEndTime('10:00');
    setFormRoom('');
    setEditingRoutine(null);
  };

  const openEditDialog = (routine: any) => {
    setEditingRoutine(routine);
    setFormSubjectId(routine.subject_id);
    setFormTeacherId(routine.teacher_id || '');
    setFormDayOfWeek(routine.day_of_week.toString());
    setFormStartTime(routine.start_time);
    setFormEndTime(routine.end_time);
    setFormRoom(routine.room_number || '');
    setIsDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!formSubjectId || !formStartTime || !formEndTime) return;

    const routineData = {
      batch_id: selectedBatch,
      technology_code: technologyCode,
      semester: selectedSemester,
      subject_id: formSubjectId,
      teacher_id: formTeacherId || undefined,
      day_of_week: parseInt(formDayOfWeek),
      start_time: formStartTime,
      end_time: formEndTime,
      room_number: formRoom || undefined
    };

    if (editingRoutine) {
      await updateRoutine(editingRoutine.id, routineData);
    } else {
      await createRoutine(routineData);
    }

    setIsDialogOpen(false);
    resetForm();
  };

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this class schedule?')) {
      await deleteRoutine(id);
    }
  };

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'Teacher';

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  // Group routines by day
  const routinesByDay = DAYS_EN.map((dayName, index) => ({
    day: index,
    dayName,
    routines: routines.filter(r => r.day_of_week === index)
  }));

  const todayIndex = new Date().getDay();

  return (
    <div className="min-h-screen bg-background">
      <Header userName={userName} userRole="teacher" onLogout={handleLogout} />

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
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
              <Calendar className="w-8 h-8 text-primary" />
              Class Routine & Timetable
            </h1>
            <p className="text-muted-foreground mt-1">Design and schedule weekly department classes</p>
          </div>
          <Button onClick={() => { resetForm(); setIsDialogOpen(true); }} className="gradient-primary">
            <Plus className="w-4 h-4 mr-2" />
            Add Class Slot
          </Button>
        </div>

        {/* Filters */}
        <Card className="glass-card mb-8">
          <CardContent className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
              <SemesterSelector value={selectedSemester} onChange={setSelectedSemester} />
              <div>
                <Label>Batch</Label>
                <Select value={selectedBatch} onValueChange={setSelectedBatch}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2026">2026</SelectItem>
                    <SelectItem value="2025">2025</SelectItem>
                    <SelectItem value="2024">2024</SelectItem>
                    <SelectItem value="2023">2023</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Routine Display */}
        <Tabs defaultValue="weekly" className="space-y-6">
          <TabsList>
            <TabsTrigger value="weekly">Weekly View</TabsTrigger>
            <TabsTrigger value="daily">Daily View</TabsTrigger>
          </TabsList>

          <TabsContent value="weekly">
            {loading ? (
              <div className="text-center py-12">
                <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto"></div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {routinesByDay.map(({ day, dayName, routines: dayRoutines }) => (
                  <Card key={day} className="glass-card">
                    <CardHeader className="pb-3">
                      <CardTitle className="flex items-center justify-between">
                        <span className="text-lg">{dayName}</span>
                        <Badge variant={dayRoutines.length > 0 ? "default" : "secondary"}>
                          {dayRoutines.length} Class(es)
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {dayRoutines.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-4">No classes scheduled</p>
                      ) : (
                        dayRoutines.map((routine) => (
                          <div key={routine.id} className="p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                            <div className="flex justify-between items-start mb-2">
                              <div>
                                <p className="font-medium text-sm">{routine.subject?.name}</p>
                                <p className="text-xs text-muted-foreground font-mono">{routine.subject?.code}</p>
                              </div>
                              <div className="flex gap-1">
                                <Button variant="ghost" size="sm" onClick={() => openEditDialog(routine)}>
                                  <Edit2 className="w-3 h-3" />
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => handleDelete(routine.id)}>
                                  <Trash2 className="w-3 h-3 text-destructive" />
                                </Button>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatTime(routine.start_time)} - {formatTime(routine.end_time)}
                              </span>
                              {routine.room_number && (
                                <span>Room: {routine.room_number}</span>
                              )}
                            </div>
                            {routine.teacher?.profile?.full_name && (
                              <p className="text-xs text-primary mt-1">
                                <Users className="w-3 h-3 inline mr-1" />
                                {routine.teacher.profile.full_name}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="daily">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="w-5 h-5" />
                  Today's Schedule ({DAYS_EN[todayIndex]})
                </CardTitle>
              </CardHeader>
              <CardContent>
                {routines.filter(r => r.day_of_week === todayIndex).length === 0 ? (
                  <p className="text-muted-foreground text-center py-8">No classes scheduled for today</p>
                ) : (
                  <div className="space-y-4">
                    {routines
                      .filter(r => r.day_of_week === todayIndex)
                      .sort((a, b) => a.start_time.localeCompare(b.start_time))
                      .map((routine) => (
                        <div key={routine.id} className="flex items-center gap-4 p-4 rounded-xl bg-muted/50">
                          <div className="text-center min-w-[80px]">
                            <p className="text-lg font-bold text-primary">{formatTime(routine.start_time)}</p>
                            <p className="text-xs text-muted-foreground">{formatTime(routine.end_time)}</p>
                          </div>
                          <div className="flex-1">
                            <p className="font-semibold">{routine.subject?.name}</p>
                            <p className="text-sm text-muted-foreground font-mono">{routine.subject?.code}</p>
                          </div>
                          <div className="text-right text-sm">
                            {routine.room_number && <p>Room: {routine.room_number}</p>}
                            {routine.teacher?.profile?.full_name && (
                              <p className="text-primary">{routine.teacher.profile.full_name}</p>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Add/Edit Dialog */}
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{editingRoutine ? 'Edit Class Slot' : 'Add New Class Slot'}</DialogTitle>
            </DialogHeader>
            
            <div className="space-y-4 py-4">
              <div>
                <Label>Course / Subject *</Label>
                <Select value={formSubjectId} onValueChange={setFormSubjectId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select course" />
                  </SelectTrigger>
                  <SelectContent>
                    {subjects.map((subject) => (
                      <SelectItem key={subject.id} value={subject.id}>
                        {subject.name} ({subject.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>Instructor</Label>
                <Select value={formTeacherId} onValueChange={setFormTeacherId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select teacher" />
                  </SelectTrigger>
                  <SelectContent>
                    {teachers.map((teacher) => (
                      <SelectItem key={teacher.id} value={teacher.id}>
                        {teacher.profile?.full_name || 'Faculty Member'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>Day of Week *</Label>
                <Select value={formDayOfWeek} onValueChange={setFormDayOfWeek}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DAYS_EN.map((day, index) => (
                      <SelectItem key={index} value={index.toString()}>{day}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Start Time *</Label>
                  <Input 
                    type="time" 
                    value={formStartTime} 
                    onChange={(e) => setFormStartTime(e.target.value)} 
                  />
                </div>
                <div>
                  <Label>End Time *</Label>
                  <Input 
                    type="time" 
                    value={formEndTime} 
                    onChange={(e) => setFormEndTime(e.target.value)} 
                  />
                </div>
              </div>

              <div>
                <Label>Room / Lab Number</Label>
                <Input 
                  value={formRoom} 
                  onChange={(e) => setFormRoom(e.target.value)} 
                  placeholder="e.g. Lab-302 / Room-405"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSubmit} className="gradient-primary">
                {editingRoutine ? 'Update Slot' : 'Add Slot'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
};

export default RoutineManagement;
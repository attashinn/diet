import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useTeachers } from '@/hooks/useTeachers';
import { useTeacherAssignments } from '@/hooks/useTeacherAssignments';
import { useSubjects, normalizeTechnologyCode } from '@/hooks/useSubjects';
import { useTechnologies } from '@/hooks/useTechnologies';
import Header from '@/components/Header';
import TechnologySelector from '@/components/TechnologySelector';
import SemesterSelector from '@/components/SemesterSelector';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { 
  UserPlus, 
  Trash2, 
  BookOpen, 
  Users, 
  ArrowLeft,
  GraduationCap,
  Loader2,
  AlertCircle
} from 'lucide-react';

const TeacherAssignment = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();
  
  const [selectedTechnology, setSelectedTechnology] = useState('Computer Science and Technology');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);

  // Normalize technology code
  const getTechnologyCode = (techName: string) => {
    if (!techName) return '85';
    const tech = technologies.find(t => 
      t.code === techName || 
      t.name_bn === techName || 
      t.name === techName
    );
    return tech?.code || normalizeTechnologyCode(techName) || '85';
  };

  const technologyCode = getTechnologyCode(selectedTechnology);

  const { teachers, loading: teachersLoading } = useTeachers();
  const { subjects, loading: subjectsLoading } = useSubjects(selectedSemester, technologyCode);
  const { 
    assignments, 
    loading: assignmentsLoading, 
    assignTeacher, 
    removeAssignment,
  } = useTeacherAssignments(technologyCode, selectedSemester);

  if (!user) {
    navigate('/auth');
    return null;
  }

  if (profileLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const handleAssign = async () => {
    if (!selectedTeacherId || !selectedSubjectId || !technologyCode) {
      toast.error('Please fill in all assignment fields');
      return;
    }

    // Check if assignment already exists
    const existingAssignment = assignments.find(
      a => a.teacher_id === selectedTeacherId && a.subject_id === selectedSubjectId
    );

    if (existingAssignment) {
      toast.error('This teacher is already assigned to this subject');
      return;
    }

    setIsAssigning(true);
    const { error } = await assignTeacher({
      teacher_id: selectedTeacherId,
      subject_id: selectedSubjectId,
      technology_code: technologyCode,
      semester: selectedSemester
    });

    if (error) {
      toast.error('Failed to assign teacher');
    } else {
      toast.success('Teacher assigned successfully');
      setSelectedTeacherId('');
      setSelectedSubjectId('');
    }
    setIsAssigning(false);
  };

  const handleRemove = async (id: string) => {
    const { error } = await removeAssignment(id);
    if (error) {
      toast.error('Failed to remove assignment');
    } else {
      toast.success('Assignment removed successfully');
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  return (
    <div className="min-h-screen bg-background">
      <Header 
        userName={profile?.full_name} 
        userRole="admin"
        onLogout={handleLogout} 
      />

      <main className="container mx-auto px-4 py-6 max-w-7xl">
        {/* Back Button & Title */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <Button 
              variant="ghost" 
              size="icon"
              onClick={() => navigate('/admin')}
              className="shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Teacher Assignment</h1>
              <p className="text-muted-foreground text-sm">Assign faculty members to courses and manage workloads</p>
            </div>
          </div>
          <Button 
            onClick={() => navigate('/teacher-registration')}
            className="gradient-primary text-primary-foreground"
          >
            <UserPlus className="w-4 h-4 mr-2" />
            Add Faculty Member
          </Button>
        </div>

        {/* Filters */}
        <Card className="mb-6 glass-card">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-primary" />
              Technology & Semester Filter
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <TechnologySelector 
                value={selectedTechnology} 
                onChange={setSelectedTechnology}
              />
              <SemesterSelector 
                value={selectedSemester} 
                onChange={setSelectedSemester}
              />
            </div>
          </CardContent>
        </Card>

        {/* Assignment Form */}
        <Card className="mb-6 glass-card animate-fade-in">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-primary" />
              New Course Assignment
            </CardTitle>
            <CardDescription>
              Select a teacher and subject to create an assignment
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Teacher Select */}
              <Select value={selectedTeacherId} onValueChange={setSelectedTeacherId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Faculty Member" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  {teachersLoading ? (
                    <div className="p-2 text-center text-muted-foreground">Loading...</div>
                  ) : teachers.length === 0 ? (
                    <div className="p-2 text-center text-muted-foreground">No teachers found</div>
                  ) : (
                    teachers.map((teacher) => (
                      <SelectItem key={teacher.id} value={teacher.id}>
                        <div className="flex flex-col">
                          <span>{teacher.profile?.full_name || 'No Name'}</span>
                          <span className="text-xs text-muted-foreground">
                            {teacher.employee_id || 'No ID'} • {teacher.designation || 'Faculty'}
                          </span>
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>

              {/* Subject Select */}
              <Select value={selectedSubjectId} onValueChange={setSelectedSubjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Course / Subject" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  {subjectsLoading ? (
                    <div className="p-2 text-center text-muted-foreground">Loading...</div>
                  ) : subjects.length === 0 ? (
                    <div className="p-2 text-center text-muted-foreground">No subjects found for this semester</div>
                  ) : (
                    subjects.map((subject) => (
                      <SelectItem key={subject.id} value={subject.id}>
                        <div className="flex flex-col">
                          <span>{subject.name}</span>
                          <span className="text-xs text-muted-foreground font-mono">{subject.code}</span>
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>

              {/* Assign Button */}
              <Button 
                onClick={handleAssign} 
                disabled={isAssigning || !selectedTeacherId || !selectedSubjectId}
                className="gradient-primary text-primary-foreground"
              >
                {isAssigning ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <UserPlus className="w-4 h-4 mr-2" />
                )}
                Assign Course
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Assignments Table */}
        <Card className="glass-card animate-fade-in">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              Active Assignments
            </CardTitle>
            <CardDescription>
              {technologyCode} - Semester {selectedSemester}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {assignmentsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : assignments.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <AlertCircle className="w-12 h-12 mb-4 opacity-50" />
                <p className="text-lg font-medium">No assignments found</p>
                <p className="text-sm">No faculty members assigned to this department and semester yet.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[50px]">#</TableHead>
                      <TableHead>Teacher Name</TableHead>
                      <TableHead>Designation</TableHead>
                      <TableHead>Subject</TableHead>
                      <TableHead>Subject Code</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {assignments.map((assignment, index) => (
                      <TableRow key={assignment.id} className="hover:bg-muted/50">
                        <TableCell className="font-medium">{index + 1}</TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-medium">
                              {assignment.teacher?.profile?.full_name || 'No Name'}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {assignment.teacher?.employee_id || 'No ID'}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="font-normal">
                            {assignment.teacher?.designation || 'Faculty'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {assignment.subject?.name || 'Subject'}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-mono">{assignment.subject?.code}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemove(assignment.id)}
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="p-3 rounded-xl bg-primary/10">
                  <Users className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{teachers.length}</p>
                  <p className="text-sm text-muted-foreground">Total Teachers</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="p-3 rounded-xl bg-accent/10">
                  <BookOpen className="w-6 h-6 text-accent" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{subjects.length}</p>
                  <p className="text-sm text-muted-foreground">Total Subjects</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="p-3 rounded-xl bg-emerald-500/10">
                  <UserPlus className="w-6 h-6 text-emerald-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{assignments.length}</p>
                  <p className="text-sm text-muted-foreground">Active Assignments</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
};

export default TeacherAssignment;
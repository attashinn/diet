import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '@/components/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useSubjects, Subject } from '@/hooks/useSubjects';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useTechnologies } from '@/hooks/useTechnologies';
import { resolveDepartmentCode } from '@/lib/hod-portal-utils';
import TechnologySelector from '@/components/TechnologySelector';
import { Plus, Edit2, Trash2, BookOpen, ArrowLeft } from 'lucide-react';

const SubjectManagement = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { teacherDetails } = useProfile();
  const { role, isAdmin } = useUserRole(user?.id);
  const isHod = role === 'hod';
  const { technologies } = useTechnologies();
  const hodTechCode = useMemo(
    () =>
      isHod
        ? resolveDepartmentCode(teacherDetails?.department_code, teacherDetails?.department, technologies)
        : '',
    [isHod, teacherDetails?.department_code, teacherDetails?.department, technologies],
  );
  const { toast } = useToast();
  const [selectedTechnology, setSelectedTechnology] = useState('Computer Science and Technology');

  useEffect(() => {
    if (isHod && hodTechCode) {
      setSelectedTechnology(hodTechCode);
    }
  }, [isHod, hodTechCode]);

  const { subjects, loading, addSubject, updateSubject, deleteSubject, getSubjectsBySemester, refetch } = useSubjects(undefined, selectedTechnology);
  
  const [selectedSemester, setSelectedSemester] = useState('1');
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  
  // Form state
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    name_bn: '',
    semester: 1,
    credit_theory: 0,
    credit_practical: 0,
    subject_type: 'theory' as 'theory' | 'practical' | 'both',
    technology: selectedTechnology
  });

  useEffect(() => {
    setFormData(prev => ({ ...prev, technology: selectedTechnology }));
  }, [selectedTechnology]);

  const resetForm = () => {
    setFormData({
      code: '',
      name: '',
      name_bn: '',
      semester: parseInt(selectedSemester),
      credit_theory: 0,
      credit_practical: 0,
      subject_type: 'theory',
      technology: selectedTechnology
    });
    setEditingSubject(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.code || !formData.name) {
      toast({
        title: "Validation Error",
        description: "Course code and course title are required.",
        variant: "destructive"
      });
      return;
    }

    if (editingSubject) {
      const { error } = await updateSubject(editingSubject.id, formData);
      if (error) {
        toast({
          title: "Update Failed",
          description: error.message,
          variant: "destructive"
        });
      } else {
        toast({
          title: "Success",
          description: "Course updated successfully."
        });
        setIsAddDialogOpen(false);
        resetForm();
        refetch();
      }
    } else {
      const { error } = await addSubject(formData);
      if (error) {
        toast({
          title: "Creation Failed",
          description: error.message.includes('duplicate') ? 'This course code already exists.' : error.message,
          variant: "destructive"
        });
      } else {
        toast({
          title: "Success",
          description: "New course created successfully."
        });
        setIsAddDialogOpen(false);
        resetForm();
        refetch();
      }
    }
  };

  const handleEdit = (subject: Subject) => {
    setEditingSubject(subject);
    setFormData({
      code: subject.code,
      name: subject.name,
      name_bn: subject.name_bn || '',
      semester: subject.semester,
      credit_theory: subject.credit_theory,
      credit_practical: subject.credit_practical,
      subject_type: subject.subject_type,
      technology: subject.technology
    });
    setIsAddDialogOpen(true);
  };

  const handleDelete = async (subject: Subject) => {
    if (confirm(`Are you sure you want to delete ${subject.name} (${subject.code})?`)) {
      const { error } = await deleteSubject(subject.id);
      if (error) {
        toast({
          title: "Delete Failed",
          description: error.message,
          variant: "destructive"
        });
      } else {
        toast({
          title: "Success",
          description: "Course deleted successfully."
        });
        refetch();
      }
    }
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'theory': return <Badge variant="secondary">Theory</Badge>;
      case 'practical': return <Badge className="bg-emerald-600/20 text-emerald-600 dark:text-emerald-400">Practical</Badge>;
      default: return <Badge className="bg-primary/20 text-primary">Theory + Practical</Badge>;
    }
  };

  const subjectsBySemester = getSubjectsBySemester();

  return (
    <DashboardLayout>
      <div>
        {/* Back button */}
        <Button 
          variant="ghost" 
          onClick={() => navigate(isAdmin ? '/admin' : isHod ? '/hod' : '/teacher')}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>

        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <BookOpen className="w-7 h-7 text-primary" />
              Curriculum & Course Catalog
            </h1>
            <p className="text-muted-foreground text-sm">
              {isAdmin
                ? 'Manage BTEB Diploma curricula, course codes, and credit hours'
                : 'View department BTEB curriculum subjects, course codes, and credit distribution'}
            </p>
          </div>
          
          {isAdmin && (
          <Dialog open={isAddDialogOpen} onOpenChange={(open) => {
            setIsAddDialogOpen(open);
            if (!open) resetForm();
          }}>
            <DialogTrigger asChild>
              <Button className="gradient-primary text-primary-foreground shadow-sm">
                <Plus className="w-4 h-4 mr-2" />
                Add New Course
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>
                  {editingSubject ? 'Edit Course Details' : 'Add New Curriculum Course'}
                </DialogTitle>
              </DialogHeader>
              
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Course Code *</Label>
                    <Input
                      value={formData.code}
                      onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                      placeholder="e.g. 66611"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Semester *</Label>
                    <Select 
                      value={formData.semester.toString()} 
                      onValueChange={(v) => setFormData({ ...formData, semester: parseInt(v) })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border shadow-lg z-50">
                        {[1,2,3,4,5,6,7,8].map(s => (
                          <SelectItem key={s} value={s.toString()}>Semester {s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label>Course Title *</Label>
                  <Input
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Computer Application"
                    required
                  />
                </div>
                
                <div className="space-y-2">
                  <Label>Bengali Title (Optional)</Label>
                  <Input
                    value={formData.name_bn}
                    onChange={(e) => setFormData({ ...formData, name_bn: e.target.value })}
                    placeholder="Computer Application (Bangla/Optional)"
                  />
                </div>
                
                <div className="space-y-2">
                  <Label>Course Type *</Label>
                  <Select 
                    value={formData.subject_type} 
                    onValueChange={(v) => setFormData({ ...formData, subject_type: v as any })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      <SelectItem value="theory">Theory Only</SelectItem>
                      <SelectItem value="practical">Practical Only</SelectItem>
                      <SelectItem value="both">Both (Theory + Practical)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Theory Credit (T)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={formData.credit_theory}
                      onChange={(e) => setFormData({ ...formData, credit_theory: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Practical Credit (P)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={formData.credit_practical}
                      onChange={(e) => setFormData({ ...formData, credit_practical: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                </div>
                
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">
                    Total Credits: <strong>{formData.credit_theory + formData.credit_practical}</strong> 
                    <span className="ml-2 font-mono">({formData.credit_theory}-{formData.credit_practical}-{formData.credit_theory + formData.credit_practical})</span>
                  </p>
                </div>
                
                <Button type="submit" className="w-full gradient-primary text-primary-foreground">
                  {editingSubject ? 'Update Course' : 'Create Course'}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
          )}
        </div>

        {/* Technology Selector */}
        <div className="glass-card p-4 mb-6 rounded-2xl border border-border/60">
          <Label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {isHod ? 'Department Curriculum (Locked to Assigned Department)' : 'Select Technology Curriculum'}
          </Label>
          {isHod && hodTechCode ? (
            <div className="max-w-md px-3 py-2 rounded-md border bg-muted text-sm font-medium">
              {technologies.find((t) => t.code === hodTechCode)?.name || `Technology ${hodTechCode}`} ({hodTechCode})
            </div>
          ) : (
            <TechnologySelector 
              value={selectedTechnology} 
              onChange={setSelectedTechnology}
              className="max-w-md"
            />
          )}
        </div>

        {/* Semester Tabs */}
        <Tabs value={selectedSemester} onValueChange={setSelectedSemester}>
          <TabsList className="grid grid-cols-8 w-full mb-6">
            {[1,2,3,4,5,6,7,8].map(s => (
              <TabsTrigger key={s} value={s.toString()} className="relative">
                Sem {s}
                {subjectsBySemester[s]?.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-primary text-primary-foreground text-[10px] rounded-full flex items-center justify-center font-bold">
                    {subjectsBySemester[s].length}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          {[1,2,3,4,5,6,7,8].map(s => (
            <TabsContent key={s} value={s.toString()}>
              <Card className="glass-card rounded-2xl border border-border/60">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between text-base">
                    <span>Semester {s} Curriculum</span>
                    <Badge variant="outline">{subjectsBySemester[s]?.length || 0} Courses</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {loading ? (
                    <div className="text-center py-8">
                      <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
                    </div>
                  ) : subjectsBySemester[s]?.length > 0 ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-24">Course Code</TableHead>
                          <TableHead>Course Title</TableHead>
                          <TableHead className="w-32">Type</TableHead>
                          <TableHead className="w-32 text-center">Credit (T-P-C)</TableHead>
                          {isAdmin && <TableHead className="w-24 text-right">Actions</TableHead>}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {subjectsBySemester[s].map(subject => (
                          <TableRow key={subject.id}>
                            <TableCell className="font-mono font-medium">{subject.code}</TableCell>
                            <TableCell>
                              <div>
                                <p className="font-semibold text-sm">{subject.name}</p>
                                {subject.name_bn && (
                                  <p className="text-xs text-muted-foreground">{subject.name_bn}</p>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>{getTypeBadge(subject.subject_type)}</TableCell>
                            <TableCell className="text-center font-mono">
                              {subject.credit_theory}-{subject.credit_practical}-{subject.credit_total}
                            </TableCell>
                            {isAdmin && (
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <Button 
                                  variant="ghost" 
                                  size="icon"
                                  onClick={() => handleEdit(subject)}
                                >
                                  <Edit2 className="w-4 h-4" />
                                </Button>
                                <Button 
                                  variant="ghost" 
                                  size="icon"
                                  className="text-destructive hover:text-destructive"
                                  onClick={() => handleDelete(subject)}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </TableCell>
                            )}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <div className="text-center py-12 text-muted-foreground">
                      <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p className="text-sm font-medium">No courses defined for Semester {s}</p>
                      {isAdmin && (
                        <Button 
                          variant="link" 
                          onClick={() => {
                            setFormData({ ...formData, semester: s });
                            setIsAddDialogOpen(true);
                          }}
                          className="mt-2 text-xs"
                        >
                          + Add course to Semester {s}
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default SubjectManagement;

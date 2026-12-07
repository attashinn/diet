import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/lib/neon-admin';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { RotateCcw, Trash2, Search, Loader2, UsersRound, GraduationCap, AlertTriangle } from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from '@/components/ui/dialog';

interface DeletedTeacher {
  id: string;
  employee_id: string | null;
  designation: string | null;
  department: string | null;
  deleted_at: string | null;
  profile: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
  } | null;
}

interface DeletedStudent {
  id: string;
  roll_number: string;
  registration_number: string | null;
  technology: string | null;
  semester: number | null;
  batch: string | null;
  deleted_at: string | null;
  profile: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
  } | null;
}

export default function RecycleBin() {
  const [deletedTeachers, setDeletedTeachers] = useState<DeletedTeacher[]>([]);
  const [deletedStudents, setDeletedStudents] = useState<DeletedStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [restoring, setRestoring] = useState<string | null>(null);
  const [permanentDeleteId, setPermanentDeleteId] = useState<{ id: string; type: 'teacher' | 'student' } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchDeleted = useCallback(async () => {
    try {
      const [teachersRes, studentsRes] = await Promise.all([
        supabase
          .from('teachers')
          .select(`id, employee_id, designation, department, deleted_at, profile:profiles!teachers_profile_id_fkey(id, full_name, email, phone)`)
          .eq('is_deleted', true)
          .order('deleted_at', { ascending: false }),
        supabase
          .from('students')
          .select(`id, roll_number, registration_number, technology, semester, batch, deleted_at, profile:profiles!students_profile_id_fkey(id, full_name, email, phone)`)
          .eq('is_deleted', true)
          .order('deleted_at', { ascending: false }),
      ]);

      if (teachersRes.error) throw teachersRes.error;
      if (studentsRes.error) throw studentsRes.error;

      setDeletedTeachers(teachersRes.data as DeletedTeacher[]);
      setDeletedStudents(studentsRes.data as DeletedStudent[]);
    } catch (err: any) {
      console.error('Error fetching deleted records:', err);
      toast.error('Failed to load deleted records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchDeleted(); }, [fetchDeleted]);

  useLiveSync(['recycle-bin', 'teachers', 'students'], fetchDeleted);

  const restoreTeacher = async (id: string) => {
    setRestoring(id);
    try {
      const target = deletedTeachers.find(t => t.id === id);
      const { error } = await supabase
        .from('teachers')
        .update({ is_deleted: false, deleted_at: null })
        .eq('id', id);
      if (error) throw error;
      await logActivity('restore', 'teacher', id, {
        name: target?.profile?.full_name,
        email: target?.profile?.email,
      });
      emitSync(['recycle-bin', 'teachers', 'users']);
      toast.success('Teacher record restored successfully');
      fetchDeleted();
    } catch (err) {
      toast.error('Failed to restore teacher');
    } finally {
      setRestoring(null);
    }
  };

  const restoreStudent = async (id: string) => {
    setRestoring(id);
    try {
      const target = deletedStudents.find(s => s.id === id);
      const { error } = await supabase
        .from('students')
        .update({ is_deleted: false, deleted_at: null })
        .eq('id', id);
      if (error) throw error;
      await logActivity('restore', 'student', id, {
        name: target?.profile?.full_name,
        email: target?.profile?.email,
      });
      emitSync(['recycle-bin', 'students', 'users']);
      toast.success('Student record restored successfully');
      fetchDeleted();
    } catch (err) {
      toast.error('Failed to restore student');
    } finally {
      setRestoring(null);
    }
  };

  const permanentDelete = async () => {
    if (!permanentDeleteId) return;
    setDeleting(true);
    try {
      const table = permanentDeleteId.type === 'teacher' ? 'teachers' : 'students';
      const { error } = await supabase.from(table).delete().eq('id', permanentDeleteId.id);
      if (error) throw error;
      await logActivity('permanent-delete', permanentDeleteId.type, permanentDeleteId.id, {});
      emitSync(['recycle-bin', 'teachers', 'students', 'users']);
      toast.success('Record permanently deleted');
      setPermanentDeleteId(null);
      fetchDeleted();
    } catch (err) {
      toast.error('Failed to permanently delete record');
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (d: string | null) => {
    if (!d) return '-';
    return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const filteredTeachers = deletedTeachers.filter(t =>
    !search || t.profile?.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    t.profile?.email?.toLowerCase().includes(search.toLowerCase()) ||
    t.employee_id?.toLowerCase().includes(search.toLowerCase())
  );

  const filteredStudents = deletedStudents.filter(s =>
    !search || s.profile?.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    s.profile?.email?.toLowerCase().includes(search.toLowerCase()) ||
    s.roll_number?.toLowerCase().includes(search.toLowerCase())
  );

  const totalDeleted = deletedTeachers.length + deletedStudents.length;

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-destructive" />
            Recycle Bin
            {totalDeleted > 0 && (
              <Badge variant="destructive" className="ml-2">{totalDeleted}</Badge>
            )}
          </CardTitle>
          <CardDescription>
            View deleted teachers and students. You can recover them or delete them permanently.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, email or ID..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          {totalDeleted === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Trash2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p>Recycle bin is empty</p>
            </div>
          ) : (
            <Tabs defaultValue="teachers">
              <TabsList>
                <TabsTrigger value="teachers" className="gap-2">
                  <UsersRound className="w-4 h-4" />
                  Teachers ({deletedTeachers.length})
                </TabsTrigger>
                <TabsTrigger value="students" className="gap-2">
                  <GraduationCap className="w-4 h-4" />
                  Students ({deletedStudents.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="teachers">
                {filteredTeachers.length === 0 ? (
                  <p className="text-center py-8 text-muted-foreground">No deleted teachers found</p>
                ) : (
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Full Name</TableHead>
                          <TableHead>Email</TableHead>
                          <TableHead>Employee ID</TableHead>
                          <TableHead>Designation</TableHead>
                          <TableHead>Deletion Date</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredTeachers.map(t => (
                          <TableRow key={t.id}>
                            <TableCell className="font-medium">{t.profile?.full_name || '-'}</TableCell>
                            <TableCell>{t.profile?.email || '-'}</TableCell>
                            <TableCell>{t.employee_id || '-'}</TableCell>
                            <TableCell>{t.designation || '-'}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{formatDate(t.deleted_at)}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="outline" size="sm"
                                  disabled={restoring === t.id}
                                  onClick={() => restoreTeacher(t.id)}
                                  className="gap-1"
                                >
                                  {restoring === t.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
                                  Restore
                                </Button>
                                <Button
                                  variant="destructive" size="sm"
                                  onClick={() => setPermanentDeleteId({ id: t.id, type: 'teacher' })}
                                  className="gap-1"
                                >
                                  <Trash2 className="h-3 w-3" /> Delete Permanently
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="students">
                {filteredStudents.length === 0 ? (
                  <p className="text-center py-8 text-muted-foreground">No deleted students found</p>
                ) : (
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Full Name</TableHead>
                          <TableHead>Email</TableHead>
                          <TableHead>Roll No</TableHead>
                          <TableHead>Technology</TableHead>
                          <TableHead>Semester</TableHead>
                          <TableHead>Deletion Date</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredStudents.map(s => (
                          <TableRow key={s.id}>
                            <TableCell className="font-medium">{s.profile?.full_name || '-'}</TableCell>
                            <TableCell>{s.profile?.email || '-'}</TableCell>
                            <TableCell>{s.roll_number}</TableCell>
                            <TableCell>{s.technology || '-'}</TableCell>
                            <TableCell>{s.semester || '-'}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{formatDate(s.deleted_at)}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="outline" size="sm"
                                  disabled={restoring === s.id}
                                  onClick={() => restoreStudent(s.id)}
                                  className="gap-1"
                                >
                                  {restoring === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
                                  Restore
                                </Button>
                                <Button
                                  variant="destructive" size="sm"
                                  onClick={() => setPermanentDeleteId({ id: s.id, type: 'student' })}
                                  className="gap-1"
                                >
                                  <Trash2 className="h-3 w-3" /> Delete Permanently
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          )}
        </CardContent>
      </Card>

      {/* Permanent Delete Confirmation Dialog */}
      <Dialog open={!!permanentDeleteId} onOpenChange={() => setPermanentDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Confirm Permanent Deletion
            </DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground">
            This record will be permanently deleted from the database and cannot be recovered. Are you sure you want to proceed?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPermanentDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={permanentDelete} disabled={deleting}>
              {deleting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Confirm & Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

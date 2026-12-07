import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BookOpen,
  Download,
  Edit3,
  ExternalLink,
  FileUp,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import DashboardLayout from '@/components/DashboardLayout';
import StudentMaterialsSection from '@/components/StudentMaterialsSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { useCourseMaterials, type CourseMaterial } from '@/hooks/useCourseMaterials';
import { useProfile } from '@/hooks/useProfile';
import { useTeacherAssignments } from '@/hooks/useTeacherAssignments';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useUserRole } from '@/hooks/useUserRole';
import {
  groupMaterialsBySubjectChapterTopic,
  isValidHttpUrl,
  MATERIAL_TYPE_BADGES,
  MATERIAL_TYPE_LABELS,
  type CourseMaterialStatus,
  type CourseMaterialType,
} from '@/lib/course-materials-utils';
import { formatFileSize } from '@/lib/coursework-utils';

const statusColors: Record<CourseMaterialStatus, string> = {
  draft: 'bg-muted text-muted-foreground border-border',
  published: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  archived: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
};

const CourseMaterials = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, teacherDetails, loading: profileLoading } = useProfile();
  const { role, loading: roleLoading } = useUserRole(user?.id);
  const { technologies } = useTechnologies();

  const isAdmin = role === 'admin';
  const isHodOnly = role === 'hod';
  const isTeacher = role === 'teacher';
  const isStudentOnly = role === 'student';
  const canManage = isAdmin || isTeacher;

  const {
    assignments: teacherAllocations,
    loading: allocLoading,
  } = useTeacherAssignments(undefined, undefined, {
    teacherId: isTeacher ? teacherDetails?.id : undefined,
    enabled: !roleLoading && (isAdmin || (isTeacher && Boolean(teacherDetails?.id))),
  });

  const {
    materials,
    loading: matLoading,
    createMaterial,
    updateMaterial,
    deleteMaterial,
    openMaterialAttachment,
  } = useCourseMaterials();

  const hodTechCode = useMemo(() => {
    if (!isHodOnly || !teacherDetails) return '';
    if (teacherDetails.department_code) return teacherDetails.department_code;
    const match = technologies.find(
      (t) =>
        t.code === teacherDetails.department ||
        t.name === teacherDetails.department ||
        t.name_bn === teacherDetails.department,
    );
    return match?.code || '';
  }, [isHodOnly, teacherDetails, technologies]);

  const [filterTech, setFilterTech] = useState<string>('all');
  const [filterSemester, setFilterSemester] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Upload / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<CourseMaterial | null>(null);
  const [formTsaId, setFormTsaId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formType, setFormType] = useState<CourseMaterialType>('lecture_note');
  const [formChapter, setFormChapter] = useState('Chapter 1');
  const [formTopic, setFormTopic] = useState('Overview');
  const [formDescription, setFormDescription] = useState('');
  const [formExternalUrl, setFormExternalUrl] = useState('');
  const [formStatus, setFormStatus] = useState<'draft' | 'published'>('published');
  const [formFile, setFormFile] = useState<File | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth');
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (editorOpen && !editingMaterial && !formTsaId && teacherAllocations.length > 0) {
      setFormTsaId(teacherAllocations[0].id);
    }
  }, [editorOpen, editingMaterial, formTsaId, teacherAllocations]);

  const effectiveTech = isHodOnly && hodTechCode ? hodTechCode : filterTech === 'all' ? '' : filterTech;

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (effectiveTech && m.technology_code !== effectiveTech) return false;
      if (filterSemester !== 'all' && m.semester !== Number(filterSemester)) return false;
      if (filterType !== 'all' && m.material_type !== filterType) return false;
      if (filterStatus !== 'all' && m.status !== filterStatus) return false;
      if (q) {
        const hay = `${m.title} ${m.description || ''} ${m.chapter} ${m.topic} ${m.subject?.code || ''} ${m.subject?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [materials, effectiveTech, filterSemester, filterType, filterStatus, searchQuery]);

  const groupedMaterials = useMemo(
    () => groupMaterialsBySubjectChapterTopic(filteredMaterials),
    [filteredMaterials],
  );

  const summaryCounts = useMemo(() => {
    let published = 0;
    let draft = 0;
    let archived = 0;
    for (const m of filteredMaterials) {
      if (m.status === 'published') published += 1;
      else if (m.status === 'draft') draft += 1;
      else if (m.status === 'archived') archived += 1;
    }
    return { total: filteredMaterials.length, published, draft, archived };
  }, [filteredMaterials]);

  const openCreateModal = () => {
    setEditingMaterial(null);
    setFormTsaId(teacherAllocations[0]?.id || '');
    setFormTitle('');
    setFormType('lecture_note');
    setFormChapter('Chapter 1');
    setFormTopic('Introduction');
    setFormDescription('');
    setFormExternalUrl('');
    setFormStatus('published');
    setFormFile(null);
    setEditorOpen(true);
  };

  const openEditModal = (m: CourseMaterial) => {
    setEditingMaterial(m);
    setFormTsaId(m.teacher_assignment_id);
    setFormTitle(m.title);
    setFormType(m.material_type);
    setFormChapter(m.chapter);
    setFormTopic(m.topic);
    setFormDescription(m.description || '');
    setFormExternalUrl(m.external_url || '');
    setFormStatus(m.status === 'draft' ? 'draft' : 'published');
    setFormFile(null);
    setEditorOpen(true);
  };

  const handleSaveMaterial = async () => {
    if (!formTitle.trim() || formTitle.trim().length < 3) {
      toast.error('Please enter a material title (at least 3 characters)');
      return;
    }
    if (!formChapter.trim() || !formTopic.trim()) {
      toast.error('Chapter and topic are required');
      return;
    }
    const cleanUrl = formExternalUrl.trim();
    if (cleanUrl && !isValidHttpUrl(cleanUrl)) {
      toast.error('Reference link must be a valid http:// or https:// URL');
      return;
    }
    if (formType === 'reference_link' && !cleanUrl) {
      toast.error('Provide a reference link URL for Reference Link resources');
      return;
    }
    if (!editingMaterial && !formFile && !cleanUrl) {
      toast.error('Upload a resource file or provide a reference link');
      return;
    }

    setSavingForm(true);
    if (editingMaterial) {
      const { error } = await updateMaterial(editingMaterial.id, {
        title: formTitle.trim(),
        description: formDescription.trim() || null,
        material_type: formType,
        chapter: formChapter.trim(),
        topic: formTopic.trim(),
        external_url: cleanUrl || null,
        status: editingMaterial.status === 'archived' ? 'archived' : formStatus,
        file: formFile,
      });
      setSavingForm(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success('Course material updated');
      setEditorOpen(false);
      return;
    }

    if (!formTsaId) {
      setSavingForm(false);
      toast.error('Select an active subject & group allocation');
      return;
    }

    const { error } = await createMaterial({
      teacher_assignment_id: formTsaId,
      title: formTitle.trim(),
      description: formDescription.trim() || undefined,
      material_type: formType,
      chapter: formChapter.trim(),
      topic: formTopic.trim(),
      external_url: cleanUrl || null,
      status: formStatus,
      file: formFile,
    });
    setSavingForm(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(
      formStatus === 'published'
        ? 'Course material published and enrolled students notified'
        : 'Course material saved as draft',
    );
    setEditorOpen(false);
  };

  const handleStatusTransition = async (m: CourseMaterial, status: CourseMaterialStatus) => {
    const { error } = await updateMaterial(m.id, { status });
    if (error) {
      toast.error(error);
      return;
    }
    toast.success(
      status === 'published'
        ? 'Material published to enrolled students'
        : status === 'archived'
          ? 'Material archived'
          : 'Material moved to draft',
    );
  };

  const handleDelete = async (m: CourseMaterial) => {
    const { error } = await deleteMaterial(m.id);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success('Material deleted');
  };

  const handleDownloadKey = async (key: string) => {
    try {
      await openMaterialAttachment(key);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to download course material');
    }
  };

  if (authLoading || profileLoading || roleLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  const backPath = isAdmin ? '/admin' : isHodOnly ? '/hod' : isStudentOnly ? '/student' : '/teacher';

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-border/70 pb-5">
          <div>
            <Button variant="ghost" size="sm" onClick={() => navigate(backPath)} className="mb-1.5 -ml-2">
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Back to Portal
            </Button>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2.5">
              <BookOpen className="w-6 h-6 text-primary" />
              {isStudentOnly ? 'Course Materials & Study Resources' : 'Course Materials Management'}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isStudentOnly
                ? `${profile?.full_name || 'Student'} • Access lecture notes, PDFs, slides, lab manuals & reference links organized by chapter`
                : isHodOnly
                  ? `Department Oversight (Tech ${hodTechCode}) • Read-only tracking of published, draft & archived materials`
                  : 'Upload lecture notes, PDFs, presentations, lab manuals & links organized by chapter and topic'}
            </p>
          </div>

          {canManage && !isStudentOnly && (
            <Button
              onClick={openCreateModal}
              disabled={allocLoading || teacherAllocations.length === 0}
              className="gradient-primary text-primary-foreground"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Upload Material
            </Button>
          )}
        </div>

        {/* Student View */}
        {isStudentOnly ? (
          <StudentMaterialsSection />
        ) : (
          <>
            {isTeacher && !allocLoading && teacherAllocations.length === 0 && (
              <Card className="border-amber-500/30 bg-amber-500/10">
                <CardContent className="p-4 flex items-center gap-3 text-xs">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>
                    You do not have any active subject allocations yet. Contact an administrator to allocate your subjects before uploading study materials.
                  </span>
                </CardContent>
              </Card>
            )}

            {/* KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Card className="glass-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">Total Materials</p>
                  <p className="text-xl font-bold text-foreground">{summaryCounts.total}</p>
                </CardContent>
              </Card>
              <Card className="glass-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">Published</p>
                  <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
                    {summaryCounts.published}
                  </p>
                </CardContent>
              </Card>
              <Card className="glass-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">Drafts</p>
                  <p className="text-xl font-bold text-sky-600 dark:text-sky-400">{summaryCounts.draft}</p>
                </CardContent>
              </Card>
              <Card className="glass-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">Archived</p>
                  <p className="text-xl font-bold text-amber-600 dark:text-amber-400">{summaryCounts.archived}</p>
                </CardContent>
              </Card>
            </div>

            {/* Filters */}
            <Card className="glass-card">
              <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="relative lg:col-span-2">
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                  <Input
                    placeholder="Search title, chapter, topic, subject..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>

                {!isHodOnly && (
                  <Select value={filterTech} onValueChange={setFilterTech}>
                    <SelectTrigger>
                      <SelectValue placeholder="All Technologies" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      <SelectItem value="all">All Technologies</SelectItem>
                      {technologies.map((t) => (
                        <SelectItem key={t.code} value={t.code}>
                          {t.name} ({t.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <Select value={filterSemester} onValueChange={setFilterSemester}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Semesters" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    <SelectItem value="all">All Semesters</SelectItem>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <SelectItem key={s} value={String(s)}>
                        Semester {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="flex gap-2">
                  <Select value={filterType} onValueChange={setFilterType}>
                    <SelectTrigger>
                      <SelectValue placeholder="All Types" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      <SelectItem value="all">All Types</SelectItem>
                      {Object.entries(MATERIAL_TYPE_LABELS).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger>
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="published">Published</SelectItem>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* Grouped Subject -> Chapter -> Topic Display */}
            {matLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-7 h-7 animate-spin text-primary" />
              </div>
            ) : groupedMaterials.length === 0 ? (
              <Card className="glass-card">
                <CardContent className="py-14 text-center">
                  <BookOpen className="w-10 h-10 text-muted-foreground/50 mx-auto mb-3" />
                  <p className="font-medium text-sm">No course materials match your filters</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {canManage
                      ? 'Click "Upload Material" to share notes, PDFs, slides, lab manuals, or links.'
                      : 'Course materials uploaded by department faculty will appear here.'}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-6">
                {groupedMaterials.map((subjectGroup) => (
                  <Card key={subjectGroup.subjectId} className="glass-card rounded-2xl">
                    <CardHeader className="pb-3 border-b border-border/60">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="font-mono text-xs">
                              {subjectGroup.subjectCode}
                            </Badge>
                            <CardTitle className="text-base">{subjectGroup.subjectName}</CardTitle>
                          </div>
                          <CardDescription className="text-xs mt-0.5">
                            {subjectGroup.chapters.length} chapter{subjectGroup.chapters.length === 1 ? '' : 's'} •{' '}
                            {subjectGroup.totalCount} resource{subjectGroup.totalCount === 1 ? '' : 's'}
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="pt-4 space-y-5">
                      {subjectGroup.chapters.map((chapGroup) => (
                        <div key={chapGroup.chapter} className="space-y-3">
                          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <FolderOpen className="w-4 h-4 text-primary" />
                            <span>{chapGroup.chapter}</span>
                            <Badge variant="secondary" className="text-[10px]">
                              {chapGroup.count}
                            </Badge>
                          </div>

                          <div className="pl-2 sm:pl-4 space-y-3 border-l border-border/70">
                            {chapGroup.topics.map((topicGroup) => (
                              <div key={topicGroup.topic} className="space-y-2">
                                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                                  <Layers className="w-3.5 h-3.5 text-primary/80" />
                                  <span>Topic: {topicGroup.topic}</span>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                  {topicGroup.items.map((item) => {
                                    const typeBadge =
                                      MATERIAL_TYPE_BADGES[item.material_type] ||
                                      MATERIAL_TYPE_BADGES.lecture_note;
                                    const typeLabel =
                                      MATERIAL_TYPE_LABELS[item.material_type] || item.material_type;
                                    return (
                                      <div
                                        key={item.id}
                                        className="p-4 rounded-xl border border-border/70 bg-muted/25 flex flex-col justify-between gap-3"
                                      >
                                        <div className="space-y-1.5">
                                          <div className="flex items-start justify-between gap-2">
                                            <h4 className="text-sm font-semibold text-foreground">
                                              {item.title}
                                            </h4>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              <Badge variant="outline" className={`text-[10px] ${typeBadge}`}>
                                                {typeLabel}
                                              </Badge>
                                              <Badge
                                                variant="outline"
                                                className={`capitalize text-[10px] ${statusColors[item.status]}`}
                                              >
                                                {item.status}
                                              </Badge>
                                            </div>
                                          </div>

                                          {item.description && (
                                            <p className="text-xs text-muted-foreground line-clamp-2">
                                              {item.description}
                                            </p>
                                          )}

                                          <p className="text-[11px] text-muted-foreground">
                                            Tech {item.technology_code} • Sem {item.semester}
                                            {item.batch_code ? ` • Batch ${item.batch_code}` : ''} •{' '}
                                            {item.teacher?.profile?.full_name || 'Instructor'} • Updated{' '}
                                            {format(new Date(item.updated_at), 'dd MMM yyyy')}
                                          </p>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
                                          <div className="flex flex-wrap gap-1.5">
                                            {item.attachment_key && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-7 text-xs"
                                                onClick={() => handleDownloadKey(item.attachment_key!)}
                                              >
                                                <Download className="w-3 h-3 mr-1" />
                                                {item.attachment_name || 'Download'}
                                                {item.attachment_size ? ` (${formatFileSize(item.attachment_size)})` : ''}
                                              </Button>
                                            )}
                                            {item.external_url && isValidHttpUrl(item.external_url) && (
                                              <Button size="sm" variant="secondary" className="h-7 text-xs" asChild>
                                                <a href={item.external_url} target="_blank" rel="noopener noreferrer">
                                                  <ExternalLink className="w-3 h-3 mr-1" />
                                                  Open Link
                                                </a>
                                              </Button>
                                            )}
                                          </div>

                                          {canManage && (
                                            <div className="flex flex-wrap gap-1">
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-7 text-xs"
                                                onClick={() => openEditModal(item)}
                                              >
                                                <Edit3 className="w-3 h-3 mr-1" />
                                                Edit
                                              </Button>
                                              {item.status === 'draft' && (
                                                <Button
                                                  size="sm"
                                                  className="h-7 text-xs"
                                                  onClick={() => handleStatusTransition(item, 'published')}
                                                >
                                                  <Send className="w-3 h-3 mr-1" />
                                                  Publish
                                                </Button>
                                              )}
                                              {item.status === 'published' && (
                                                <Button
                                                  size="sm"
                                                  variant="outline"
                                                  className="h-7 text-xs"
                                                  onClick={() => handleStatusTransition(item, 'archived')}
                                                >
                                                  <Archive className="w-3 h-3 mr-1" />
                                                  Archive
                                                </Button>
                                              )}
                                              {item.status === 'archived' && (
                                                <Button
                                                  size="sm"
                                                  variant="outline"
                                                  className="h-7 text-xs"
                                                  onClick={() => handleStatusTransition(item, 'published')}
                                                >
                                                  <RotateCcw className="w-3 h-3 mr-1" />
                                                  Restore
                                                </Button>
                                              )}
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                className="h-7 text-xs text-destructive hover:text-destructive"
                                                onClick={() => handleDelete(item)}
                                              >
                                                <Trash2 className="w-3 h-3 mr-1" />
                                                Delete
                                              </Button>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}

        {/* Upload / Edit Material Modal */}
        <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
          <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingMaterial ? 'Edit Course Material' : 'Upload Course Material'}</DialogTitle>
              <DialogDescription>
                Scoped to your active subject allocation and automatically distributed to enrolled students on publish.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {!editingMaterial && (
                <div className="space-y-1.5">
                  <Label>Allocated Subject & Student Group</Label>
                  <Select value={formTsaId} onValueChange={setFormTsaId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select allocation" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      {teacherAllocations.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.subject?.code} – {a.subject?.name} (Tech {a.technology_code} Sem {a.semester}
                          {a.batch_ref?.batch_code || a.batch ? ` • Batch ${a.batch_ref?.batch_code || a.batch}` : ''}
                          {a.section ? ` Sec ${a.section.section_code}` : ''})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="material-title">Title</Label>
                  <Input
                    id="material-title"
                    placeholder="e.g. Lecture 02: Relational Algebra"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Material Type</Label>
                  <Select value={formType} onValueChange={(v) => setFormType(v as CourseMaterialType)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      {Object.entries(MATERIAL_TYPE_LABELS).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="material-chapter">Chapter / Unit</Label>
                  <Input
                    id="material-chapter"
                    placeholder="e.g. Chapter 1: Database Fundamentals"
                    value={formChapter}
                    onChange={(e) => setFormChapter(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="material-topic">Topic</Label>
                  <Input
                    id="material-topic"
                    placeholder="e.g. ER Model & Keys"
                    value={formTopic}
                    onChange={(e) => setFormTopic(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="material-description">Description / Notes</Label>
                <Textarea
                  id="material-description"
                  rows={3}
                  placeholder="Summary, key takeaways, or reading instructions..."
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="material-file" className="flex items-center gap-1.5">
                  <FileUp className="w-4 h-4 text-primary" />
                  Resource File (PDF, PPTX, DOCX, TXT, Image, ZIP — max 25 MB)
                </Label>
                <Input
                  id="material-file"
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.md,.zip,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => setFormFile(e.target.files?.[0] || null)}
                />
                {formFile ? (
                  <p className="text-xs text-muted-foreground">
                    Selected: {formFile.name} ({formatFileSize(formFile.size)})
                  </p>
                ) : editingMaterial?.attachment_name ? (
                  <p className="text-xs text-muted-foreground">
                    Current file: {editingMaterial.attachment_name}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="material-url">Reference Link URL (optional unless Reference Link type)</Label>
                <Input
                  id="material-url"
                  type="url"
                  placeholder="https://..."
                  value={formExternalUrl}
                  onChange={(e) => setFormExternalUrl(e.target.value)}
                />
              </div>

              {(!editingMaterial || editingMaterial.status === 'draft') && (
                <div className="space-y-1.5">
                  <Label>Publication Status</Label>
                  <Select value={formStatus} onValueChange={(v) => setFormStatus(v as 'draft' | 'published')}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      <SelectItem value="published">Publish Immediately (Distribute & Notify Students)</SelectItem>
                      <SelectItem value="draft">Save as Draft</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={savingForm}>
                Cancel
              </Button>
              <Button
                onClick={handleSaveMaterial}
                disabled={savingForm}
                className="gradient-primary text-primary-foreground"
              >
                {savingForm && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                {editingMaterial ? 'Save Changes' : formStatus === 'published' ? 'Publish Material' : 'Save Draft'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
};

export default CourseMaterials;

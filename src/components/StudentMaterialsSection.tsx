import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCourseMaterials } from '@/hooks/useCourseMaterials';
import { formatFileSize } from '@/lib/coursework-utils';
import {
  groupMaterialsBySubjectChapterTopic,
  isValidHttpUrl,
  MATERIAL_TYPE_BADGES,
  MATERIAL_TYPE_LABELS,
  type CourseMaterialType,
} from '@/lib/course-materials-utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export const StudentMaterialsSection = () => {
  const { materials, loading, openMaterialAttachment } = useCourseMaterials();

  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [chapterFilter, setChapterFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | CourseMaterialType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const subjects = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const m of materials) {
      if (m.subject && !map.has(m.subject_id)) {
        map.set(m.subject_id, {
          id: m.subject_id,
          code: m.subject.code,
          name: m.subject.name,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [materials]);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    for (const m of materials) {
      if (subjectFilter === 'all' || m.subject_id === subjectFilter) {
        set.add(m.chapter);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [materials, subjectFilter]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (subjectFilter !== 'all' && m.subject_id !== subjectFilter) return false;
      if (chapterFilter !== 'all' && m.chapter !== chapterFilter) return false;
      if (typeFilter !== 'all' && m.material_type !== typeFilter) return false;
      if (q) {
        const hay = `${m.title} ${m.description || ''} ${m.chapter} ${m.topic} ${m.subject?.code || ''} ${m.subject?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [materials, subjectFilter, chapterFilter, typeFilter, searchQuery]);

  const grouped = useMemo(() => groupMaterialsBySubjectChapterTopic(filtered), [filtered]);

  const handleDownload = async (key: string) => {
    try {
      await openMaterialAttachment(key);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to download course material');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Published Resources</p>
            <p className="text-xl font-bold text-primary">{materials.length}</p>
          </CardContent>
        </Card>
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Subjects Covered</p>
            <p className="text-xl font-bold text-foreground">{subjects.length}</p>
          </CardContent>
        </Card>
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Notes & Files</p>
            <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {materials.filter((m) => Boolean(m.attachment_key)).length}
            </p>
          </CardContent>
        </Card>
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Reference Links</p>
            <p className="text-xl font-bold text-indigo-600 dark:text-indigo-400">
              {materials.filter((m) => Boolean(m.external_url)).length}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="glass-card">
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
            <Input
              placeholder="Search title, chapter, topic..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <Select
            value={subjectFilter}
            onValueChange={(v) => {
              setSubjectFilter(v);
              setChapterFilter('all');
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="All Subjects" />
            </SelectTrigger>
            <SelectContent className="bg-popover border shadow-lg z-50">
              <SelectItem value="all">All Subjects</SelectItem>
              {subjects.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.code} – {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={chapterFilter} onValueChange={setChapterFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All Chapters" />
            </SelectTrigger>
            <SelectContent className="bg-popover border shadow-lg z-50">
              <SelectItem value="all">All Chapters</SelectItem>
              {chapters.map((chap) => (
                <SelectItem key={chap} value={chap}>
                  {chap}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as any)}>
            <SelectTrigger>
              <SelectValue placeholder="All Resource Types" />
            </SelectTrigger>
            <SelectContent className="bg-popover border shadow-lg z-50">
              <SelectItem value="all">All Resource Types</SelectItem>
              {Object.entries(MATERIAL_TYPE_LABELS).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Organized by Subject -> Chapter -> Topic */}
      {grouped.length === 0 ? (
        <Card className="glass-card rounded-2xl">
          <CardContent className="py-12 text-center">
            <BookOpen className="w-10 h-10 text-muted-foreground/50 mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground">No study materials found</p>
            <p className="text-xs text-muted-foreground mt-1">
              Course notes, slides, lab manuals, and reference links published by your instructors will appear here automatically.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {grouped.map((subjectGroup) => (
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

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {topicGroup.items.map((item) => {
                              const typeBadge =
                                MATERIAL_TYPE_BADGES[item.material_type] || MATERIAL_TYPE_BADGES.lecture_note;
                              const typeLabel =
                                MATERIAL_TYPE_LABELS[item.material_type] || item.material_type;
                              return (
                                <div
                                  key={item.id}
                                  className="p-3.5 rounded-xl border border-border/70 bg-muted/25 flex flex-col justify-between gap-2.5"
                                >
                                  <div className="space-y-1.5">
                                    <div className="flex items-start justify-between gap-2">
                                      <h4 className="text-sm font-semibold text-foreground leading-snug">
                                        {item.title}
                                      </h4>
                                      <Badge variant="outline" className={`text-[10px] shrink-0 ${typeBadge}`}>
                                        {typeLabel}
                                      </Badge>
                                    </div>
                                    {item.description && (
                                      <p className="text-xs text-muted-foreground line-clamp-2">
                                        {item.description}
                                      </p>
                                    )}
                                    <p className="text-[11px] text-muted-foreground">
                                      By {item.teacher?.profile?.full_name || 'Instructor'} •{' '}
                                      {item.published_at
                                        ? format(new Date(item.published_at), 'dd MMM yyyy')
                                        : format(new Date(item.updated_at), 'dd MMM yyyy')}
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    {item.attachment_key && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 text-xs"
                                        onClick={() => handleDownload(item.attachment_key!)}
                                      >
                                        <Download className="w-3.5 h-3.5 mr-1.5" />
                                        {item.attachment_name || 'Download Resource'}
                                        {item.attachment_size ? ` (${formatFileSize(item.attachment_size)})` : ''}
                                      </Button>
                                    )}
                                    {item.external_url && isValidHttpUrl(item.external_url) && (
                                      <Button size="sm" variant="secondary" className="h-7 text-xs" asChild>
                                        <a href={item.external_url} target="_blank" rel="noopener noreferrer">
                                          <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                                          Open Reference Link
                                        </a>
                                      </Button>
                                    )}
                                    {!item.attachment_key && !item.external_url && (
                                      <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                                        <FileText className="w-3 h-3" /> Metadata only
                                      </span>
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
    </div>
  );
};

export default StudentMaterialsSection;

export type CourseMaterialType =
  | 'lecture_note'
  | 'pdf'
  | 'presentation'
  | 'lab_manual'
  | 'reference_link';

export type CourseMaterialStatus = 'draft' | 'published' | 'archived';

export const MATERIAL_TYPE_LABELS: Record<CourseMaterialType, string> = {
  lecture_note: 'Lecture Note',
  pdf: 'PDF Document',
  presentation: 'Presentation',
  lab_manual: 'Lab Manual',
  reference_link: 'Reference Link',
};

export const MATERIAL_TYPE_BADGES: Record<CourseMaterialType, string> = {
  lecture_note: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
  pdf: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
  presentation: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  lab_manual: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  reference_link: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
};

export function isValidHttpUrl(raw?: string | null): boolean {
  if (!raw || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface MaterialGroupInput {
  id: string;
  subject_id: string;
  chapter: string;
  topic: string;
  subject?: {
    id: string;
    code: string;
    name: string;
  } | null;
}

export interface TopicMaterialsGroup<T extends MaterialGroupInput> {
  topic: string;
  items: T[];
}

export interface ChapterMaterialsGroup<T extends MaterialGroupInput> {
  chapter: string;
  topics: TopicMaterialsGroup<T>[];
  count: number;
}

export interface SubjectMaterialsGroup<T extends MaterialGroupInput> {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  chapters: ChapterMaterialsGroup<T>[];
  totalCount: number;
}

export function groupMaterialsBySubjectChapterTopic<T extends MaterialGroupInput>(
  materials: T[],
): SubjectMaterialsGroup<T>[] {
  const subjectMap = new Map<
    string,
    {
      subjectId: string;
      subjectCode: string;
      subjectName: string;
      chapterMap: Map<string, Map<string, T[]>>;
      totalCount: number;
    }
  >();

  for (const item of materials) {
    const subjectId = item.subject_id;
    const subjectCode = item.subject?.code || 'SUBJ';
    const subjectName = item.subject?.name || 'Subject';
    const chapter = item.chapter?.trim() || 'General';
    const topic = item.topic?.trim() || 'Overview';

    if (!subjectMap.has(subjectId)) {
      subjectMap.set(subjectId, {
        subjectId,
        subjectCode,
        subjectName,
        chapterMap: new Map(),
        totalCount: 0,
      });
    }

    const subjEntry = subjectMap.get(subjectId)!;
    subjEntry.totalCount += 1;

    if (!subjEntry.chapterMap.has(chapter)) {
      subjEntry.chapterMap.set(chapter, new Map());
    }
    const topicMap = subjEntry.chapterMap.get(chapter)!;

    if (!topicMap.has(topic)) {
      topicMap.set(topic, []);
    }
    topicMap.get(topic)!.push(item);
  }

  return Array.from(subjectMap.values())
    .sort((a, b) => a.subjectCode.localeCompare(b.subjectCode))
    .map((subj) => {
      const chapters: ChapterMaterialsGroup<T>[] = Array.from(subj.chapterMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([chapter, topicMap]) => {
          const topics: TopicMaterialsGroup<T>[] = Array.from(topicMap.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([topic, items]) => ({ topic, items }));
          const count = topics.reduce((sum, t) => sum + t.items.length, 0);
          return { chapter, topics, count };
        });

      return {
        subjectId: subj.subjectId,
        subjectCode: subj.subjectCode,
        subjectName: subj.subjectName,
        chapters,
        totalCount: subj.totalCount,
      };
    });
}

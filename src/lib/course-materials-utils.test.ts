import { describe, it, expect } from 'vitest';
import { groupMaterialsBySubjectChapterTopic, isValidHttpUrl } from './course-materials-utils';

describe('course-materials-utils', () => {
  it('validates http(s) URLs strictly and rejects javascript: or malformed schemes', () => {
    expect(isValidHttpUrl('https://developer.mozilla.org/en-US/docs/Web')).toBe(true);
    expect(isValidHttpUrl('http://example.com/manual.pdf')).toBe(true);
    expect(isValidHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isValidHttpUrl('ftp://files.example.com/notes')).toBe(false);
    expect(isValidHttpUrl('')).toBe(false);
  });

  it('organizes materials hierarchically by subject, chapter, and topic', () => {
    const grouped = groupMaterialsBySubjectChapterTopic([
      {
        id: 'm1',
        subject_id: 's1',
        chapter: 'Chapter 2: Normalization',
        topic: '3NF & BCNF',
        subject: { id: 's1', code: '21011', name: 'Database Systems' },
      },
      {
        id: 'm2',
        subject_id: 's1',
        chapter: 'Chapter 1: ER Modeling',
        topic: 'Entities & Relationships',
        subject: { id: 's1', code: '21011', name: 'Database Systems' },
      },
      {
        id: 'm3',
        subject_id: 's1',
        chapter: 'Chapter 2: Normalization',
        topic: 'Functional Dependencies',
        subject: { id: 's1', code: '21011', name: 'Database Systems' },
      },
    ]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].subjectCode).toBe('21011');
    expect(grouped[0].totalCount).toBe(3);
    expect(grouped[0].chapters.map((c) => c.chapter)).toEqual([
      'Chapter 1: ER Modeling',
      'Chapter 2: Normalization',
    ]);
    expect(grouped[0].chapters[1].topics.map((t) => t.topic)).toEqual([
      '3NF & BCNF',
      'Functional Dependencies',
    ]);
  });
});

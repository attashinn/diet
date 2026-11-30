export interface Subject {
  code: string;
  nameEn: string;
  nameBn: string;
  credit: string;
  semester: number;
  type: 'theory' | 'practical' | 'both';
}

export const subjects: Subject[] = [
  {
    code: "21011",
    nameEn: "Engineering Drawing",
    nameBn: "ইঞ্জিনিয়ারিং ড্রয়িং",
    credit: "0-6-2",
    semester: 1,
    type: 'practical'
  },
  {
    code: "25711",
    nameEn: "Bangla-1",
    nameBn: "বাংলা-১",
    credit: "2-0-2",
    semester: 1,
    type: 'theory'
  },
  {
    code: "25712",
    nameEn: "English-1",
    nameBn: "ইংরেজি-১",
    credit: "2-0-2",
    semester: 1,
    type: 'theory'
  },
  {
    code: "25911",
    nameEn: "Mathematics-1",
    nameBn: "গণিত-১",
    credit: "3-0-3",
    semester: 1,
    type: 'theory'
  },
  {
    code: "25912",
    nameEn: "Physics-1",
    nameBn: "পদার্থবিজ্ঞান-১",
    credit: "3-3-4",
    semester: 1,
    type: 'both'
  },
  {
    code: "26211",
    nameEn: "Automobile Fundamentals",
    nameBn: "অটোমোবাইল ফান্ডামেন্টালস",
    credit: "2-3-3",
    semester: 1,
    type: 'both'
  },
  {
    code: "26711",
    nameEn: "Basic Electricity",
    nameBn: "বেসিক ইলেকট্রিসিটি",
    credit: "2-3-3",
    semester: 1,
    type: 'both'
  }
];

export const gradeScale = [
  { min: 80, max: 100, grade: 'A+', point: 4.00 },
  { min: 75, max: 79, grade: 'A', point: 3.75 },
  { min: 70, max: 74, grade: 'A-', point: 3.50 },
  { min: 65, max: 69, grade: 'B+', point: 3.25 },
  { min: 60, max: 64, grade: 'B', point: 3.00 },
  { min: 55, max: 59, grade: 'B-', point: 2.75 },
  { min: 50, max: 54, grade: 'C+', point: 2.50 },
  { min: 45, max: 49, grade: 'C', point: 2.25 },
  { min: 40, max: 44, grade: 'D', point: 2.00 },
  { min: 0, max: 39, grade: 'F', point: 0.00 }
];

export function getGrade(percentage: number) {
  return gradeScale.find(g => percentage >= g.min && percentage <= g.max) || gradeScale[gradeScale.length - 1];
}

export function calculateAttendanceMarks(percentage: number, type: 'theory' | 'practical'): number {
  if (type === 'theory') {
    if (percentage >= 90) return 5;
    if (percentage >= 80) return 4;
    if (percentage >= 70) return 3;
    if (percentage >= 60) return 2;
    return 1;
  } else {
    if (percentage >= 90) return 8;
    if (percentage >= 80) return 7;
    if (percentage >= 70) return 6;
    if (percentage >= 60) return 5;
    return 4;
  }
}

export function isEligibleForExam(attendancePercentage: number): boolean {
  return attendancePercentage >= 80;
}

# Student Progress Hub

অ্যাপটির মূল বৈশিষ্ট্য ও লজিক (প্রদত্ত উপাত্ত অনুযায়ী):
১. ইউজার রোল: শিক্ষক (ডেটা ইনপুট দেবেন) এবং শিক্ষার্থী (শুধুমাত্র নিজের আপডেট দেখবেন)। ২. অ্যাসেসমেন্ট কাঠামো:

তাত্ত্বিক ধারাবাহিক (TC): মিডটার্ম (২০%), ক্লাস টেস্ট (০৬%), কুইজ (০৪%), অ্যাসাইনমেন্ট (০৫%) এবং উপস্থিতি (০৫%)।

ব্যবহারিক ধারাবাহিক (PC): জব/এক্সপেরিমেন্ট (২৫%), রিপোর্ট (০৫%), ওরাল টেস্ট (০৫%), বাড়ির কাজ (০৫%), উপস্থিতি (০৮%) এবং আচরণ (০২%)। ৩. উপস্থিতির হিসাব: তাত্ত্বিক ক্ষেত্রে ৯০%+ উপস্থিতিতে ৫ নম্বর এবং ব্যবহারিক ক্ষেত্রে ৮ নম্বর বরাদ্দ থাকবে।

Laravel App Development Prompt (English):
Project Title: DIET Automobile Engineering Student Assessment & Attendance System

Objective: Build a web-based backend and API using Laravel to manage a mobile app where teachers can input student attendance and marks, and students can view their real-time performance based on BTEB Regulation 2022.

1. Database Schema Requirements:

Users: ID, Name, Email, Password, Role (Admin, Teacher, Student).

Students: ID, Name, Roll, Registration No, Semester, Technology (Automobile).

Subjects: Subject Code (e.g., 26711), Name, Credit (T-P-C structure), Semester.

Attendance Table: Student_ID, Subject_ID, Date, Status (Present/Absent), Type (Theory/Practical).

Marks Table: Student_ID, Subject_ID, TC_Marks (Midterm, CT, Quiz, Assignment, Attendance), PC_Marks (Job, Report, Oral, HW, Attendance, Behavior).

2. Core Functional Logic:

Attendance Calculation: Automatically calculate attendance percentage over the 16-week semester. If attendance < 80%, flag the student as "Not Eligible" for final exams.

Automated Scoring: - TC Attendance: 90%+ = 5 marks, 80-89% = 4 marks.

PC Attendance: 90%+ = 8 marks, 80-89% = 7 marks.

Grade Calculation: Implement logic to calculate GPA using the formula: GPA = Σ (Credit × Grade Point) / Σ Total Credit.

Grading Scale: 80%+ (A+), 75-79% (A), 70-74% (A-), below 40% (F).

3. Features for Teachers:

Dashboard: Select Subject -> Select Section -> Mark Daily Attendance.

Marks Entry: Input marks for Midterm, CT (min 2), Quiz (min 2), and Sessional tasks.

Evaluation Sheet: Generate a PDF/Excel summary similar to the "Basic Electricity (26711)" evaluation sheet provided.

4. Features for Students:

Personal Dashboard: View current attendance percentage for each subject.

Mark View: View marks obtained in TC and PC segments.

Status: "Pass/Fail" indicator based on the 40% minimum criteria in both parts.

5. API Endpoints:

POST /login: Authentication for Teachers and Students.

GET /student/profile: View marks and attendance.

POST /teacher/attendance: Submit daily attendance.

POST /teacher/marks: Submit assessment marks.

আপনার অ্যাপের জন্য প্রয়োজনীয় সাবজেক্ট লিস্ট (১ম পর্ব):
অ্যাপটি সেটআপ করার সময় নিচের সাবজেক্টগুলো ডেটাবেসে যুক্ত করতে হবে:

ইঞ্জিনিয়ারিং ড্রয়িং (২১০১১)

বাংলা-১ (২৫৭১১)

ইংরেজি-১ (২৫৭১২)

গণিত-১ (২৫৯১১)

পদার্থবিজ্ঞান-১ (২৫৯১২)

অটোমোবাইল ফান্ডামেন্টালস (২৬২১১)

বেসিক ইলেকট্রিসিটি (২৬৭১১)

এই প্রোম্পটটি ব্যবহার করে আপনি একটি অত্যন্ত কার্যকর এবং নির্ভুল 'অ্যাসেসমেন্ট অ্যাপ' তৈরি করতে পারবেন যা সরাসরি বিটিইবি (BTEB) এর নিয়ম অনুসরণ করবে।

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://bteb-buddy.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/81f418c0-f661-482d-9e64-a70c97c52e27).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

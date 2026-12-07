import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || '');

async function run() {
  console.log('Applying DIET Official Fee Structure, Merit Scholarships & 18 Bank Slip Fee Heads...');

  // 1. Add is_golden_a_plus column to students
  await sql`
    ALTER TABLE public.students
    ADD COLUMN IF NOT EXISTS is_golden_a_plus boolean NOT NULL DEFAULT false
  `;
  console.log('✓ Ensured students.is_golden_a_plus column');

  // 2. Update technology_fee_structure to match DIET Official Brochure
  // Group A (64 Civil, 67 Electrical, 85 Computer Science):
  //   Admission: 5,000 | Lab/Library/Dev: 5,000 | Board Reg: 2,000
  //   Semester: 19,000 x 8 = 152,000 | Monthly: 2,000 x 48 = 96,000 | Skill Practice: 20,000 (4 x 5,000)
  //   Total Package = 280,000
  // Group B (11 Yarn, 12 Fabric, 13 Wet Processing, 62 Automobile, 70 Mechanical):
  //   Admission: 5,000 | Lab/Library/Dev: 5,000 | Board Reg: 2,000
  //   Semester: 12,700 x 8 = 101,600 | Monthly: 1,800 x 48 = 86,400 | Skill Practice: 20,000 (4 x 5,000)
  //   Total Package = 220,000
  await sql`DELETE FROM public.technology_fee_structure`;
  await sql`
    INSERT INTO public.technology_fee_structure
      (technology_code, fee_group, admission_fee, lab_dev_fee, board_registration_fee,
       semester_fee, monthly_fee, midterm_fee, special_course_total, special_course_installments,
       total_package, is_active)
    VALUES
      ('64', 'A', 5000, 5000, 2000, 19000, 2000, 1000, 20000, 4, 280000, true),
      ('67', 'A', 5000, 5000, 2000, 19000, 2000, 1000, 20000, 4, 280000, true),
      ('85', 'A', 5000, 5000, 2000, 19000, 2000, 1000, 20000, 4, 280000, true),
      ('11', 'B', 5000, 5000, 2000, 12700, 1800, 1000, 20000, 4, 220000, true),
      ('12', 'B', 5000, 5000, 2000, 12700, 1800, 1000, 20000, 4, 220000, true),
      ('13', 'B', 5000, 5000, 2000, 12700, 1800, 1000, 20000, 4, 220000, true),
      ('62', 'B', 5000, 5000, 2000, 12700, 1800, 1000, 20000, 4, 220000, true),
      ('70', 'B', 5000, 5000, 2000, 12700, 1800, 1000, 20000, 4, 220000, true)
  `;
  console.log('✓ Updated technology_fee_structure (Group A = 280,000 BDT, Group B = 220,000 BDT)');

  // 3. Seed DIET Official Merit Scholarship Tiers
  await sql`DELETE FROM public.scholarships`;
  await sql`
    INSERT INTO public.scholarships (name, name_bn, min_gpa, max_gpa, waiver_percentage, description, is_active)
    VALUES
      ('GPA 3.50 - 3.99', 'জিপিএ ৩.৫০-৩.৯৯', 3.50, 3.99, 15, 'DIET Merit Scholarship — 15% Tuition Waiver for SSC GPA 3.50 to 3.99', true),
      ('GPA 4.00 - 4.49', 'জিপিএ ৪.০০-৪.৪৯', 4.00, 4.49, 20, 'DIET Merit Scholarship — 20% Tuition Waiver for SSC GPA 4.00 to 4.49', true),
      ('GPA 4.50 - 4.99', 'জিপিএ ৪.৫০-৪.৯৯', 4.50, 4.99, 25, 'DIET Merit Scholarship — 25% Tuition Waiver for SSC GPA 4.50 to 4.99', true),
      ('GPA 5.00', 'জিপিএ ৫.০০', 5.00, 5.00, 50, 'DIET Merit Scholarship — 50% Tuition Waiver for SSC GPA 5.00', true),
      ('Golden A+', 'গোল্ডেন এ+', 5.00, 5.00, 100, 'DIET Merit Scholarship — 100% Tuition Waiver for Golden A+ in SSC', true)
  `;
  console.log('✓ Seeded 5 DIET Merit Scholarship tiers (15%, 20%, 25%, 50%, 100%)');

  // 4. Seed 18 Official DIET Bank Deposit Slip Fee Heads (SL No. 1-18)
  await sql`DELETE FROM public.fee_heads`;
  await sql`
    INSERT INTO public.fee_heads (name, name_bn, category, display_order, is_active)
    VALUES
      ('Admission Form / Financial Aid Form Fee', 'ভর্তি ফরম / আর্থিক সহায়তা ফরম ফি', 'admission', 1, true),
      ('Admission / Re-admission / Transfer Fee', 'ভর্তি / পুনঃভর্তি / ট্রান্সফার ফি', 'admission', 2, true),
      ('Tuition Fee (Jan-Dec)', 'মাসিক বেতন (জানুয়ারি-ডিসেম্বর)', 'recurring', 3, true),
      ('Semester Fee (1st-8th)', 'সেমিস্টার ফি (১ম-৮ম)', 'recurring', 4, true),
      ('Lab Fee', 'ল্যাব ফি', 'admission', 5, true),
      ('Library Fee', 'লাইব্রেরি ফি', 'admission', 6, true),
      ('Campus Development Fee', 'ক্যাম্পাস উন্নয়ন ফি', 'admission', 7, true),
      ('Exam Fee (Midterm/Re-Midterm/Form Fill Up/Supple/Practical)', 'পরীক্ষা ফি (মিডটার্ম/রি-মিডটার্ম/ফরম ফিলাপ/সাপ্লি/প্র্যাকটিক্যাল)', 'exam', 8, true),
      ('Extra Curricular Activities Fee', 'সহ-শিক্ষা কার্যক্রম ফি', 'miscellaneous', 9, true),
      ('Internship / Dissertation / Industrial Tour Fee', 'ইন্টার্নশিপ / ডিজার্টেশন / ইন্ডাস্ট্রিয়াল ট্যুর ফি', 'miscellaneous', 10, true),
      ('Membership / Convocation', 'সদস্যপদ / সমাবর্তন ফি', 'miscellaneous', 11, true),
      ('Short Course / Skill Package Fee', 'শর্ট কোর্স / স্কিল প্যাকেজ ফি', 'recurring', 12, true),
      ('Transcript / Recommendation / Testimonial / Certificate', 'ট্রান্সক্রিপ্ট / প্রশংসাপত্র / সার্টিফিকেট ফি', 'miscellaneous', 13, true),
      ('ID Card Re-issue / ID Card Ribbon', 'আইডি কার্ড রি-ইস্যু / রিবন ফি', 'miscellaneous', 14, true),
      ('Scout', 'স্কাউট ফি', 'miscellaneous', 15, true),
      ('Registration Fee', 'বোর্ড রেজিস্ট্রেশন ফি', 'admission', 16, true),
      ('Late Fee (Tuition/Semester/Form Fill Up/Attendance)', 'বিলম্ব জরিমানা (বেতন/সেমিস্টার/ফরম ফিলাপ/উপস্থিতি)', 'miscellaneous', 17, true),
      ('Others', 'অন্যান্য ফি', 'miscellaneous', 18, true)
  `;
  console.log('✓ Seeded 18 DIET Bank Deposit Slip fee heads');

  // 5. Update generate_semester_fees to apply student's Merit Scholarship waiver on monthly tuition
  await sql`
    CREATE OR REPLACE FUNCTION public.generate_semester_fees(_student_id uuid, _semester integer)
    RETURNS integer
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
    DECLARE
      v_code text;
      v_struct record;
      v_cfg record;
      v_admission_date date;
      v_admission_gpa numeric;
      v_is_golden boolean := false;
      v_waiver integer := 0;
      v_monthly_net numeric;
      v_sem_start date;
      v_year text;
      v_inserted int := 0;
      v_fee_id uuid;
      v_existing int;
      v_month int;
      v_due date;
      v_board record;
    BEGIN
      IF NOT (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role)) THEN
        RAISE EXCEPTION 'Not authorized';
      END IF;
      IF _semester < 1 OR _semester > 8 THEN RAISE EXCEPTION 'Semester must be 1..8'; END IF;

      v_code := public.resolve_student_tech_code(_student_id);
      IF v_code IS NULL THEN RAISE EXCEPTION 'Could not resolve technology'; END IF;
      SELECT * INTO v_struct FROM public.technology_fee_structure WHERE technology_code = v_code;
      IF NOT FOUND THEN RAISE EXCEPTION 'No fee structure for tech %', v_code; END IF;
      SELECT * INTO v_cfg FROM public.fee_policy_config LIMIT 1;

      SELECT COALESCE(admission_date, CURRENT_DATE), admission_gpa, COALESCE(is_golden_a_plus, false)
        INTO v_admission_date, v_admission_gpa, v_is_golden
        FROM public.students WHERE id = _student_id;

      -- Resolve merit scholarship waiver from admission_gpa & is_golden_a_plus
      IF v_admission_gpa IS NOT NULL THEN
        IF v_is_golden AND v_admission_gpa >= 5.00 THEN
          SELECT COALESCE(MAX(waiver_percentage), 100) INTO v_waiver
          FROM public.scholarships
          WHERE is_active = true AND (name ILIKE '%golden%' OR waiver_percentage = 100);
        ELSE
          SELECT COALESCE(waiver_percentage, 0) INTO v_waiver
          FROM public.scholarships
          WHERE is_active = true
            AND v_admission_gpa >= min_gpa
            AND v_admission_gpa <= max_gpa
            AND name NOT ILIKE '%golden%'
          ORDER BY waiver_percentage DESC
          LIMIT 1;
        END IF;
      END IF;
      v_waiver := COALESCE(v_waiver, 0);
      v_monthly_net := ROUND(v_struct.monthly_fee * (100 - v_waiver) / 100.0, 2);

      v_sem_start := v_admission_date + ((_semester - 1) * 180);
      v_year := to_char(v_sem_start,'YYYY');

      SELECT COUNT(*) INTO v_existing FROM public.student_fees
        WHERE student_id = _student_id AND semester_number = _semester
          AND fee_category IN ('semester','monthly','midterm','board_final','special_course');
      IF v_existing > 0 THEN RETURN 0; END IF;

      -- Semester fee
      v_due := date_trunc('month', v_sem_start)::date + (v_cfg.semester_fee_due_day - 1);
      INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
      VALUES (v_code, _semester, 'semester', v_struct.semester_fee, 'সেমিস্টার ফি '||_semester, v_year, v_due)
      RETURNING id INTO v_fee_id;
      INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, waiver_percentage, due_date, status, fee_category, semester_number)
      VALUES (_student_id, v_fee_id, v_struct.semester_fee, v_struct.semester_fee, 0, v_due, 'pending', 'semester', _semester);
      v_inserted := v_inserted + 1;

      -- 6 monthly tuitions (with Merit Scholarship waiver applied)
      FOR v_month IN 1..6 LOOP
        v_due := date_trunc('month', v_sem_start + ((v_month-1) * 30))::date + (v_cfg.monthly_fee_due_day - 1);
        INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
        VALUES (v_code, _semester, 'monthly', v_struct.monthly_fee,
                'মাসিক বেতন (সেম '||_semester||' মাস '||v_month||')', v_year, v_due)
        RETURNING id INTO v_fee_id;
        INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, waiver_percentage, due_date, status, fee_category, semester_number, month_number)
        VALUES (
          _student_id,
          v_fee_id,
          v_monthly_net,
          v_struct.monthly_fee,
          v_waiver,
          v_due,
          CASE WHEN v_monthly_net = 0 THEN 'paid' ELSE 'pending' END,
          'monthly',
          _semester,
          ((_semester-1)*6)+v_month
        );
        v_inserted := v_inserted + 1;
      END LOOP;

      -- Midterm
      v_due := v_sem_start + 90;
      INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
      VALUES (v_code, _semester, 'midterm', v_struct.midterm_fee, 'মিড-টার্ম পরীক্ষার ফি (সেম '||_semester||')', v_year, v_due)
      RETURNING id INTO v_fee_id;
      INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, waiver_percentage, due_date, status, fee_category, semester_number)
      VALUES (_student_id, v_fee_id, v_struct.midterm_fee, v_struct.midterm_fee, 0, v_due, 'pending', 'midterm', _semester);
      v_inserted := v_inserted + 1;

      -- Special course / Skill Practice installment (sem 1..4)
      IF _semester = ANY (v_cfg.special_course_semesters) THEN
        DECLARE v_sc_amt numeric := v_struct.special_course_total / v_struct.special_course_installments;
        BEGIN
          v_due := v_sem_start + 150;
          INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
          VALUES (v_code, _semester, 'special_course', v_sc_amt, 'স্কিল প্র্যাকটিস কিস্তি ('||_semester||'/'||v_struct.special_course_installments||')', v_year, v_due)
          RETURNING id INTO v_fee_id;
          INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, waiver_percentage, due_date, status, fee_category, semester_number)
          VALUES (_student_id, v_fee_id, v_sc_amt, v_sc_amt, 0, v_due, 'pending', 'special_course', _semester);
          v_inserted := v_inserted + 1;
        END;
      END IF;

      -- Board final if configured
      SELECT * INTO v_board FROM public.board_final_exam_fees
        WHERE technology_code = v_code AND semester = _semester AND is_active = true
        ORDER BY created_at DESC LIMIT 1;
      IF FOUND THEN
        v_due := COALESCE(v_board.due_date, v_sem_start + 165);
        INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
        VALUES (v_code, _semester, 'board_final', v_board.amount, 'বোর্ড ফাইনাল পরীক্ষার ফি (সেম '||_semester||')', v_year, v_due)
        RETURNING id INTO v_fee_id;
        INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, waiver_percentage, due_date, status, fee_category, semester_number)
        VALUES (_student_id, v_fee_id, v_board.amount, v_board.amount, 0, v_due, 'pending', 'board_final', _semester);
        v_inserted := v_inserted + 1;
      END IF;

      RETURN v_inserted;
    END;
    $$
  `;
  console.log('✓ Updated generate_semester_fees RPC with automatic Merit Scholarship waiver');
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});

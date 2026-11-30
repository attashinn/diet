export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          id: string
          ip_address: string | null
          target_id: string | null
          target_type: string | null
          user_id: string | null
          user_name: string | null
          user_role: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          target_id?: string | null
          target_type?: string | null
          user_id?: string | null
          user_name?: string | null
          user_role?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          target_id?: string | null
          target_type?: string | null
          user_id?: string | null
          user_name?: string | null
          user_role?: string | null
        }
        Relationships: []
      }
      assessment_marks: {
        Row: {
          created_at: string
          grand_total: number | null
          id: string
          pc_attendance: number | null
          pc_behavior: number | null
          pc_homework: number | null
          pc_job: number | null
          pc_oral: number | null
          pc_report: number | null
          pc_total: number | null
          semester: number
          student_id: string
          subject_id: string
          tc_assignment: number | null
          tc_attendance: number | null
          tc_class_test: number | null
          tc_midterm: number | null
          tc_quiz: number | null
          tc_total: number | null
          teacher_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          grand_total?: number | null
          id?: string
          pc_attendance?: number | null
          pc_behavior?: number | null
          pc_homework?: number | null
          pc_job?: number | null
          pc_oral?: number | null
          pc_report?: number | null
          pc_total?: number | null
          semester: number
          student_id: string
          subject_id: string
          tc_assignment?: number | null
          tc_attendance?: number | null
          tc_class_test?: number | null
          tc_midterm?: number | null
          tc_quiz?: number | null
          tc_total?: number | null
          teacher_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          grand_total?: number | null
          id?: string
          pc_attendance?: number | null
          pc_behavior?: number | null
          pc_homework?: number | null
          pc_job?: number | null
          pc_oral?: number | null
          pc_report?: number | null
          pc_total?: number | null
          semester?: number
          student_id?: string
          subject_id?: string
          tc_assignment?: number | null
          tc_attendance?: number | null
          tc_class_test?: number | null
          tc_midterm?: number | null
          tc_quiz?: number | null
          tc_total?: number | null
          teacher_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_marks_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_marks_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_marks_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance: {
        Row: {
          created_at: string
          date: string
          id: string
          recorded_by: string | null
          status: string
          student_id: string
          subject_id: string
        }
        Insert: {
          created_at?: string
          date: string
          id?: string
          recorded_by?: string | null
          status: string
          student_id: string
          subject_id: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          recorded_by?: string | null
          status?: string
          student_id?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      board_final_exam_fees: {
        Row: {
          academic_year: string | null
          amount: number
          created_at: string
          due_date: string | null
          id: string
          is_active: boolean
          semester: number
          technology_code: string
          updated_at: string
        }
        Insert: {
          academic_year?: string | null
          amount?: number
          created_at?: string
          due_date?: string | null
          id?: string
          is_active?: boolean
          semester: number
          technology_code: string
          updated_at?: string
        }
        Update: {
          academic_year?: string | null
          amount?: number
          created_at?: string
          due_date?: string | null
          id?: string
          is_active?: boolean
          semester?: number
          technology_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      custom_invoice_assignments: {
        Row: {
          created_at: string
          id: string
          invoice_id: string
          student_fee_id: string | null
          student_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          invoice_id: string
          student_fee_id?: string | null
          student_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invoice_id?: string
          student_fee_id?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_invoice_assignments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "custom_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_invoice_assignments_student_fee_id_fkey"
            columns: ["student_fee_id"]
            isOneToOne: false
            referencedRelation: "student_fees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_invoice_assignments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_invoices: {
        Row: {
          amount: number
          batch: string | null
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          semester: number | null
          technology_code: string | null
          title: string
          updated_at: string
        }
        Insert: {
          amount: number
          batch?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          semester?: number | null
          technology_code?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          amount?: number
          batch?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          semester?: number | null
          technology_code?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      fee_heads: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          display_order: number | null
          id: string
          is_active: boolean | null
          name: string
          name_bn: string
          updated_at: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          name: string
          name_bn: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          name?: string
          name_bn?: string
          updated_at?: string
        }
        Relationships: []
      }
      fee_policy_config: {
        Row: {
          created_at: string
          default_board_final_fee: number
          id: string
          monthly_fee_due_day: number
          semester_fee_due_day: number
          singleton: boolean
          special_course_semesters: number[]
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_board_final_fee?: number
          id?: string
          monthly_fee_due_day?: number
          semester_fee_due_day?: number
          singleton?: boolean
          special_course_semesters?: number[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_board_final_fee?: number
          id?: string
          monthly_fee_due_day?: number
          semester_fee_due_day?: number
          singleton?: boolean
          special_course_semesters?: number[]
          updated_at?: string
        }
        Relationships: []
      }
      fees: {
        Row: {
          academic_year: string | null
          amount: number
          batch: string | null
          created_at: string
          deadline: string | null
          description: string | null
          fee_type: string
          id: string
          is_active: boolean | null
          semester: number
          technology_code: string
          updated_at: string
        }
        Insert: {
          academic_year?: string | null
          amount?: number
          batch?: string | null
          created_at?: string
          deadline?: string | null
          description?: string | null
          fee_type: string
          id?: string
          is_active?: boolean | null
          semester: number
          technology_code: string
          updated_at?: string
        }
        Update: {
          academic_year?: string | null
          amount?: number
          batch?: string | null
          created_at?: string
          deadline?: string | null
          description?: string | null
          fee_type?: string
          id?: string
          is_active?: boolean | null
          semester?: number
          technology_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      late_fine_rules: {
        Row: {
          amount: number
          created_at: string
          fee_type: string
          fine_type: string
          grace_days: number
          id: string
          is_active: boolean
          max_fine: number | null
          technology_code: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          fee_type: string
          fine_type: string
          grace_days?: number
          id?: string
          is_active?: boolean
          max_fine?: number | null
          technology_code?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          fee_type?: string
          fine_type?: string
          grace_days?: number
          id?: string
          is_active?: boolean
          max_fine?: number | null
          technology_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      ledger_entries: {
        Row: {
          amount: number
          category: string
          created_at: string
          description: string | null
          entry_date: string
          entry_type: string
          id: string
          recorded_by: string | null
          reference_id: string | null
          reference_type: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          category: string
          created_at?: string
          description?: string | null
          entry_date?: string
          entry_type: string
          id?: string
          recorded_by?: string | null
          reference_id?: string | null
          reference_type?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          description?: string | null
          entry_date?: string
          entry_type?: string
          id?: string
          recorded_by?: string | null
          reference_id?: string | null
          reference_type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean | null
          message: string
          reference_id: string | null
          reference_type: string | null
          scheduled_for: string | null
          sent_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean | null
          message: string
          reference_id?: string | null
          reference_type?: string | null
          scheduled_for?: string | null
          sent_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean | null
          message?: string
          reference_id?: string | null
          reference_type?: string | null
          scheduled_for?: string | null
          sent_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          bank_name: string | null
          created_at: string
          gateway_reference: string | null
          id: string
          notes: string | null
          payment_date: string
          payment_method: string
          receipt_number: string | null
          recorded_by: string | null
          student_fee_id: string
          student_id: string
          transaction_id: string | null
        }
        Insert: {
          amount: number
          bank_name?: string | null
          created_at?: string
          gateway_reference?: string | null
          id?: string
          notes?: string | null
          payment_date?: string
          payment_method: string
          receipt_number?: string | null
          recorded_by?: string | null
          student_fee_id: string
          student_id: string
          transaction_id?: string | null
        }
        Update: {
          amount?: number
          bank_name?: string | null
          created_at?: string
          gateway_reference?: string | null
          id?: string
          notes?: string | null
          payment_date?: string
          payment_method?: string
          receipt_number?: string | null
          recorded_by?: string | null
          student_fee_id?: string
          student_id?: string
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_student_fee_id_fkey"
            columns: ["student_fee_id"]
            isOneToOne: false
            referencedRelation: "student_fees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          phone: string | null
          role: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          phone?: string | null
          role: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          phone?: string | null
          role?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      realtime_anomaly_rules: {
        Row: {
          alert_admins: boolean
          cooldown_minutes: number
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          match_type: string
          name: string
          pattern: string
          severity: string
          updated_at: string
        }
        Insert: {
          alert_admins?: boolean
          cooldown_minutes?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          match_type?: string
          name: string
          pattern: string
          severity?: string
          updated_at?: string
        }
        Update: {
          alert_admins?: boolean
          cooldown_minutes?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          match_type?: string
          name?: string
          pattern?: string
          severity?: string
          updated_at?: string
        }
        Relationships: []
      }
      realtime_subscription_audit: {
        Row: {
          allowed: boolean
          created_at: string
          id: string
          ip_address: string | null
          reason: string | null
          topic: string
          user_id: string | null
        }
        Insert: {
          allowed: boolean
          created_at?: string
          id?: string
          ip_address?: string | null
          reason?: string | null
          topic: string
          user_id?: string | null
        }
        Update: {
          allowed?: boolean
          created_at?: string
          id?: string
          ip_address?: string | null
          reason?: string | null
          topic?: string
          user_id?: string | null
        }
        Relationships: []
      }
      routines: {
        Row: {
          batch_id: string
          created_at: string
          day_of_week: number
          end_time: string
          id: string
          is_active: boolean | null
          room_number: string | null
          semester: number
          start_time: string
          subject_id: string | null
          teacher_id: string | null
          technology_code: string
          updated_at: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          day_of_week: number
          end_time: string
          id?: string
          is_active?: boolean | null
          room_number?: string | null
          semester: number
          start_time: string
          subject_id?: string | null
          teacher_id?: string | null
          technology_code: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          day_of_week?: number
          end_time?: string
          id?: string
          is_active?: boolean | null
          room_number?: string | null
          semester?: number
          start_time?: string
          subject_id?: string | null
          teacher_id?: string | null
          technology_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "routines_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routines_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      scholarships: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          max_gpa: number
          min_gpa: number
          name: string
          name_bn: string
          updated_at: string
          waiver_percentage: number
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          max_gpa: number
          min_gpa: number
          name: string
          name_bn: string
          updated_at?: string
          waiver_percentage: number
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          max_gpa?: number
          min_gpa?: number
          name?: string
          name_bn?: string
          updated_at?: string
          waiver_percentage?: number
        }
        Relationships: []
      }
      student_fees: {
        Row: {
          amount_due: number
          amount_paid: number
          created_at: string
          due_date: string | null
          fee_category: string | null
          fee_id: string
          id: string
          is_restricted: boolean | null
          late_fine_amount: number
          late_fine_calculated_at: string | null
          month_number: number | null
          notes: string | null
          original_amount: number | null
          paid_date: string | null
          payment_method: string | null
          recorded_by: string | null
          semester_number: number | null
          status: string
          student_id: string
          transaction_id: string | null
          updated_at: string
          waiver_percentage: number | null
        }
        Insert: {
          amount_due?: number
          amount_paid?: number
          created_at?: string
          due_date?: string | null
          fee_category?: string | null
          fee_id: string
          id?: string
          is_restricted?: boolean | null
          late_fine_amount?: number
          late_fine_calculated_at?: string | null
          month_number?: number | null
          notes?: string | null
          original_amount?: number | null
          paid_date?: string | null
          payment_method?: string | null
          recorded_by?: string | null
          semester_number?: number | null
          status?: string
          student_id: string
          transaction_id?: string | null
          updated_at?: string
          waiver_percentage?: number | null
        }
        Update: {
          amount_due?: number
          amount_paid?: number
          created_at?: string
          due_date?: string | null
          fee_category?: string | null
          fee_id?: string
          id?: string
          is_restricted?: boolean | null
          late_fine_amount?: number
          late_fine_calculated_at?: string | null
          month_number?: number | null
          notes?: string | null
          original_amount?: number | null
          paid_date?: string | null
          payment_method?: string | null
          recorded_by?: string | null
          semester_number?: number | null
          status?: string
          student_id?: string
          transaction_id?: string | null
          updated_at?: string
          waiver_percentage?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "student_fees_fee_id_fkey"
            columns: ["fee_id"]
            isOneToOne: false
            referencedRelation: "fees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_fees_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_fees_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_scholarships: {
        Row: {
          admission_gpa: number
          applied_percentage: number
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          notes: string | null
          scholarship_id: string
          status: string | null
          student_id: string
          updated_at: string
        }
        Insert: {
          admission_gpa: number
          applied_percentage: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          scholarship_id: string
          status?: string | null
          student_id: string
          updated_at?: string
        }
        Update: {
          admission_gpa?: number
          applied_percentage?: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          scholarship_id?: string
          status?: string | null
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_scholarships_scholarship_id_fkey"
            columns: ["scholarship_id"]
            isOneToOne: false
            referencedRelation: "scholarships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_scholarships_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          address: string | null
          admission_date: string | null
          admission_gpa: number | null
          batch: string | null
          created_at: string
          date_of_birth: string | null
          deleted_at: string | null
          diploma_registration: string | null
          father_name: string | null
          gender: string | null
          guardian_name: string | null
          guardian_phone: string | null
          id: string
          is_deleted: boolean | null
          mother_name: string | null
          permanent_address: string | null
          personal_email: string | null
          profile_id: string | null
          registration_number: string | null
          roll_number: string
          semester: number | null
          ssc_board: string | null
          ssc_group: string | null
          ssc_passing_year: string | null
          ssc_registration: string | null
          ssc_roll: string | null
          student_contract: string | null
          student_id_diploma: string | null
          technology: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          admission_date?: string | null
          admission_gpa?: number | null
          batch?: string | null
          created_at?: string
          date_of_birth?: string | null
          deleted_at?: string | null
          diploma_registration?: string | null
          father_name?: string | null
          gender?: string | null
          guardian_name?: string | null
          guardian_phone?: string | null
          id?: string
          is_deleted?: boolean | null
          mother_name?: string | null
          permanent_address?: string | null
          personal_email?: string | null
          profile_id?: string | null
          registration_number?: string | null
          roll_number: string
          semester?: number | null
          ssc_board?: string | null
          ssc_group?: string | null
          ssc_passing_year?: string | null
          ssc_registration?: string | null
          ssc_roll?: string | null
          student_contract?: string | null
          student_id_diploma?: string | null
          technology?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          admission_date?: string | null
          admission_gpa?: number | null
          batch?: string | null
          created_at?: string
          date_of_birth?: string | null
          deleted_at?: string | null
          diploma_registration?: string | null
          father_name?: string | null
          gender?: string | null
          guardian_name?: string | null
          guardian_phone?: string | null
          id?: string
          is_deleted?: boolean | null
          mother_name?: string | null
          permanent_address?: string | null
          personal_email?: string | null
          profile_id?: string | null
          registration_number?: string | null
          roll_number?: string
          semester?: number | null
          ssc_board?: string | null
          ssc_group?: string | null
          ssc_passing_year?: string | null
          ssc_registration?: string | null
          ssc_roll?: string | null
          student_contract?: string | null
          student_id_diploma?: string | null
          technology?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subjects: {
        Row: {
          code: string
          created_at: string
          credit_practical: number | null
          credit_theory: number | null
          credit_total: number | null
          id: string
          is_active: boolean | null
          name: string
          name_bn: string | null
          semester: number
          subject_type: string
          technology: string | null
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          credit_practical?: number | null
          credit_theory?: number | null
          credit_total?: number | null
          id?: string
          is_active?: boolean | null
          name: string
          name_bn?: string | null
          semester: number
          subject_type: string
          technology?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          credit_practical?: number | null
          credit_theory?: number | null
          credit_total?: number | null
          id?: string
          is_active?: boolean | null
          name?: string
          name_bn?: string | null
          semester?: number
          subject_type?: string
          technology?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      teacher_attendance: {
        Row: {
          check_in_time: string | null
          check_out_time: string | null
          created_at: string
          date: string
          id: string
          notes: string | null
          punctuality_score: number | null
          routine_id: string
          scheduled_end: string
          scheduled_start: string
          status: string | null
          teacher_id: string
          updated_at: string
        }
        Insert: {
          check_in_time?: string | null
          check_out_time?: string | null
          created_at?: string
          date?: string
          id?: string
          notes?: string | null
          punctuality_score?: number | null
          routine_id: string
          scheduled_end: string
          scheduled_start: string
          status?: string | null
          teacher_id: string
          updated_at?: string
        }
        Update: {
          check_in_time?: string | null
          check_out_time?: string | null
          created_at?: string
          date?: string
          id?: string
          notes?: string | null
          punctuality_score?: number | null
          routine_id?: string
          scheduled_end?: string
          scheduled_start?: string
          status?: string | null
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_attendance_routine_id_fkey"
            columns: ["routine_id"]
            isOneToOne: false
            referencedRelation: "routines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_attendance_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_performance: {
        Row: {
          classes_taken: number | null
          created_at: string
          id: string
          overall_score: number | null
          period_end: string
          period_start: string
          period_type: string
          punctuality_score: number | null
          student_attendance_score: number | null
          student_performance_score: number | null
          teacher_id: string
          total_classes: number | null
          updated_at: string
        }
        Insert: {
          classes_taken?: number | null
          created_at?: string
          id?: string
          overall_score?: number | null
          period_end: string
          period_start: string
          period_type: string
          punctuality_score?: number | null
          student_attendance_score?: number | null
          student_performance_score?: number | null
          teacher_id: string
          total_classes?: number | null
          updated_at?: string
        }
        Update: {
          classes_taken?: number | null
          created_at?: string
          id?: string
          overall_score?: number | null
          period_end?: string
          period_start?: string
          period_type?: string
          punctuality_score?: number | null
          student_attendance_score?: number | null
          student_performance_score?: number | null
          teacher_id?: string
          total_classes?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_performance_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_subject_assignments: {
        Row: {
          batch: string | null
          created_at: string
          id: string
          is_active: boolean | null
          semester: number
          subject_id: string
          teacher_id: string
          technology_code: string
          updated_at: string
        }
        Insert: {
          batch?: string | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          semester: number
          subject_id: string
          teacher_id: string
          technology_code: string
          updated_at?: string
        }
        Update: {
          batch?: string | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          semester?: number
          subject_id?: string
          teacher_id?: string
          technology_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_subject_assignments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_subject_assignments_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teachers: {
        Row: {
          blood_group: string | null
          created_at: string
          deleted_at: string | null
          department: string | null
          designation: string | null
          emergency_contact: string | null
          employee_id: string | null
          google_sites: string | null
          id: string
          is_deleted: boolean | null
          joining_date: string | null
          linkedin_id: string | null
          nid_number: string | null
          profile_id: string | null
          subjects: string[] | null
          system_role: string | null
          updated_at: string
        }
        Insert: {
          blood_group?: string | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          designation?: string | null
          emergency_contact?: string | null
          employee_id?: string | null
          google_sites?: string | null
          id?: string
          is_deleted?: boolean | null
          joining_date?: string | null
          linkedin_id?: string | null
          nid_number?: string | null
          profile_id?: string | null
          subjects?: string[] | null
          system_role?: string | null
          updated_at?: string
        }
        Update: {
          blood_group?: string | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          designation?: string | null
          emergency_contact?: string | null
          employee_id?: string | null
          google_sites?: string | null
          id?: string
          is_deleted?: boolean | null
          joining_date?: string | null
          linkedin_id?: string | null
          nid_number?: string | null
          profile_id?: string | null
          subjects?: string[] | null
          system_role?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teachers_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      technologies: {
        Row: {
          category: string | null
          code: string
          created_at: string
          id: string
          is_active: boolean | null
          name: string
          name_bn: string
          updated_at: string
        }
        Insert: {
          category?: string | null
          code: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          name: string
          name_bn: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          name?: string
          name_bn?: string
          updated_at?: string
        }
        Relationships: []
      }
      technology_fee_structure: {
        Row: {
          admission_fee: number
          board_registration_fee: number
          created_at: string
          fee_group: string
          id: string
          is_active: boolean | null
          lab_dev_fee: number
          midterm_fee: number
          monthly_fee: number
          semester_fee: number
          special_course_installments: number
          special_course_total: number
          technology_code: string
          total_package: number
          updated_at: string
        }
        Insert: {
          admission_fee?: number
          board_registration_fee?: number
          created_at?: string
          fee_group: string
          id?: string
          is_active?: boolean | null
          lab_dev_fee?: number
          midterm_fee?: number
          monthly_fee?: number
          semester_fee?: number
          special_course_installments?: number
          special_course_total?: number
          technology_code: string
          total_package?: number
          updated_at?: string
        }
        Update: {
          admission_fee?: number
          board_registration_fee?: number
          created_at?: string
          fee_group?: string
          id?: string
          is_active?: boolean | null
          lab_dev_fee?: number
          midterm_fee?: number
          monthly_fee?: number
          semester_fee?: number
          special_course_installments?: number
          special_course_total?: number
          technology_code?: string
          total_package?: number
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      audit_realtime_subscription: {
        Args: { _topic: string }
        Returns: boolean
      }
      generate_admission_fees: {
        Args: { _student_id: string }
        Returns: number
      }
      generate_semester_fees: {
        Args: { _semester: number; _student_id: string }
        Returns: number
      }
      get_my_profile_id: { Args: never; Returns: string }
      get_my_teacher_id: { Args: never; Returns: string }
      get_teacher_sensitive_info: {
        Args: { _teacher_id: string }
        Returns: {
          blood_group: string
          emergency_contact: string
          nid_number: string
        }[]
      }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_student_owner: { Args: { _student_id: string }; Returns: boolean }
      log_activity: {
        Args: {
          _action: string
          _details?: Json
          _target_id?: string
          _target_type?: string
        }
        Returns: string
      }
      match_anomaly_rule: {
        Args: { _match_type: string; _pattern: string; _topic: string }
        Returns: boolean
      }
      promote_user_role: {
        Args: { new_role: string; target_user_id: string }
        Returns: boolean
      }
      recompute_student_late_fines: {
        Args: { _student_id: string }
        Returns: undefined
      }
      resolve_student_tech_code: {
        Args: { _student_id: string }
        Returns: string
      }
      student_due_summary: {
        Args: { _student_id: string }
        Returns: {
          category: string
          items_count: number
          outstanding: number
          total_due: number
          total_fine: number
          total_paid: number
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "teacher" | "student" | "accountant"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "teacher", "student", "accountant"],
    },
  },
} as const

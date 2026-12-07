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
      classrooms: {
        Row: {
          building: string | null
          capacity: number | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          room_code: string
          room_type: string
          technology_code: string | null
          updated_at: string
        }
        Insert: {
          building?: string | null
          capacity?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          room_code: string
          room_type: string
          technology_code?: string | null
          updated_at?: string
        }
        Update: {
          building?: string | null
          capacity?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          room_code?: string
          room_type?: string
          technology_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      teacher_availability: {
        Row: {
          created_at: string
          day_of_week: number
          end_time: string
          id: string
          is_active: boolean
          is_available: boolean
          notes: string | null
          start_time: string
          teacher_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          day_of_week: number
          end_time: string
          id?: string
          is_active?: boolean
          is_available?: boolean
          notes?: string | null
          start_time: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          day_of_week?: number
          end_time?: string
          id?: string
          is_active?: boolean
          is_available?: boolean
          notes?: string | null
          start_time?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      routine_generation_runs: {
        Row: {
          batch_id: string | null
          created_at: string
          created_by: string | null
          id: string
          missing_prerequisites: Json
          published_at: string | null
          scheduled_slots: number
          scope_mode: string
          section_id: string | null
          semester: number | null
          session_id: string | null
          status: string
          summary: Json
          technology_code: string | null
          total_required_slots: number
          unsatisfiable_constraints: Json
          unscheduled_slots: number
          updated_at: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          missing_prerequisites?: Json
          published_at?: string | null
          scheduled_slots?: number
          scope_mode: string
          section_id?: string | null
          semester?: number | null
          session_id?: string | null
          status?: string
          summary?: Json
          technology_code?: string | null
          total_required_slots?: number
          unsatisfiable_constraints?: Json
          unscheduled_slots?: number
          updated_at?: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          missing_prerequisites?: Json
          published_at?: string | null
          scheduled_slots?: number
          scope_mode?: string
          section_id?: string | null
          semester?: number | null
          session_id?: string | null
          status?: string
          summary?: Json
          technology_code?: string | null
          total_required_slots?: number
          unsatisfiable_constraints?: Json
          unscheduled_slots?: number
          updated_at?: string
        }
        Relationships: []
      }
      academic_holidays: {
        Row: {
          created_at: string
          description: string | null
          holiday_date: string
          holiday_type: string
          id: string
          is_active: boolean
          session_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          holiday_date: string
          holiday_type?: string
          id?: string
          is_active?: boolean
          session_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          holiday_date?: string
          holiday_type?: string
          id?: string
          is_active?: boolean
          session_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      academic_working_days: {
        Row: {
          day_name: string
          day_of_week: number
          is_working_day: boolean
          sort_order: number
          updated_at: string
        }
        Insert: {
          day_name: string
          day_of_week: number
          is_working_day?: boolean
          sort_order: number
          updated_at?: string
        }
        Update: {
          day_name?: string
          day_of_week?: number
          is_working_day?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      class_periods: {
        Row: {
          created_at: string
          end_time: string
          id: string
          is_active: boolean
          is_break: boolean
          name: string
          period_number: number
          start_time: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          end_time: string
          id?: string
          is_active?: boolean
          is_break?: boolean
          name: string
          period_number: number
          start_time: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_time?: string
          id?: string
          is_active?: boolean
          is_break?: boolean
          name?: string
          period_number?: number
          start_time?: string
          updated_at?: string
        }
        Relationships: []
      }
      academic_batches: {
        Row: {
          batch_code: string
          created_at: string
          current_semester: number
          id: string
          is_active: boolean
          name: string
          session_id: string
          technology_code: string
          updated_at: string
        }
        Insert: {
          batch_code: string
          created_at?: string
          current_semester: number
          id?: string
          is_active?: boolean
          name: string
          session_id: string
          technology_code: string
          updated_at?: string
        }
        Update: {
          batch_code?: string
          created_at?: string
          current_semester?: number
          id?: string
          is_active?: boolean
          name?: string
          session_id?: string
          technology_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      academic_mapping_reviews: {
        Row: {
          created_at: string
          description: string
          details: Json
          entity_id: string | null
          entity_type: string
          id: string
          issue_code: string
          resolved_at: string | null
          secondary_entity_id: string | null
          status: string
        }
        Insert: {
          created_at?: string
          description: string
          details?: Json
          entity_id?: string | null
          entity_type: string
          id?: string
          issue_code: string
          resolved_at?: string | null
          secondary_entity_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          description?: string
          details?: Json
          entity_id?: string | null
          entity_type?: string
          id?: string
          issue_code?: string
          resolved_at?: string | null
          secondary_entity_id?: string | null
          status?: string
        }
        Relationships: []
      }
      academic_sections: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          section_code: string
          semester: number
          session_id: string
          technology_code: string
          updated_at: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          section_code: string
          semester: number
          session_id: string
          technology_code: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          section_code?: string
          semester?: number
          session_id?: string
          technology_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      academic_sessions: {
        Row: {
          code: string
          created_at: string
          end_date: string | null
          end_year: number | null
          id: string
          is_active: boolean
          is_current: boolean
          name: string
          start_date: string | null
          start_year: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          end_date?: string | null
          end_year?: number | null
          id?: string
          is_active?: boolean
          is_current?: boolean
          name: string
          start_date?: string | null
          start_year: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          end_date?: string | null
          end_year?: number | null
          id?: string
          is_active?: boolean
          is_current?: boolean
          name?: string
          start_date?: string | null
          start_year?: number
          updated_at?: string
        }
        Relationships: []
      }
      semesters: {
        Row: {
          code: string
          name: string
          number: number
          sort_order: number
        }
        Insert: {
          code: string
          name: string
          number: number
          sort_order: number
        }
        Update: {
          code?: string
          name?: string
          number?: number
          sort_order?: number
        }
        Relationships: []
      }
      student_subject_enrollments: {
        Row: {
          created_at: string
          enrolled_at: string
          id: string
          semester: number
          session_id: string
          status: string
          student_id: string
          subject_id: string
          subject_offering_id: string
          term_enrollment_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          enrolled_at?: string
          id?: string
          semester: number
          session_id: string
          status?: string
          student_id: string
          subject_id: string
          subject_offering_id: string
          term_enrollment_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          enrolled_at?: string
          id?: string
          semester?: number
          session_id?: string
          status?: string
          student_id?: string
          subject_id?: string
          subject_offering_id?: string
          term_enrollment_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      student_term_enrollments: {
        Row: {
          batch_id: string
          created_at: string
          enrolled_at: string
          id: string
          section_id: string | null
          semester: number
          session_id: string
          status: string
          student_id: string
          technology_code: string
          updated_at: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          enrolled_at?: string
          id?: string
          section_id?: string | null
          semester: number
          session_id: string
          status?: string
          student_id: string
          technology_code: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          enrolled_at?: string
          id?: string
          section_id?: string | null
          semester?: number
          session_id?: string
          status?: string
          student_id?: string
          technology_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      subject_offerings: {
        Row: {
          batch_id: string | null
          created_at: string
          id: string
          is_active: boolean
          practical_block_size: number | null
          section_id: string | null
          semester: number
          session_id: string
          subject_id: string
          technology_code: string
          updated_at: string
          weekly_practical_periods: number | null
          weekly_theory_periods: number | null
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          practical_block_size?: number | null
          section_id?: string | null
          semester: number
          session_id: string
          subject_id: string
          technology_code: string
          updated_at?: string
          weekly_practical_periods?: number | null
          weekly_theory_periods?: number | null
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          practical_block_size?: number | null
          section_id?: string | null
          semester?: number
          session_id?: string
          subject_id?: string
          technology_code?: string
          updated_at?: string
          weekly_practical_periods?: number | null
          weekly_theory_periods?: number | null
        }
        Relationships: []
      }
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
          assignment_manual_override: boolean
          assignment_synced_at: string | null
          assignment_synced_score: number | null
          batch_id: string | null
          correction_reason: string | null
          created_at: string
          extra_component_marks: Json
          grand_total: number | null
          id: string
          is_released: boolean | null
          pc_attendance: number | null
          pc_behavior: number | null
          pc_homework: number | null
          pc_job: number | null
          pc_oral: number | null
          pc_report: number | null
          pc_total: number | null
          practical_exam_marks: number
          remarks: string | null
          section_id: string | null
          semester: number
          session_id: string | null
          sheet_id: string | null
          student_id: string
          subject_id: string
          subject_offering_id: string | null
          tc_assignment: number | null
          tc_attendance: number | null
          tc_class_test: number | null
          tc_midterm: number | null
          tc_quiz: number | null
          tc_total: number | null
          teacher_assignment_id: string | null
          teacher_id: string | null
          theory_exam_marks: number
          updated_at: string
          updated_by: string | null
          workflow_status: string | null
        }
        Insert: {
          assignment_manual_override?: boolean
          assignment_synced_at?: string | null
          assignment_synced_score?: number | null
          batch_id?: string | null
          correction_reason?: string | null
          created_at?: string
          extra_component_marks?: Json
          grand_total?: number | null
          id?: string
          is_released?: boolean | null
          pc_attendance?: number | null
          pc_behavior?: number | null
          pc_homework?: number | null
          pc_job?: number | null
          pc_oral?: number | null
          pc_report?: number | null
          pc_total?: number | null
          practical_exam_marks?: number
          remarks?: string | null
          section_id?: string | null
          semester: number
          session_id?: string | null
          sheet_id?: string | null
          student_id: string
          subject_id: string
          subject_offering_id?: string | null
          tc_assignment?: number | null
          tc_attendance?: number | null
          tc_class_test?: number | null
          tc_midterm?: number | null
          tc_quiz?: number | null
          tc_total?: number | null
          teacher_assignment_id?: string | null
          teacher_id?: string | null
          theory_exam_marks?: number
          updated_at?: string
          updated_by?: string | null
          workflow_status?: string | null
        }
        Update: {
          assignment_manual_override?: boolean
          assignment_synced_at?: string | null
          assignment_synced_score?: number | null
          batch_id?: string | null
          correction_reason?: string | null
          created_at?: string
          extra_component_marks?: Json
          grand_total?: number | null
          id?: string
          is_released?: boolean | null
          pc_attendance?: number | null
          pc_behavior?: number | null
          pc_homework?: number | null
          pc_job?: number | null
          pc_oral?: number | null
          pc_report?: number | null
          pc_total?: number | null
          practical_exam_marks?: number
          remarks?: string | null
          section_id?: string | null
          semester?: number
          session_id?: string | null
          sheet_id?: string | null
          student_id?: string
          subject_id?: string
          subject_offering_id?: string | null
          tc_assignment?: number | null
          tc_attendance?: number | null
          tc_class_test?: number | null
          tc_midterm?: number | null
          tc_quiz?: number | null
          tc_total?: number | null
          teacher_assignment_id?: string | null
          teacher_id?: string | null
          theory_exam_marks?: number
          updated_at?: string
          updated_by?: string | null
          workflow_status?: string | null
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
          batch_id: string | null
          correction_reason: string | null
          created_at: string
          date: string
          id: string
          marked_at: string
          recorded_by: string | null
          remarks: string | null
          routine_id: string | null
          section_id: string | null
          semester: number | null
          session_id: string | null
          status: string
          student_id: string
          subject_id: string
          subject_offering_id: string | null
          technology_code: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          batch_id?: string | null
          correction_reason?: string | null
          created_at?: string
          date: string
          id?: string
          marked_at?: string
          recorded_by?: string | null
          remarks?: string | null
          routine_id?: string | null
          section_id?: string | null
          semester?: number | null
          session_id?: string | null
          status: string
          student_id: string
          subject_id: string
          subject_offering_id?: string | null
          technology_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          batch_id?: string | null
          correction_reason?: string | null
          created_at?: string
          date?: string
          id?: string
          marked_at?: string
          recorded_by?: string | null
          remarks?: string | null
          routine_id?: string | null
          section_id?: string | null
          semester?: number | null
          session_id?: string | null
          status?: string
          student_id?: string
          subject_id?: string
          subject_offering_id?: string | null
          technology_code?: string | null
          updated_at?: string
          updated_by?: string | null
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
      attendance_audit_logs: {
        Row: {
          action: string
          attendance_date: string
          attendance_id: string | null
          changed_at: string
          changed_by_name: string | null
          changed_by_teacher_id: string | null
          changed_by_user_id: string | null
          id: string
          new_remarks: string | null
          new_status: string | null
          previous_remarks: string | null
          previous_status: string | null
          reason: string | null
          routine_id: string | null
          semester: number | null
          student_id: string
          subject_id: string
          technology_code: string | null
        }
        Insert: {
          action: string
          attendance_date: string
          attendance_id?: string | null
          changed_at?: string
          changed_by_name?: string | null
          changed_by_teacher_id?: string | null
          changed_by_user_id?: string | null
          id?: string
          new_remarks?: string | null
          new_status?: string | null
          previous_remarks?: string | null
          previous_status?: string | null
          reason?: string | null
          routine_id?: string | null
          semester?: number | null
          student_id: string
          subject_id: string
          technology_code?: string | null
        }
        Update: {
          action?: string
          attendance_date?: string
          attendance_id?: string | null
          changed_at?: string
          changed_by_name?: string | null
          changed_by_teacher_id?: string | null
          changed_by_user_id?: string | null
          id?: string
          new_remarks?: string | null
          new_status?: string | null
          previous_remarks?: string | null
          previous_status?: string | null
          reason?: string | null
          routine_id?: string | null
          semester?: number | null
          student_id?: string
          subject_id?: string
          technology_code?: string | null
        }
        Relationships: []
      }
      attendance_policies: {
        Row: {
          count_excused_as_present: boolean
          count_late_as_present: boolean
          created_at: string
          exclude_excused_from_total: boolean
          id: string
          is_active: boolean
          late_weight: number
          min_attendance_percentage: number
          semester: number | null
          technology_code: string | null
          updated_at: string
          warning_threshold_percentage: number
        }
        Insert: {
          count_excused_as_present?: boolean
          count_late_as_present?: boolean
          created_at?: string
          exclude_excused_from_total?: boolean
          id?: string
          is_active?: boolean
          late_weight?: number
          min_attendance_percentage?: number
          semester?: number | null
          technology_code?: string | null
          updated_at?: string
          warning_threshold_percentage?: number
        }
        Update: {
          count_excused_as_present?: boolean
          count_late_as_present?: boolean
          created_at?: string
          exclude_excused_from_total?: boolean
          id?: string
          is_active?: boolean
          late_weight?: number
          min_attendance_percentage?: number
          semester?: number | null
          technology_code?: string | null
          updated_at?: string
          warning_threshold_percentage?: number
        }
        Relationships: []
      }
      department_hod_history: {
        Row: {
          acted_at: string
          acted_by: string | null
          action: string
          id: string
          previous_teacher_id: string | null
          previous_technology_code: string | null
          reason: string | null
          teacher_id: string
          technology_code: string
          user_id: string | null
        }
        Insert: {
          acted_at?: string
          acted_by?: string | null
          action: string
          id?: string
          previous_teacher_id?: string | null
          previous_technology_code?: string | null
          reason?: string | null
          teacher_id: string
          technology_code: string
          user_id?: string | null
        }
        Update: {
          acted_at?: string
          acted_by?: string | null
          action?: string
          id?: string
          previous_teacher_id?: string | null
          previous_technology_code?: string | null
          reason?: string | null
          teacher_id?: string
          technology_code?: string
          user_id?: string | null
        }
        Relationships: []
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
      exam_eligibility: {
        Row: {
          admit_card_issued_at: string | null
          admit_card_number: string | null
          attendance_percentage: number | null
          batch_id: string | null
          created_at: string
          eligibility_status: string
          evaluated_at: string
          exam_session_id: string
          fee_cleared: boolean
          id: string
          ineligibility_reasons: string[]
          is_eligible: boolean
          min_attendance_required: number
          override_by: string | null
          override_reason: string | null
          section_id: string | null
          semester: number
          student_id: string
          technology_code: string
          total_due: number
          updated_at: string
        }
        Insert: {
          admit_card_issued_at?: string | null
          admit_card_number?: string | null
          attendance_percentage?: number | null
          batch_id?: string | null
          created_at?: string
          eligibility_status?: string
          evaluated_at?: string
          exam_session_id: string
          fee_cleared?: boolean
          id?: string
          ineligibility_reasons?: string[]
          is_eligible?: boolean
          min_attendance_required?: number
          override_by?: string | null
          override_reason?: string | null
          section_id?: string | null
          semester: number
          student_id: string
          technology_code: string
          total_due?: number
          updated_at?: string
        }
        Update: {
          admit_card_issued_at?: string | null
          admit_card_number?: string | null
          attendance_percentage?: number | null
          batch_id?: string | null
          created_at?: string
          eligibility_status?: string
          evaluated_at?: string
          exam_session_id?: string
          fee_cleared?: boolean
          id?: string
          ineligibility_reasons?: string[]
          is_eligible?: boolean
          min_attendance_required?: number
          override_by?: string | null
          override_reason?: string | null
          section_id?: string | null
          semester?: number
          student_id?: string
          technology_code?: string
          total_due?: number
          updated_at?: string
        }
        Relationships: []
      }
      exam_routines: {
        Row: {
          batch_id: string | null
          created_at: string
          created_by: string | null
          end_time: string
          exam_date: string
          exam_session_id: string
          exam_type: string
          id: string
          instructions: string | null
          invigilator_teacher_id: string | null
          max_marks: number
          room_number: string | null
          section_id: string | null
          semester: number
          start_time: string
          status: string
          subject_id: string
          technology_code: string
          updated_at: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          end_time: string
          exam_date: string
          exam_session_id: string
          exam_type?: string
          id?: string
          instructions?: string | null
          invigilator_teacher_id?: string | null
          max_marks?: number
          room_number?: string | null
          section_id?: string | null
          semester: number
          start_time: string
          status?: string
          subject_id: string
          technology_code: string
          updated_at?: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          end_time?: string
          exam_date?: string
          exam_session_id?: string
          exam_type?: string
          id?: string
          instructions?: string | null
          invigilator_teacher_id?: string | null
          max_marks?: number
          room_number?: string | null
          section_id?: string | null
          semester?: number
          start_time?: string
          status?: string
          subject_id?: string
          technology_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      exam_sessions: {
        Row: {
          board_published_date: string | null
          board_reference: string | null
          created_at: string
          created_by: string | null
          end_date: string
          exam_type: string
          id: string
          min_attendance_override: number | null
          name: string
          notes: string | null
          regulation_id: string
          require_attendance_clearance: boolean
          require_fee_clearance: boolean
          result_origin: string
          semester: number | null
          session_id: string | null
          start_date: string
          status: string
          technology_code: string | null
          updated_at: string
        }
        Insert: {
          board_published_date?: string | null
          board_reference?: string | null
          created_at?: string
          created_by?: string | null
          end_date: string
          exam_type?: string
          id?: string
          min_attendance_override?: number | null
          name: string
          notes?: string | null
          regulation_id: string
          require_attendance_clearance?: boolean
          require_fee_clearance?: boolean
          result_origin?: string
          semester?: number | null
          session_id?: string | null
          start_date: string
          status?: string
          technology_code?: string | null
          updated_at?: string
        }
        Update: {
          board_published_date?: string | null
          board_reference?: string | null
          created_at?: string
          created_by?: string | null
          end_date?: string
          exam_type?: string
          id?: string
          min_attendance_override?: number | null
          name?: string
          notes?: string | null
          regulation_id?: string
          require_attendance_clearance?: boolean
          require_fee_clearance?: boolean
          result_origin?: string
          semester?: number | null
          session_id?: string | null
          start_date?: string
          status?: string
          technology_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      grading_regulation_bands: {
        Row: {
          created_at: string
          grade_letter: string
          grade_point: number
          id: string
          is_passing: boolean
          max_percentage: number
          min_percentage: number
          regulation_id: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          grade_letter: string
          grade_point: number
          id?: string
          is_passing?: boolean
          max_percentage: number
          min_percentage: number
          regulation_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          grade_letter?: string
          grade_point?: number
          id?: string
          is_passing?: boolean
          max_percentage?: number
          min_percentage?: number
          regulation_id?: string
          sort_order?: number
        }
        Relationships: []
      }
      grading_regulations: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          exclude_failed_from_cgpa: boolean
          gpa_scale: number
          id: string
          is_active: boolean
          is_regulation_verified: boolean
          max_referred_subjects: number
          name: string
          pass_percentage: number
          practical_pass_percentage: number
          separate_theory_practical_pass: boolean
          theory_pass_percentage: number
          updated_at: string
          verification_notes: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          exclude_failed_from_cgpa?: boolean
          gpa_scale?: number
          id?: string
          is_active?: boolean
          is_regulation_verified?: boolean
          max_referred_subjects?: number
          name: string
          pass_percentage?: number
          practical_pass_percentage?: number
          separate_theory_practical_pass?: boolean
          theory_pass_percentage?: number
          updated_at?: string
          verification_notes?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          exclude_failed_from_cgpa?: boolean
          gpa_scale?: number
          id?: string
          is_active?: boolean
          is_regulation_verified?: boolean
          max_referred_subjects?: number
          name?: string
          pass_percentage?: number
          practical_pass_percentage?: number
          separate_theory_practical_pass?: boolean
          theory_pass_percentage?: number
          updated_at?: string
          verification_notes?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      result_correction_logs: {
        Row: {
          action: string
          actor_name: string | null
          actor_role: string | null
          actor_user_id: string | null
          created_at: string
          exam_session_id: string
          id: string
          new_status: string | null
          notes: string | null
          previous_status: string | null
          result_batch_id: string
        }
        Insert: {
          action: string
          actor_name?: string | null
          actor_role?: string | null
          actor_user_id?: string | null
          created_at?: string
          exam_session_id: string
          id?: string
          new_status?: string | null
          notes?: string | null
          previous_status?: string | null
          result_batch_id: string
        }
        Update: {
          action?: string
          actor_name?: string | null
          actor_role?: string | null
          actor_user_id?: string | null
          created_at?: string
          exam_session_id?: string
          id?: string
          new_status?: string | null
          notes?: string | null
          previous_status?: string | null
          result_batch_id?: string
        }
        Relationships: []
      }
      semester_result_batches: {
        Row: {
          admin_approved_at: string | null
          admin_approved_by: string | null
          batch_id: string | null
          board_gazette_ref: string | null
          correction_notes: string | null
          created_at: string
          created_by: string | null
          exam_session_id: string
          failed_students: number
          hod_verified_at: string | null
          hod_verified_by: string | null
          id: string
          is_published: boolean
          locked_at: string | null
          locked_by: string | null
          passed_students: number
          published_at: string | null
          published_by: string | null
          referred_students: number
          regulation_id: string
          result_origin: string
          section_id: string | null
          semester: number
          submitted_at: string | null
          submitted_by: string | null
          technology_code: string
          total_students: number
          updated_at: string
          workflow_status: string
        }
        Insert: {
          admin_approved_at?: string | null
          admin_approved_by?: string | null
          batch_id?: string | null
          board_gazette_ref?: string | null
          correction_notes?: string | null
          created_at?: string
          created_by?: string | null
          exam_session_id: string
          failed_students?: number
          hod_verified_at?: string | null
          hod_verified_by?: string | null
          id?: string
          is_published?: boolean
          locked_at?: string | null
          locked_by?: string | null
          passed_students?: number
          published_at?: string | null
          published_by?: string | null
          referred_students?: number
          regulation_id: string
          result_origin?: string
          section_id?: string | null
          semester: number
          submitted_at?: string | null
          submitted_by?: string | null
          technology_code: string
          total_students?: number
          updated_at?: string
          workflow_status?: string
        }
        Update: {
          admin_approved_at?: string | null
          admin_approved_by?: string | null
          batch_id?: string | null
          board_gazette_ref?: string | null
          correction_notes?: string | null
          created_at?: string
          created_by?: string | null
          exam_session_id?: string
          failed_students?: number
          hod_verified_at?: string | null
          hod_verified_by?: string | null
          id?: string
          is_published?: boolean
          locked_at?: string | null
          locked_by?: string | null
          passed_students?: number
          published_at?: string | null
          published_by?: string | null
          referred_students?: number
          regulation_id?: string
          result_origin?: string
          section_id?: string | null
          semester?: number
          submitted_at?: string | null
          submitted_by?: string | null
          technology_code?: string
          total_students?: number
          updated_at?: string
          workflow_status?: string
        }
        Relationships: []
      }
      student_semester_results: {
        Row: {
          batch_id: string | null
          created_at: string
          cumulative_cgpa: number
          earned_credits: number
          exam_session_id: string
          gpa: number
          id: string
          is_published: boolean
          overall_percentage: number
          published_at: string | null
          referred_subjects: Json
          regulation_id: string
          remarks: string | null
          result_batch_id: string
          result_origin: string
          result_status: string
          semester: number
          session_id: string | null
          student_id: string
          technology_code: string
          total_credits: number
          total_max_marks: number
          total_obtained_marks: number
          updated_at: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          cumulative_cgpa?: number
          earned_credits?: number
          exam_session_id: string
          gpa?: number
          id?: string
          is_published?: boolean
          overall_percentage?: number
          published_at?: string | null
          referred_subjects?: Json
          regulation_id: string
          remarks?: string | null
          result_batch_id: string
          result_origin?: string
          result_status?: string
          semester: number
          session_id?: string | null
          student_id: string
          technology_code: string
          total_credits?: number
          total_max_marks?: number
          total_obtained_marks?: number
          updated_at?: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          cumulative_cgpa?: number
          earned_credits?: number
          exam_session_id?: string
          gpa?: number
          id?: string
          is_published?: boolean
          overall_percentage?: number
          published_at?: string | null
          referred_subjects?: Json
          regulation_id?: string
          remarks?: string | null
          result_batch_id?: string
          result_origin?: string
          result_status?: string
          semester?: number
          session_id?: string | null
          student_id?: string
          technology_code?: string
          total_credits?: number
          total_max_marks?: number
          total_obtained_marks?: number
          updated_at?: string
        }
        Relationships: []
      }
      student_subject_results: {
        Row: {
          assessment_mark_id: string | null
          blueprint_id: string | null
          created_at: string
          credits: number
          failure_reasons: string[]
          grade_letter: string
          grade_point: number
          id: string
          is_blueprint_verified: boolean
          is_passed: boolean
          is_referred: boolean
          pc_max: number
          pc_obtained: number
          percentage: number
          practical_exam_max: number
          practical_exam_obtained: number
          result_batch_id: string
          student_id: string
          student_semester_result_id: string
          subject_id: string
          tc_max: number
          tc_obtained: number
          theory_exam_max: number
          theory_exam_obtained: number
          total_max: number
          total_obtained: number
          updated_at: string
        }
        Insert: {
          assessment_mark_id?: string | null
          blueprint_id?: string | null
          created_at?: string
          credits?: number
          failure_reasons?: string[]
          grade_letter: string
          grade_point?: number
          id?: string
          is_blueprint_verified?: boolean
          is_passed?: boolean
          is_referred?: boolean
          pc_max?: number
          pc_obtained?: number
          percentage?: number
          practical_exam_max?: number
          practical_exam_obtained?: number
          result_batch_id: string
          student_id: string
          student_semester_result_id: string
          subject_id: string
          tc_max?: number
          tc_obtained?: number
          theory_exam_max?: number
          theory_exam_obtained?: number
          total_max?: number
          total_obtained?: number
          updated_at?: string
        }
        Update: {
          assessment_mark_id?: string | null
          blueprint_id?: string | null
          created_at?: string
          credits?: number
          failure_reasons?: string[]
          grade_letter?: string
          grade_point?: number
          id?: string
          is_blueprint_verified?: boolean
          is_passed?: boolean
          is_referred?: boolean
          pc_max?: number
          pc_obtained?: number
          percentage?: number
          practical_exam_max?: number
          practical_exam_obtained?: number
          result_batch_id?: string
          student_id?: string
          student_semester_result_id?: string
          subject_id?: string
          tc_max?: number
          tc_obtained?: number
          theory_exam_max?: number
          theory_exam_obtained?: number
          total_max?: number
          total_obtained?: number
          updated_at?: string
        }
        Relationships: []
      }
      fee_policy_config: {
        Row: {
          allow_accountant_apply_waiver: boolean
          allow_accountant_edit_fee_catalog: boolean
          allow_accountant_reverse_payment: boolean
          auto_apply_scholarship_on_billing: boolean
          created_at: string
          default_board_final_fee: number
          exam_clearance_max_allowed_due: number
          id: string
          monthly_fee_due_day: number
          policy_notes: string | null
          require_fee_clearance_for_exams: boolean
          restrict_marks_on_overdue: boolean
          semester_fee_due_day: number
          singleton: boolean
          special_course_semesters: number[]
          updated_at: string
        }
        Insert: {
          allow_accountant_apply_waiver?: boolean
          allow_accountant_edit_fee_catalog?: boolean
          allow_accountant_reverse_payment?: boolean
          auto_apply_scholarship_on_billing?: boolean
          created_at?: string
          default_board_final_fee?: number
          exam_clearance_max_allowed_due?: number
          id?: string
          monthly_fee_due_day?: number
          policy_notes?: string | null
          require_fee_clearance_for_exams?: boolean
          restrict_marks_on_overdue?: boolean
          semester_fee_due_day?: number
          singleton?: boolean
          special_course_semesters?: number[]
          updated_at?: string
        }
        Update: {
          allow_accountant_apply_waiver?: boolean
          allow_accountant_edit_fee_catalog?: boolean
          allow_accountant_reverse_payment?: boolean
          auto_apply_scholarship_on_billing?: boolean
          created_at?: string
          default_board_final_fee?: number
          exam_clearance_max_allowed_due?: number
          id?: string
          monthly_fee_due_day?: number
          policy_notes?: string | null
          require_fee_clearance_for_exams?: boolean
          restrict_marks_on_overdue?: boolean
          semester_fee_due_day?: number
          singleton?: boolean
          special_course_semesters?: number[]
          updated_at?: string
        }
        Relationships: []
      }
      finance_audit_logs: {
        Row: {
          action: string
          actor_name: string | null
          actor_role: string | null
          actor_user_id: string | null
          amount: number | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          new_values: Json | null
          previous_values: Json | null
          reason: string | null
          student_id: string | null
        }
        Insert: {
          action: string
          actor_name?: string | null
          actor_role?: string | null
          actor_user_id?: string | null
          amount?: number | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          new_values?: Json | null
          previous_values?: Json | null
          reason?: string | null
          student_id?: string | null
        }
        Update: {
          action?: string
          actor_name?: string | null
          actor_role?: string | null
          actor_user_id?: string | null
          amount?: number | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          new_values?: Json | null
          previous_values?: Json | null
          reason?: string | null
          student_id?: string | null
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
      institution_settings: {
        Row: {
          address: string | null
          allow_public_student_signup: boolean
          allow_public_teacher_signup: boolean
          bteb_code: string | null
          current_academic_year: string | null
          eiin_number: string | null
          email: string | null
          enforce_single_role_per_user: boolean
          id: string
          institute_name: string
          phone: string | null
          principal_name: string | null
          registrar_name: string | null
          require_approval_for_self_signup: boolean
          short_code: string
          updated_at: string
          updated_by: string | null
          website: string | null
        }
        Insert: {
          address?: string | null
          allow_public_student_signup?: boolean
          allow_public_teacher_signup?: boolean
          bteb_code?: string | null
          current_academic_year?: string | null
          eiin_number?: string | null
          email?: string | null
          enforce_single_role_per_user?: boolean
          id?: string
          institute_name?: string
          phone?: string | null
          principal_name?: string | null
          registrar_name?: string | null
          require_approval_for_self_signup?: boolean
          short_code?: string
          updated_at?: string
          updated_by?: string | null
          website?: string | null
        }
        Update: {
          address?: string | null
          allow_public_student_signup?: boolean
          allow_public_teacher_signup?: boolean
          bteb_code?: string | null
          current_academic_year?: string | null
          eiin_number?: string | null
          email?: string | null
          enforce_single_role_per_user?: boolean
          id?: string
          institute_name?: string
          phone?: string | null
          principal_name?: string | null
          registrar_name?: string | null
          require_approval_for_self_signup?: boolean
          short_code?: string
          updated_at?: string
          updated_by?: string | null
          website?: string | null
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
          payment_method: string | null
          recorded_by: string | null
          reference_id: string | null
          reference_type: string | null
          status: string
          updated_at: string
          vendor_or_payee: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          voucher_number: string | null
        }
        Insert: {
          amount?: number
          category: string
          created_at?: string
          description?: string | null
          entry_date?: string
          entry_type: string
          id?: string
          payment_method?: string | null
          recorded_by?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
          vendor_or_payee?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          voucher_number?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          description?: string | null
          entry_date?: string
          entry_type?: string
          id?: string
          payment_method?: string | null
          recorded_by?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
          vendor_or_payee?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          voucher_number?: string | null
        }
        Relationships: []
      }
      payment_reversal_requests: {
        Row: {
          created_at: string
          id: string
          payment_id: string
          reason: string
          requested_amount: number
          requested_at: string
          requested_by: string | null
          requested_by_name: string | null
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_name: string | null
          status: string
          student_fee_id: string
          student_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          payment_id: string
          reason: string
          requested_amount: number
          requested_at?: string
          requested_by?: string | null
          requested_by_name?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          status?: string
          student_fee_id: string
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          payment_id?: string
          reason?: string
          requested_amount?: number
          requested_at?: string
          requested_by?: string | null
          requested_by_name?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          status?: string
          student_fee_id?: string
          student_id?: string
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
          idempotency_key: string | null
          notes: string | null
          payment_date: string
          payment_method: string
          receipt_number: string | null
          recorded_by: string | null
          reversal_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          status: string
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
          idempotency_key?: string | null
          notes?: string | null
          payment_date?: string
          payment_method: string
          receipt_number?: string | null
          recorded_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          status?: string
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
          idempotency_key?: string | null
          notes?: string | null
          payment_date?: string
          payment_method?: string
          receipt_number?: string | null
          recorded_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          status?: string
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
          account_status: string
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          permissions_revoked_at: string | null
          phone: string | null
          revocation_reason: string | null
          revoked_by: string | null
          role: string
          suspended_at: string | null
          suspended_by: string | null
          suspension_reason: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          account_status?: string
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          permissions_revoked_at?: string | null
          phone?: string | null
          revocation_reason?: string | null
          revoked_by?: string | null
          role: string
          suspended_at?: string | null
          suspended_by?: string | null
          suspension_reason?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          account_status?: string
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          permissions_revoked_at?: string | null
          phone?: string | null
          revocation_reason?: string | null
          revoked_by?: string | null
          role?: string
          suspended_at?: string | null
          suspended_by?: string | null
          suspension_reason?: string | null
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
          batch_uuid: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          class_type: string
          classroom_id: string | null
          created_at: string
          day_of_week: number
          end_time: string
          generation_run_id: string | null
          id: string
          is_active: boolean | null
          period_id: string | null
          published_at: string | null
          published_by: string | null
          room_number: string | null
          section_id: string | null
          semester: number
          session_id: string | null
          start_time: string
          status: string
          subject_id: string | null
          subject_offering_id: string | null
          teacher_assignment_id: string | null
          teacher_id: string | null
          teacher_name: string | null
          technology_code: string
          updated_at: string
        }
        Insert: {
          batch_id: string
          batch_uuid?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          class_type?: string
          classroom_id?: string | null
          created_at?: string
          day_of_week: number
          end_time: string
          generation_run_id?: string | null
          id?: string
          is_active?: boolean | null
          period_id?: string | null
          published_at?: string | null
          published_by?: string | null
          room_number?: string | null
          section_id?: string | null
          semester: number
          session_id?: string | null
          start_time: string
          status?: string
          subject_id?: string | null
          subject_offering_id?: string | null
          teacher_assignment_id?: string | null
          teacher_id?: string | null
          teacher_name?: string | null
          technology_code: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          batch_uuid?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          class_type?: string
          classroom_id?: string | null
          created_at?: string
          day_of_week?: number
          end_time?: string
          generation_run_id?: string | null
          id?: string
          is_active?: boolean | null
          period_id?: string | null
          published_at?: string | null
          published_by?: string | null
          room_number?: string | null
          section_id?: string | null
          semester?: number
          session_id?: string | null
          start_time?: string
          status?: string
          subject_id?: string | null
          subject_offering_id?: string | null
          teacher_assignment_id?: string | null
          teacher_id?: string | null
          teacher_name?: string | null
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
          batch_id: string | null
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
          is_golden_a_plus: boolean
          mother_name: string | null
          permanent_address: string | null
          personal_email: string | null
          profile_id: string | null
          registration_number: string | null
          roll_number: string
          section_id: string | null
          semester: number | null
          session_id: string | null
          ssc_board: string | null
          ssc_group: string | null
          ssc_passing_year: string | null
          ssc_registration: string | null
          ssc_roll: string | null
          student_contract: string | null
          student_id_diploma: string | null
          technology: string | null
          technology_id: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          admission_date?: string | null
          admission_gpa?: number | null
          batch?: string | null
          batch_id?: string | null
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
          is_golden_a_plus?: boolean
          mother_name?: string | null
          permanent_address?: string | null
          personal_email?: string | null
          profile_id?: string | null
          registration_number?: string | null
          roll_number: string
          section_id?: string | null
          semester?: number | null
          session_id?: string | null
          ssc_board?: string | null
          ssc_group?: string | null
          ssc_passing_year?: string | null
          ssc_registration?: string | null
          ssc_roll?: string | null
          student_contract?: string | null
          student_id_diploma?: string | null
          technology?: string | null
          technology_id?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          admission_date?: string | null
          admission_gpa?: number | null
          batch?: string | null
          batch_id?: string | null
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
          is_golden_a_plus?: boolean
          mother_name?: string | null
          permanent_address?: string | null
          personal_email?: string | null
          profile_id?: string | null
          registration_number?: string | null
          roll_number?: string
          section_id?: string | null
          semester?: number | null
          session_id?: string | null
          ssc_board?: string | null
          ssc_group?: string | null
          ssc_passing_year?: string | null
          ssc_registration?: string | null
          ssc_roll?: string | null
          student_contract?: string | null
          student_id_diploma?: string | null
          technology?: string | null
          technology_id?: string | null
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
          canonical_subject_id: string | null
          code: string
          created_at: string
          credit_practical: number | null
          credit_theory: number | null
          credit_total: number | null
          id: string
          is_active: boolean | null
          name: string
          name_bn: string | null
          practical_block_size: number
          semester: number
          subject_type: string
          technology: string | null
          technology_id: string | null
          updated_at: string
          weekly_practical_periods: number | null
          weekly_theory_periods: number | null
        }
        Insert: {
          canonical_subject_id?: string | null
          code: string
          created_at?: string
          credit_practical?: number | null
          credit_theory?: number | null
          credit_total?: number | null
          id?: string
          is_active?: boolean | null
          name: string
          name_bn?: string | null
          practical_block_size?: number
          semester: number
          subject_type: string
          technology?: string | null
          technology_id?: string | null
          updated_at?: string
          weekly_practical_periods?: number | null
          weekly_theory_periods?: number | null
        }
        Update: {
          canonical_subject_id?: string | null
          code?: string
          created_at?: string
          credit_practical?: number | null
          credit_theory?: number | null
          credit_total?: number | null
          id?: string
          is_active?: boolean | null
          name?: string
          name_bn?: string | null
          practical_block_size?: number
          semester?: number
          subject_type?: string
          technology?: string | null
          technology_id?: string | null
          updated_at?: string
          weekly_practical_periods?: number | null
          weekly_theory_periods?: number | null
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
          batch_id: string | null
          created_at: string
          id: string
          is_active: boolean | null
          scope_all_batches: boolean
          scope_all_sections: boolean
          section_id: string | null
          semester: number
          session_id: string | null
          subject_id: string
          subject_offering_id: string | null
          teacher_id: string
          technology_code: string
          updated_at: string
        }
        Insert: {
          batch?: string | null
          batch_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          scope_all_batches?: boolean
          scope_all_sections?: boolean
          section_id?: string | null
          semester: number
          session_id?: string | null
          subject_id: string
          subject_offering_id?: string | null
          teacher_id: string
          technology_code: string
          updated_at?: string
        }
        Update: {
          batch?: string | null
          batch_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          scope_all_batches?: boolean
          scope_all_sections?: boolean
          section_id?: string | null
          semester?: number
          session_id?: string | null
          subject_id?: string
          subject_offering_id?: string | null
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
          department_code: string | null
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
          technology_id: string | null
          updated_at: string
        }
        Insert: {
          blood_group?: string | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          department_code?: string | null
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
          technology_id?: string | null
          updated_at?: string
        }
        Update: {
          blood_group?: string | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          department_code?: string | null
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
          technology_id?: string | null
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
      academic_assignments: {
        Row: {
          allow_file_submission: boolean
          allow_late_submission: boolean
          allow_text_submission: boolean
          attachment_key: string | null
          attachment_mime: string | null
          attachment_name: string | null
          attachment_size: number | null
          batch_code: string | null
          batch_id: string | null
          created_at: string
          created_by_user_id: string | null
          due_at: string
          id: string
          instructions: string | null
          max_marks: number
          published_at: string | null
          section_id: string | null
          semester: number
          session_id: string | null
          status: string
          subject_id: string
          subject_offering_id: string | null
          sync_to_assessment: boolean
          teacher_assignment_id: string
          teacher_id: string
          technology_code: string
          title: string
          updated_at: string
        }
        Insert: {
          allow_file_submission?: boolean
          allow_late_submission?: boolean
          allow_text_submission?: boolean
          attachment_key?: string | null
          attachment_mime?: string | null
          attachment_name?: string | null
          attachment_size?: number | null
          batch_code?: string | null
          batch_id?: string | null
          created_at?: string
          created_by_user_id?: string | null
          due_at: string
          id?: string
          instructions?: string | null
          max_marks?: number
          published_at?: string | null
          section_id?: string | null
          semester: number
          session_id?: string | null
          status?: string
          subject_id: string
          subject_offering_id?: string | null
          sync_to_assessment?: boolean
          teacher_assignment_id: string
          teacher_id: string
          technology_code: string
          title: string
          updated_at?: string
        }
        Update: {
          allow_file_submission?: boolean
          allow_late_submission?: boolean
          allow_text_submission?: boolean
          attachment_key?: string | null
          attachment_mime?: string | null
          attachment_name?: string | null
          attachment_size?: number | null
          batch_code?: string | null
          batch_id?: string | null
          created_at?: string
          created_by_user_id?: string | null
          due_at?: string
          id?: string
          instructions?: string | null
          max_marks?: number
          published_at?: string | null
          section_id?: string | null
          semester?: number
          session_id?: string | null
          status?: string
          subject_id?: string
          subject_offering_id?: string | null
          sync_to_assessment?: boolean
          teacher_assignment_id?: string
          teacher_id?: string
          technology_code?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      assignment_submissions: {
        Row: {
          assignment_id: string
          attachment_key: string | null
          attachment_mime: string | null
          attachment_name: string | null
          attachment_size: number | null
          attempt_number: number
          created_at: string
          feedback: string | null
          graded_at: string | null
          graded_by_teacher_id: string | null
          id: string
          is_late: boolean
          marks_obtained: number | null
          resubmission_reason: string | null
          reviewed_at: string | null
          status: string
          student_id: string
          submission_text: string | null
          submitted_at: string
          updated_at: string
        }
        Insert: {
          assignment_id: string
          attachment_key?: string | null
          attachment_mime?: string | null
          attachment_name?: string | null
          attachment_size?: number | null
          attempt_number?: number
          created_at?: string
          feedback?: string | null
          graded_at?: string | null
          graded_by_teacher_id?: string | null
          id?: string
          is_late?: boolean
          marks_obtained?: number | null
          resubmission_reason?: string | null
          reviewed_at?: string | null
          status?: string
          student_id: string
          submission_text?: string | null
          submitted_at?: string
          updated_at?: string
        }
        Update: {
          assignment_id?: string
          attachment_key?: string | null
          attachment_mime?: string | null
          attachment_name?: string | null
          attachment_size?: number | null
          attempt_number?: number
          created_at?: string
          feedback?: string | null
          graded_at?: string | null
          graded_by_teacher_id?: string | null
          id?: string
          is_late?: boolean
          marks_obtained?: number | null
          resubmission_reason?: string | null
          reviewed_at?: string | null
          status?: string
          student_id?: string
          submission_text?: string | null
          submitted_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      assignment_submission_events: {
        Row: {
          actor_name: string | null
          actor_user_id: string | null
          assignment_id: string
          attempt_number: number
          created_at: string
          event_type: string
          id: string
          marks_obtained: number | null
          note: string | null
          student_id: string
          submission_id: string
        }
        Insert: {
          actor_name?: string | null
          actor_user_id?: string | null
          assignment_id: string
          attempt_number?: number
          created_at?: string
          event_type: string
          id?: string
          marks_obtained?: number | null
          note?: string | null
          student_id: string
          submission_id: string
        }
        Update: {
          actor_name?: string | null
          actor_user_id?: string | null
          assignment_id?: string
          attempt_number?: number
          created_at?: string
          event_type?: string
          id?: string
          marks_obtained?: number | null
          note?: string | null
          student_id?: string
          submission_id?: string
        }
        Relationships: []
      }
      course_materials: {
        Row: {
          attachment_key: string | null
          attachment_mime: string | null
          attachment_name: string | null
          attachment_size: number | null
          batch_code: string | null
          batch_id: string | null
          chapter: string
          created_at: string
          created_by_user_id: string | null
          description: string | null
          external_url: string | null
          id: string
          material_type: string
          published_at: string | null
          section_id: string | null
          semester: number
          session_id: string | null
          status: string
          subject_id: string
          subject_offering_id: string | null
          teacher_assignment_id: string
          teacher_id: string
          technology_code: string
          title: string
          topic: string
          updated_at: string
        }
        Insert: {
          attachment_key?: string | null
          attachment_mime?: string | null
          attachment_name?: string | null
          attachment_size?: number | null
          batch_code?: string | null
          batch_id?: string | null
          chapter?: string
          created_at?: string
          created_by_user_id?: string | null
          description?: string | null
          external_url?: string | null
          id?: string
          material_type: string
          published_at?: string | null
          section_id?: string | null
          semester: number
          session_id?: string | null
          status?: string
          subject_id: string
          subject_offering_id?: string | null
          teacher_assignment_id: string
          teacher_id: string
          technology_code: string
          title: string
          topic?: string
          updated_at?: string
        }
        Update: {
          attachment_key?: string | null
          attachment_mime?: string | null
          attachment_name?: string | null
          attachment_size?: number | null
          batch_code?: string | null
          batch_id?: string | null
          chapter?: string
          created_at?: string
          created_by_user_id?: string | null
          description?: string | null
          external_url?: string | null
          id?: string
          material_type?: string
          published_at?: string | null
          section_id?: string | null
          semester?: number
          session_id?: string | null
          status?: string
          subject_id?: string
          subject_offering_id?: string | null
          teacher_assignment_id?: string
          teacher_id?: string
          technology_code?: string
          title?: string
          topic?: string
          updated_at?: string
        }
        Relationships: []
      }
      assessment_blueprints: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          is_curriculum_verified: boolean
          notes: string | null
          regulation_name: string
          semester: number | null
          subject_id: string | null
          technology_code: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          is_curriculum_verified?: boolean
          notes?: string | null
          regulation_name?: string
          semester?: number | null
          subject_id?: string | null
          technology_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          is_curriculum_verified?: boolean
          notes?: string | null
          regulation_name?: string
          semester?: number | null
          subject_id?: string | null
          technology_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      assessment_blueprint_components: {
        Row: {
          blueprint_id: string
          category: string
          component_key: string
          created_at: string
          id: string
          is_active: boolean
          label: string
          max_marks: number
          sort_order: number
          source_type: string
          updated_at: string
          weight_percentage: number
        }
        Insert: {
          blueprint_id: string
          category: string
          component_key: string
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          max_marks?: number
          sort_order?: number
          source_type?: string
          updated_at?: string
          weight_percentage?: number
        }
        Update: {
          blueprint_id?: string
          category?: string
          component_key?: string
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          max_marks?: number
          sort_order?: number
          source_type?: string
          updated_at?: string
          weight_percentage?: number
        }
        Relationships: []
      }
      assessment_sheets: {
        Row: {
          batch_code: string | null
          batch_id: string | null
          blueprint_id: string | null
          created_at: string
          id: string
          is_released: boolean
          locked_at: string | null
          locked_by: string | null
          released_at: string | null
          released_by: string | null
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          section_id: string | null
          semester: number
          session_id: string | null
          subject_id: string
          subject_offering_id: string | null
          submitted_at: string | null
          submitted_by: string | null
          teacher_assignment_id: string
          teacher_id: string
          technology_code: string
          updated_at: string
          workflow_status: string
        }
        Insert: {
          batch_code?: string | null
          batch_id?: string | null
          blueprint_id?: string | null
          created_at?: string
          id?: string
          is_released?: boolean
          locked_at?: string | null
          locked_by?: string | null
          released_at?: string | null
          released_by?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          section_id?: string | null
          semester: number
          session_id?: string | null
          subject_id: string
          subject_offering_id?: string | null
          submitted_at?: string | null
          submitted_by?: string | null
          teacher_assignment_id: string
          teacher_id: string
          technology_code: string
          updated_at?: string
          workflow_status?: string
        }
        Update: {
          batch_code?: string | null
          batch_id?: string | null
          blueprint_id?: string | null
          created_at?: string
          id?: string
          is_released?: boolean
          locked_at?: string | null
          locked_by?: string | null
          released_at?: string | null
          released_by?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          section_id?: string | null
          semester?: number
          session_id?: string | null
          subject_id?: string
          subject_offering_id?: string | null
          submitted_at?: string | null
          submitted_by?: string | null
          teacher_assignment_id?: string
          teacher_id?: string
          technology_code?: string
          updated_at?: string
          workflow_status?: string
        }
        Relationships: []
      }
      assessment_mark_audit_logs: {
        Row: {
          action: string
          actor_name: string | null
          actor_role: string | null
          actor_user_id: string | null
          assessment_mark_id: string | null
          changed_at: string
          id: string
          new_status: string | null
          new_values: Json | null
          previous_status: string | null
          previous_values: Json | null
          reason: string | null
          semester: number | null
          sheet_id: string | null
          student_id: string | null
          subject_id: string | null
          technology_code: string | null
        }
        Insert: {
          action: string
          actor_name?: string | null
          actor_role?: string | null
          actor_user_id?: string | null
          assessment_mark_id?: string | null
          changed_at?: string
          id?: string
          new_status?: string | null
          new_values?: Json | null
          previous_status?: string | null
          previous_values?: Json | null
          reason?: string | null
          semester?: number | null
          sheet_id?: string | null
          student_id?: string | null
          subject_id?: string | null
          technology_code?: string | null
        }
        Update: {
          action?: string
          actor_name?: string | null
          actor_role?: string | null
          actor_user_id?: string | null
          assessment_mark_id?: string | null
          changed_at?: string
          id?: string
          new_status?: string | null
          new_values?: Json | null
          previous_status?: string | null
          previous_values?: Json | null
          reason?: string | null
          semester?: number | null
          sheet_id?: string | null
          student_id?: string | null
          subject_id?: string | null
          technology_code?: string | null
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
      get_my_hod_technology_code: { Args: never; Returns: string | null }
      get_my_profile_id: { Args: never; Returns: string }
      get_my_teacher_id: { Args: never; Returns: string }
      is_hod_for_tech: { Args: { _tech_code: string }; Returns: boolean }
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
      submit_class_attendance: {
        Args: {
          _routine_id: string
          _date: string
          _entries: Json
          _correction_reason?: string | null
          _allow_update?: boolean
        }
        Returns: Json
      }
      submit_student_assignment: {
        Args: {
          _assignment_id: string
          _submission_text?: string | null
          _attachment_key?: string | null
          _attachment_name?: string | null
          _attachment_mime?: string | null
          _attachment_size?: number | null
        }
        Returns: Database["public"]["Tables"]["assignment_submissions"]["Row"]
      }
      review_assignment_submission: {
        Args: {
          _submission_id: string
          _action: string
          _marks_obtained?: number | null
          _feedback?: string | null
          _resubmission_reason?: string | null
        }
        Returns: Database["public"]["Tables"]["assignment_submissions"]["Row"]
      }
      get_assignment_roster: {
        Args: {
          _assignment_id: string
        }
        Returns: {
          student_id: string
          roll_number: string
          registration_number: string
          student_name: string
          student_email: string
          technology_code: string
          semester: number
          batch_code: string | null
          section_id: string | null
          submission_id: string | null
          effective_status: string
          is_late: boolean
          attempt_number: number
          submitted_at: string | null
          submission_text: string | null
          attachment_key: string | null
          attachment_name: string | null
          attachment_mime: string | null
          attachment_size: number | null
          marks_obtained: number | null
          feedback: string | null
          resubmission_reason: string | null
          graded_at: string | null
        }[]
      }
      is_student_enrolled_for_assignment: {
        Args: {
          _student_id: string
          _assignment_id: string
        }
        Returns: boolean
      }
      can_student_view_assignment: {
        Args: {
          _assignment_id: string
        }
        Returns: boolean
      }
      is_teacher_for_assignment: {
        Args: {
          _assignment_id: string
        }
        Returns: boolean
      }
      is_student_enrolled_for_material: {
        Args: {
          _student_id: string
          _material_id: string
        }
        Returns: boolean
      }
      can_student_view_material: {
        Args: {
          _material_id: string
        }
        Returns: boolean
      }
      resolve_assessment_blueprint_id: {
        Args: {
          _subject_id: string
          _technology_code?: string | null
          _semester?: number | null
        }
        Returns: string | null
      }
      get_or_create_assessment_sheet: {
        Args: {
          _teacher_assignment_id: string
        }
        Returns: Database["public"]["Tables"]["assessment_sheets"]["Row"]
      }
      get_assessment_sheet_roster: {
        Args: {
          _sheet_id: string
        }
        Returns: {
          assignment_avg_scaled: number | null
          assignment_manual_override: boolean
          assignment_synced_score: number | null
          attendance_classes_held: number
          attendance_percentage: number
          attendance_present: number
          batch_code: string | null
          correction_reason: string | null
          extra_component_marks: Json
          grand_total: number
          is_released: boolean
          mark_id: string | null
          pc_attendance: number
          pc_behavior: number
          pc_homework: number
          pc_job: number
          pc_oral: number
          pc_report: number
          pc_total: number
          practical_exam_marks: number
          registration_number: string
          remarks: string | null
          roll_number: string
          section_id: string | null
          student_id: string
          student_name: string
          tc_assignment: number
          tc_attendance: number
          tc_class_test: number
          tc_midterm: number
          tc_quiz: number
          tc_total: number
          theory_exam_marks: number
          workflow_status: string
        }[]
      }
      save_assessment_sheet_marks: {
        Args: {
          _correction_reason?: string | null
          _entries: Json
          _sheet_id: string
        }
        Returns: Json
      }
      transition_assessment_sheet_status: {
        Args: {
          _action: string
          _notes?: string | null
          _sheet_id: string
        }
        Returns: Database["public"]["Tables"]["assessment_sheets"]["Row"]
      }
      sync_sheet_assignment_marks: {
        Args: {
          _overwrite_manual?: boolean
          _sheet_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "teacher" | "student" | "accountant" | "hod"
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
      app_role: ["admin", "teacher", "student", "accountant", "hod"],
    },
  },
} as const

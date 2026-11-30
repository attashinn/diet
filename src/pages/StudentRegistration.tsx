import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useTechnologies } from '@/hooks/useTechnologies';
import Header from '@/components/Header';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  ArrowLeft, Loader2, UserPlus, User, Mail, Phone, Hash, GraduationCap, Save, Calendar, MapPin, Users
} from 'lucide-react';
import BulkImport from '@/components/BulkImport';

const studentFormSchema = z.object({
  // Mandatory
  student_id_diploma: z.string().min(1, 'Diploma Student ID is required'),
  full_name: z.string().min(2, 'Name must be at least 2 characters'),
  gender: z.string().min(1, 'Please select gender'),
  ssc_roll: z.string().min(1, 'SSC Roll is required'),
  ssc_registration: z.string().min(1, 'SSC Registration is required'),
  ssc_passing_year: z.string().min(1, 'SSC Passing Year is required'),
  ssc_board: z.string().min(1, 'Please select SSC Board'),
  personal_email: z.string().email('Please enter a valid email address'),
  date_of_birth: z.string().min(1, 'Date of Birth is required'),
  technology: z.string().min(1, 'Please select technology'),
  semester: z.string().min(1, 'Please select semester'),
  batch: z.string().optional(),
  student_contract: z.string().optional(),
  diploma_registration: z.string().optional(),
  // Optional
  father_name: z.string().optional(),
  mother_name: z.string().optional(),
  guardian_phone: z.string().optional(),
  ssc_group: z.string().optional(),
  address: z.string().optional(),
  permanent_address: z.string().optional(),
  admission_gpa: z.string().optional(),
});

type StudentFormValues = z.infer<typeof studentFormSchema>;

const semesters = [
  { value: '1', label: '1st Semester' }, { value: '2', label: '2nd Semester' },
  { value: '3', label: '3rd Semester' }, { value: '4', label: '4th Semester' },
  { value: '5', label: '5th Semester' }, { value: '6', label: '6th Semester' },
  { value: '7', label: '7th Semester' }, { value: '8', label: '8th Semester' },
];

const genders = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];

const sscBoards = [
  { value: 'dhaka', label: 'Dhaka' }, { value: 'rajshahi', label: 'Rajshahi' },
  { value: 'chittagong', label: 'Chittagong' }, { value: 'comilla', label: 'Comilla' },
  { value: 'jessore', label: 'Jessore' }, { value: 'barisal', label: 'Barisal' },
  { value: 'sylhet', label: 'Sylhet' }, { value: 'dinajpur', label: 'Dinajpur' },
  { value: 'mymensingh', label: 'Mymensingh' }, { value: 'madrasah', label: 'Madrasah' },
  { value: 'technical', label: 'Technical' },
];

const sscGroups = [
  { value: 'science', label: 'Science' },
  { value: 'humanities', label: 'Humanities' },
  { value: 'commerce', label: 'Business Studies' },
  { value: 'vocational', label: 'Vocational' },
  { value: 'dakhil', label: 'Dakhil' },
];

const StudentRegistration = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { isAdmin, loading: roleLoading } = useUserRole(user?.id);
  const { technologies } = useTechnologies();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<StudentFormValues>({
    resolver: zodResolver(studentFormSchema),
    defaultValues: {
      student_id_diploma: '', student_contract: '', diploma_registration: '', full_name: '', gender: '', ssc_roll: '', ssc_registration: '',
      ssc_passing_year: '', ssc_board: '', personal_email: '', date_of_birth: '',
      technology: '', semester: '1', batch: '',
      father_name: '', mother_name: '', guardian_phone: '', ssc_group: '',
      address: '', permanent_address: '', admission_gpa: '',
    },
  });

  if (!user) { navigate('/auth'); return null; }
  if (profileLoading || roleLoading) {
    return <div className="min-h-screen bg-background flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="max-w-md"><CardContent className="pt-6 text-center">
          <h2 className="text-xl font-bold mb-2">Access Denied</h2>
          <p className="text-muted-foreground mb-4">Only administrators can enroll students.</p>
          <Button onClick={() => navigate('/')}>Return to Home</Button>
        </CardContent></Card>
      </div>
    );
  }

  const onSubmit = async (values: StudentFormValues) => {
    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('invite-user', {
        body: {
          email: values.personal_email,
          full_name: values.full_name,
          phone: values.guardian_phone || null,
          role: 'student',
          student_id_diploma: values.student_id_diploma,
          student_contract: values.student_contract || null,
          diploma_registration: values.diploma_registration || null,
          roll_number: values.ssc_roll,
          registration_number: values.ssc_registration,
          technology: values.technology,
          semester: parseInt(values.semester),
          batch: values.batch || null,
          guardian_name: values.father_name || null,
          guardian_phone: values.guardian_phone || null,
          address: values.address || null,
          admission_gpa: values.admission_gpa ? parseFloat(values.admission_gpa) : null,
          gender: values.gender,
          ssc_roll: values.ssc_roll,
          ssc_registration: values.ssc_registration,
          ssc_passing_year: values.ssc_passing_year,
          ssc_board: values.ssc_board,
          ssc_group: values.ssc_group || null,
          personal_email: values.personal_email,
          date_of_birth: values.date_of_birth,
          father_name: values.father_name || null,
          mother_name: values.mother_name || null,
          permanent_address: values.permanent_address || null,
        }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.temp_password) {
        toast.success(`Student enrolled successfully! Temporary Password: ${data.temp_password}`, { duration: 10000 });
      } else {
        toast.success('Student enrolled successfully');
      }
      form.reset();
    } catch (err: any) {
      console.error('Student registration error:', err);
      toast.error(err.message || 'Failed to enroll student');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => { await signOut(); navigate('/auth'); };

  return (
    <div className="min-h-screen bg-background">
      <Header userName={profile?.full_name} userRole="admin" onLogout={handleLogout} />
      <main className="container mx-auto px-4 py-6 max-w-3xl">
        <div className="flex items-center gap-4 mb-6">
          <Button variant="ghost" size="icon" onClick={() => navigate('/student-list')} className="shrink-0">
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Student Enrollment</h1>
            <p className="text-muted-foreground text-sm">Enroll new diploma students individually or via bulk import</p>
          </div>
        </div>

        <BulkImport type="student" />

        <Card className="glass-card mt-6">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-primary" /> Student Information (Single Enrollment)
            </CardTitle>
            <CardDescription>* Indicates required fields</CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                {/* Mandatory - Personal Info */}
                <div>
                  <h3 className="text-sm font-semibold text-primary mb-4 flex items-center gap-2">
                    <User className="w-4 h-4" /> Personal Information (Mandatory)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="student_id_diploma" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Student ID (Diploma) *</FormLabel>
                        <FormControl><div className="relative"><Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="STU-2024-001" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="student_contract" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Student Contract</FormLabel>
                        <FormControl><div className="relative"><Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Contract reference" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="diploma_registration" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Diploma Registration</FormLabel>
                        <FormControl><div className="relative"><Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Diploma registration number" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="full_name" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Student Full Name *</FormLabel>
                        <FormControl><div className="relative"><User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Full name" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="gender" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Gender *</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select gender" /></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {genders.map(g => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="personal_email" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Personal Email *</FormLabel>
                        <FormControl><div className="relative"><Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input type="email" placeholder="student@example.com" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="date_of_birth" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Date of Birth *</FormLabel>
                        <FormControl><div className="relative"><Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input type="date" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>

                <Separator />

                {/* Mandatory - SSC Info */}
                <div>
                  <h3 className="text-sm font-semibold text-primary mb-4 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4" /> SSC / Prior Education (Mandatory)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="ssc_roll" render={({ field }) => (
                      <FormItem>
                        <FormLabel>SSC Roll *</FormLabel>
                        <FormControl><Input placeholder="SSC roll number" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="ssc_registration" render={({ field }) => (
                      <FormItem>
                        <FormLabel>SSC Registration *</FormLabel>
                        <FormControl><Input placeholder="SSC registration number" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="ssc_passing_year" render={({ field }) => (
                      <FormItem>
                        <FormLabel>SSC Passing Year *</FormLabel>
                        <FormControl><Input placeholder="e.g. 2024" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="ssc_board" render={({ field }) => (
                      <FormItem>
                        <FormLabel>SSC Education Board *</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select education board" /></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {sscBoards.map(b => <SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>

                <Separator />

                {/* Academic Info */}
                <div>
                  <h3 className="text-sm font-semibold text-primary mb-4 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4" /> Program & Enrollment
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="technology" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Technology *</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select technology" /></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {technologies.filter(t => t.is_active).map(t => <SelectItem key={t.code} value={t.code}>{t.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="semester" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Semester *</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select semester" /></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {semesters.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="batch" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Batch</FormLabel>
                        <FormControl><Input placeholder="e.g. 2025-26" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="admission_gpa" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Admission SSC GPA</FormLabel>
                        <FormControl><Input type="number" step="0.01" min="0" max="5" placeholder="e.g. 4.50" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>

                <Separator />

                {/* Optional - Family & Contact */}
                <div>
                  <h3 className="text-sm font-semibold text-muted-foreground mb-4 flex items-center gap-2">
                    <Users className="w-4 h-4" /> Additional Details (Optional)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="father_name" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Father's Name</FormLabel>
                        <FormControl><Input placeholder="Father's full name" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="mother_name" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Mother's Name</FormLabel>
                        <FormControl><Input placeholder="Mother's full name" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="guardian_phone" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Guardian Contact Phone</FormLabel>
                        <FormControl><div className="relative"><Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="01XXXXXXXXX" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="ssc_group" render={({ field }) => (
                      <FormItem>
                        <FormLabel>SSC Group</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select SSC group" /></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {sscGroups.map(g => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="address" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Present Address</FormLabel>
                        <FormControl><div className="relative"><MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Present address" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="permanent_address" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Permanent Address</FormLabel>
                        <FormControl><div className="relative"><MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Permanent address" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>

                <div className="flex gap-3 pt-4">
                  <Button type="button" variant="outline" onClick={() => form.reset()} className="flex-1">Reset</Button>
                  <Button type="submit" disabled={isSubmitting} className="flex-1 gradient-primary text-primary-foreground">
                    {isSubmitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Enrolling...</> : <><Save className="w-4 h-4 mr-2" /> Enroll Student</>}
                  </Button>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default StudentRegistration;
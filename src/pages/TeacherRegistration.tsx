import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { onboardUserInNeon } from '@/lib/neon-onboarding';
import { logActivity } from '@/lib/neon-admin';
import { emitSync } from '@/lib/realtime-sync';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import DashboardLayout from '@/components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  ArrowLeft, Loader2, UserPlus, User, Mail, Phone, Briefcase, Building,
  Calendar, BadgeCheck, Save, Globe, Heart, Shield, CreditCard
} from 'lucide-react';
import BulkImport from '@/components/BulkImport';
import CredentialsDialog, { CredentialsTarget } from '@/components/CredentialsDialog';

const teacherFormSchema = z.object({
  full_name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email address'),
  phone: z.string().min(1, 'Official phone number is required'),
  employee_id: z.string().min(1, 'Employee ID is required'),
  designation: z.string().min(1, 'Please select designation'),
  department: z.string().min(1, 'Please select department'),
  system_role: z.string().min(1, 'Please select role'),
  joining_date: z.string().min(1, 'Joining date is required'),
  // Optional
  linkedin_id: z.string().optional(),
  google_sites: z.string().optional(),
  emergency_contact: z.string().optional(),
  nid_number: z.string().optional(),
  blood_group: z.string().optional(),
});

type TeacherFormValues = z.infer<typeof teacherFormSchema>;

const designations = [
  { value: 'Principal', label: 'Principal' },
  { value: 'Vice Principal', label: 'Vice Principal' },
  { value: 'Chief Instructor', label: 'Chief Instructor' },
  { value: 'Senior Instructor', label: 'Senior Instructor' },
  { value: 'Instructor', label: 'Instructor' },
  { value: 'Junior Instructor', label: 'Junior Instructor' },
  { value: 'Lecturer', label: 'Lecturer' },
  { value: 'Senior Lecturer', label: 'Senior Lecturer' },
  { value: 'Lab Assistant', label: 'Lab Assistant' },
];

const departments = [
  { value: 'Computer Science & Technology', label: 'Computer Science & Technology' },
  { value: 'Civil Technology', label: 'Civil Technology' },
  { value: 'Electrical Technology', label: 'Electrical Technology' },
  { value: 'Mechanical Technology', label: 'Mechanical Technology' },
  { value: 'Automobile Technology', label: 'Automobile Technology' },
  { value: 'Textile Technology', label: 'Textile Technology' },
  { value: 'Non-Tech Department', label: 'Non-Tech Department' },
];

const systemRoles = [
  { value: 'teacher', label: 'Teacher' },
  { value: 'hod', label: 'Head of Department (HOD)' },
  { value: 'admin', label: 'Admin' },
  { value: 'accountant', label: 'Accounts Officer' },
];

const bloodGroups = [
  { value: 'A+', label: 'A+' }, { value: 'A-', label: 'A-' },
  { value: 'B+', label: 'B+' }, { value: 'B-', label: 'B-' },
  { value: 'AB+', label: 'AB+' }, { value: 'AB-', label: 'AB-' },
  { value: 'O+', label: 'O+' }, { value: 'O-', label: 'O-' },
];

const TeacherRegistration = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { isAdmin, loading: roleLoading } = useUserRole(user?.id);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [credentialsTarget, setCredentialsTarget] = useState<CredentialsTarget | null>(null);

  const form = useForm<TeacherFormValues>({
    resolver: zodResolver(teacherFormSchema),
    defaultValues: {
      full_name: '', email: '', phone: '', employee_id: '',
      designation: '', department: '', system_role: 'teacher', joining_date: '',
      linkedin_id: '', google_sites: '', emergency_contact: '', nid_number: '', blood_group: '',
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
          <p className="text-muted-foreground mb-4">Only administrators can onboard faculty & staff.</p>
          <Button onClick={() => navigate('/')}>Return to Home</Button>
        </CardContent></Card>
      </div>
    );
  }

  const onSubmit = async (values: TeacherFormValues) => {
    setIsSubmitting(true);
    try {
      const { data: existingTeacher } = await supabase
        .from('teachers')
        .select('id, is_deleted')
        .eq('employee_id', values.employee_id.trim())
        .maybeSingle();
      if (existingTeacher) {
        toast.error(
          existingTeacher.is_deleted
            ? 'This Employee ID exists in Recycle Bin — restore or permanently delete it first'
            : 'This Employee ID is already registered'
        );
        setIsSubmitting(false);
        return;
      }

      const result = await onboardUserInNeon({
        email: values.email,
        full_name: values.full_name,
        phone: values.phone,
        role: 'teacher',
        employee_id: values.employee_id,
        designation: values.designation,
        department: values.department,
        user_system_role: values.system_role,
        joining_date: values.joining_date || null,
        linkedin_id: values.linkedin_id || null,
        google_sites: values.google_sites || null,
        emergency_contact: values.emergency_contact || null,
        nid_number: values.nid_number || null,
        blood_group: values.blood_group || null,
      });

      await logActivity('create', 'teacher', result.user_id ?? values.employee_id, {
        name: values.full_name.trim(),
        email: values.email.trim(),
        role: values.system_role,
      });
      emitSync(['teachers', 'users', 'roles']);

      toast.success(result.message, { duration: result.temp_password ? 10000 : 4000 });
      setCredentialsTarget({
        userId: result.user_id,
        email: values.email.trim(),
        fullName: values.full_name.trim(),
        roleLabel: values.system_role,
        employeeOrRoll: values.employee_id.trim(),
        tempPassword: result.temp_password,
      });
      form.reset();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Failed to register faculty member');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => { await signOut(); navigate('/auth'); };

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <Button variant="ghost" size="icon" onClick={() => navigate('/admin')} className="shrink-0">
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Teacher & Staff Registration</h1>
            <p className="text-muted-foreground text-sm">Enroll new faculty members and staff accounts</p>
          </div>
        </div>

        <BulkImport type="teacher" />

        <Card className="glass-card mt-6">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-primary" /> Faculty Details (Single Registration)
            </CardTitle>
            <CardDescription>* Indicates required fields</CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                {/* Mandatory Fields */}
                <div>
                  <h3 className="text-sm font-semibold text-primary mb-4 flex items-center gap-2">
                    <BadgeCheck className="w-4 h-4" /> Required Information (Mandatory)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="employee_id" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Employee ID *</FormLabel>
                        <FormControl><div className="relative"><BadgeCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="EMP-001" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="full_name" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Full Name *</FormLabel>
                        <FormControl><div className="relative"><User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Full name" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="designation" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Designation *</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl><SelectTrigger><div className="flex items-center gap-2"><Briefcase className="w-4 h-4 text-muted-foreground" /><SelectValue placeholder="Select designation" /></div></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {designations.map(d => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="department" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Department *</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl><SelectTrigger><div className="flex items-center gap-2"><Building className="w-4 h-4 text-muted-foreground" /><SelectValue placeholder="Select department" /></div></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {departments.map(d => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="phone" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Official Phone Number *</FormLabel>
                        <FormControl><div className="relative"><Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="01XXXXXXXXX" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="email" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Official Email *</FormLabel>
                        <FormControl><div className="relative"><Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input type="email" placeholder="faculty@diet.edu.bd" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="system_role" render={({ field }) => (
                      <FormItem>
                        <FormLabel>System Role *</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl><SelectTrigger><div className="flex items-center gap-2"><Shield className="w-4 h-4 text-muted-foreground" /><SelectValue placeholder="Select system role" /></div></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {systemRoles.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="joining_date" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Joining Date *</FormLabel>
                        <FormControl><div className="relative"><Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input type="date" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>

                <Separator />

                {/* Optional Fields */}
                <div>
                  <h3 className="text-sm font-semibold text-muted-foreground mb-4 flex items-center gap-2">
                    <Globe className="w-4 h-4" /> Additional Information (Optional)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="linkedin_id" render={({ field }) => (
                      <FormItem>
                        <FormLabel>LinkedIn Profile</FormLabel>
                        <FormControl><div className="relative"><Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="linkedin.com/in/username" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="google_sites" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Google Sites / Portfolio</FormLabel>
                        <FormControl><div className="relative"><Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="sites.google.com/..." className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="emergency_contact" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Emergency Contact</FormLabel>
                        <FormControl><div className="relative"><Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="01XXXXXXXXX" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nid_number" render={({ field }) => (
                      <FormItem>
                        <FormLabel>NID Number</FormLabel>
                        <FormControl><div className="relative"><CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="National ID number" className="pl-10" {...field} /></div></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="blood_group" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Blood Group</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl><SelectTrigger><div className="flex items-center gap-2"><Heart className="w-4 h-4 text-muted-foreground" /><SelectValue placeholder="Select blood group" /></div></SelectTrigger></FormControl>
                          <SelectContent className="bg-popover border shadow-lg z-50">
                            {bloodGroups.map(b => <SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>

                <Separator />

                <div className="flex justify-end gap-4">
                  <Button type="button" variant="outline" onClick={() => form.reset()}>Reset</Button>
                  <Button type="submit" disabled={isSubmitting} className="gradient-primary text-primary-foreground">
                    {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                    Register Faculty
                  </Button>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>
      <CredentialsDialog target={credentialsTarget} onClose={() => setCredentialsTarget(null)} />
    </DashboardLayout>
  );
};

export default TeacherRegistration;
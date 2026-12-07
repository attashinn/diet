import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('Class notification cron job started');
    
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Get current time in Bangladesh timezone (UTC+6)
    const now = new Date();
    const bdOffset = 6 * 60; // Bangladesh is UTC+6
    const bdTime = new Date(now.getTime() + (bdOffset - now.getTimezoneOffset()) * 60000);
    
    const currentDay = bdTime.getDay();
    const currentHour = bdTime.getHours();
    const currentMinute = bdTime.getMinutes();
    
    console.log(`Current BD time: ${bdTime.toISOString()}, Day: ${currentDay}, Hour: ${currentHour}, Minute: ${currentMinute}`);
    
    // Calculate time 10 minutes from now
    const notifyTime = new Date(bdTime);
    notifyTime.setMinutes(notifyTime.getMinutes() + 10);
    const notifyHour = notifyTime.getHours();
    const notifyMinute = notifyTime.getMinutes();
    
    // Format times for comparison (HH:MM)
    const notifyTimeStr = `${notifyHour.toString().padStart(2, '0')}:${notifyMinute.toString().padStart(2, '0')}`;
    
    console.log(`Looking for classes starting at: ${notifyTimeStr}`);
    
    // Get routines starting in 10 minutes
    const { data: routines, error: routinesError } = await supabase
      .from('routines')
      .select(`
        id, start_time, end_time, semester, technology_code,
        batch_id, room_number, teacher_id, subject_id
      `)
      .eq('day_of_week', currentDay)
      .eq('is_active', true)
      .eq('status', 'published')
      .gte('start_time', notifyTimeStr + ':00')
      .lt('start_time', notifyTimeStr + ':59');

    if (routinesError) {
      console.error('Error fetching routines:', routinesError);
      throw new Error('রুটিন তথ্য আনতে সমস্যা হয়েছে');
    }

    console.log(`Found ${routines?.length || 0} routines starting in 10 minutes`);

    if (!routines || routines.length === 0) {
      return new Response(
        JSON.stringify({ success: true, message: 'No upcoming classes', notifications: 0 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let notificationsCreated = 0;

    for (const routine of routines) {
      // Fetch subject info
      const { data: subject } = await supabase
        .from('subjects')
        .select('id, name, name_bn, code')
        .eq('id', routine.subject_id)
        .single();

      // Fetch teacher info
      const { data: teacher } = await supabase
        .from('teachers')
        .select('id, profile_id')
        .eq('id', routine.teacher_id)
        .single();

      let teacherProfile = null;
      if (teacher?.profile_id) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, full_name, user_id')
          .eq('id', teacher.profile_id)
          .single();
        teacherProfile = profile;
      }

      const subjectName = subject?.name_bn || subject?.name || 'বিষয়';
      const subjectCode = subject?.code || '';
      const roomNumber = routine.room_number || 'N/A';
      
      // Create notification for teacher
      if (teacherProfile?.user_id) {
        const { error: teacherNotifError } = await supabase
          .from('notifications')
          .insert({
            user_id: teacherProfile.user_id,
            type: 'class_reminder',
            title: '⏰ ক্লাস শুরু হতে ১০ মিনিট বাকি!',
            message: `${subjectName} (${subjectCode}) ক্লাস ${routine.start_time.slice(0, 5)}-এ শুরু হবে। রুম: ${roomNumber}`,
            reference_type: 'routine',
            reference_id: routine.id
          });

        if (teacherNotifError) {
          console.error('Error creating teacher notification:', teacherNotifError);
        } else {
          notificationsCreated++;
          console.log(`Created notification for teacher: ${teacherProfile.full_name}`);
        }
      }

      // Get students in this batch/semester/technology to notify them
      const { data: students, error: studentsError } = await supabase
        .from('students')
        .select('id, profile_id')
        .eq('technology', routine.technology_code)
        .eq('semester', routine.semester)
        .eq('batch', routine.batch_id);

      if (studentsError) {
        console.error('Error fetching students:', studentsError);
        continue;
      }

      console.log(`Found ${students?.length || 0} students for routine ${routine.id}`);

      for (const student of (students || [])) {
        if (student.profile_id) {
          // Fetch student's profile for user_id
          const { data: studentProfile } = await supabase
            .from('profiles')
            .select('id, user_id')
            .eq('id', student.profile_id)
            .single();

          if (studentProfile?.user_id) {
            const { error: studentNotifError } = await supabase
              .from('notifications')
              .insert({
                user_id: studentProfile.user_id,
                type: 'class_reminder',
                title: '⏰ ক্লাস শুরু হতে ১০ মিনিট বাকি!',
                message: `${subjectName} (${subjectCode}) ক্লাস ${routine.start_time.slice(0, 5)}-এ শুরু হবে। রুম: ${roomNumber}। শিক্ষক: ${teacherProfile?.full_name || 'N/A'}`,
                reference_type: 'routine',
                reference_id: routine.id
              });

            if (studentNotifError) {
              console.error('Error creating student notification:', studentNotifError);
            } else {
              notificationsCreated++;
            }
          }
        }
      }
    }
    console.log(`Total notifications created: ${notificationsCreated}`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: `Created ${notificationsCreated} notifications`,
        routinesProcessed: routines.length,
        notifications: notificationsCreated
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in class-notification function:', error);
    return new Response(
      JSON.stringify({ success: false, error: 'নোটিফিকেশন তৈরি করতে সমস্যা হয়েছে' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

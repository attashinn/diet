import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Authorization required' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    // Verify the caller is authenticated
    const { data: { user }, error: authError } = await supabaseUser.auth.getUser();
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid authentication' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verify admin role
    const { data: isAdmin } = await supabaseAdmin.rpc('has_role', {
      _user_id: user.id,
      _role: 'admin'
    });

    if (!isAdmin) {
      return new Response(
        JSON.stringify({ error: 'Only admins can delete users' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = await req.json();
    const { exclude_user_id } = body; // Admin's own user ID to exclude

    // List all auth users
    const { data: allUsers, error: listError } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
    if (listError) {
      console.error('Error listing users:', listError);
      return new Response(
        JSON.stringify({ error: 'ব্যবহারকারী তালিকা লোড করতে সমস্যা' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const usersToDelete = allUsers.users.filter(u => u.id !== exclude_user_id);
    console.log(`Found ${usersToDelete.length} users to delete (excluding admin)`);

    let deleted = 0;
    let errors = 0;

    for (const u of usersToDelete) {
      try {
        // Delete related data first (cascading should handle most, but be safe)
        // user_roles, teachers (via profile), students (via profile), profiles
        const { data: profile } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('user_id', u.id)
          .maybeSingle();

        if (profile) {
          // Delete teacher records
          await supabaseAdmin.from('teachers').delete().eq('profile_id', profile.id);
          // Delete student records
          await supabaseAdmin.from('students').delete().eq('profile_id', profile.id);
          // Delete profile
          await supabaseAdmin.from('profiles').delete().eq('id', profile.id);
        }

        // Delete user roles
        await supabaseAdmin.from('user_roles').delete().eq('user_id', u.id);
        // Delete notifications
        await supabaseAdmin.from('notifications').delete().eq('user_id', u.id);

        // Delete auth user
        const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(u.id);
        if (deleteError) {
          console.error(`Error deleting user ${u.email}:`, deleteError);
          errors++;
        } else {
          console.log(`Deleted user: ${u.email}`);
          deleted++;
        }
      } catch (err) {
        console.error(`Error processing user ${u.email}:`, err);
        errors++;
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `${deleted} জন ব্যবহারকারী মুছে ফেলা হয়েছে। ${errors > 0 ? `${errors} জনের ক্ষেত্রে সমস্যা হয়েছে।` : ''}`,
        deleted,
        errors,
        total: usersToDelete.length
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Unexpected error:', error);
    return new Response(
      JSON.stringify({ error: 'একটি অপ্রত্যাশিত সমস্যা হয়েছে' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

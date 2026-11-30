import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface NotificationPayload {
  user_id?: string
  user_ids?: string[]
  role?: 'student' | 'teacher' | 'admin' | 'accountant'
  title: string
  message: string
  type: string
  reference_id?: string
  reference_type?: string
  scheduled_for?: string
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    if (req.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const authHeader = req.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      console.error('Missing or invalid authorization header')
      return new Response(
        JSON.stringify({ error: 'Unauthorized - missing token' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    )

    const token = authHeader.replace('Bearer ', '')
    const { data: claimsData, error: claimsError } = await supabaseUser.auth.getClaims(token)
    
    if (claimsError || !claimsData?.claims) {
      console.error('Token verification failed:', claimsError)
      return new Response(
        JSON.stringify({ error: 'Unauthorized - invalid token' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const userId = claimsData.claims.sub
    console.log('Authenticated user:', userId)

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const { data: userRole, error: roleError } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .single()

    if (roleError || !userRole) {
      console.error('Role check failed:', roleError)
      return new Response(
        JSON.stringify({ error: 'অনুমতি নেই - ভূমিকা পাওয়া যায়নি' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!['admin', 'teacher'].includes(userRole.role)) {
      console.error('Insufficient permissions. User role:', userRole.role)
      return new Response(
        JSON.stringify({ error: 'অনুমতি নেই - পর্যাপ্ত অধিকার নেই' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('User role verified:', userRole.role)

    const body: NotificationPayload = await req.json()
    console.log('Notification payload:', JSON.stringify(body))

    if (!body.title || !body.message || !body.type) {
      return new Response(
        JSON.stringify({ error: 'শিরোনাম, বার্তা এবং ধরন আবশ্যক' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    let targetUserIds: string[] = []

    if (body.user_id) {
      targetUserIds = [body.user_id]
    } else if (body.user_ids && body.user_ids.length > 0) {
      targetUserIds = body.user_ids
    } else if (body.role) {
      const { data: profiles, error: profilesError } = await supabaseAdmin
        .from('profiles')
        .select('user_id')
        .eq('role', body.role)
        .not('user_id', 'is', null)

      if (profilesError) {
        console.error('Error fetching profiles:', profilesError)
        return new Response(
          JSON.stringify({ error: 'লক্ষ্য ব্যবহারকারী খুঁজে পেতে সমস্যা হয়েছে' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      targetUserIds = profiles
        .filter(p => p.user_id)
        .map(p => p.user_id as string)
    } else {
      return new Response(
        JSON.stringify({ error: 'user_id, user_ids, বা role নির্দিষ্ট করতে হবে' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (targetUserIds.length === 0) {
      return new Response(
        JSON.stringify({ error: 'কোনো লক্ষ্য ব্যবহারকারী পাওয়া যায়নি' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`Sending notifications to ${targetUserIds.length} users`)

    const notifications = targetUserIds.map(targetUserId => ({
      user_id: targetUserId,
      title: body.title,
      message: body.message,
      type: body.type,
      reference_id: body.reference_id || null,
      reference_type: body.reference_type || null,
      scheduled_for: body.scheduled_for || null,
      is_read: false
    }))

    const { data: insertedNotifications, error: insertError } = await supabaseAdmin
      .from('notifications')
      .insert(notifications)
      .select('id')

    if (insertError) {
      console.error('Error inserting notifications:', insertError)
      return new Response(
        JSON.stringify({ error: 'নোটিফিকেশন তৈরি করতে সমস্যা হয়েছে' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`Successfully created ${insertedNotifications?.length || 0} notifications`)

    return new Response(
      JSON.stringify({
        success: true,
        count: insertedNotifications?.length || 0,
        message: `Notifications sent to ${targetUserIds.length} user(s)`
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('Unexpected error:', error)
    return new Response(
      JSON.stringify({ error: 'একটি অপ্রত্যাশিত সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

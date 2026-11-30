import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

// Allowed origins for CORS
const ALLOWED_ORIGINS = [
  'https://bteb-buddy.lovable.app',
  'https://id-preview--81f418c0-f661-482d-9e64-a70c97c52e27.lovable.app',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:8080'
];

const getCorsHeaders = (origin: string | null) => {
  const allowedOrigin = origin && ALLOWED_ORIGINS.some(allowed => origin.startsWith(allowed.replace(/\/$/, '')))
    ? origin
    : ALLOWED_ORIGINS[0];
  
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Credentials': 'true'
  };
};

interface WelcomeEmailRequest {
  name: string;
  email: string;
  role: string;
  resetLink?: string;
}

const handler = async (req: Request): Promise<Response> => {
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { name, email, role, resetLink }: WelcomeEmailRequest = await req.json();

    console.log(`Sending welcome email to ${email} for ${role}`);

    if (!name || !email || !role) {
      throw new Error("নাম, ইমেইল এবং রোল আবশ্যক");
    }

    // Skip dummy emails
    if (email.endsWith("@student.dpi")) {
      console.log("Skipping dummy email:", email);
      return new Response(
        JSON.stringify({ message: "ডামি ইমেইলে পাঠানো হয়নি" }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const roleLabel = role === "teacher" ? "শিক্ষক" : "শিক্ষার্থী";
    const loginUrl = `${req.headers.get("origin") || "https://bteb-buddy.lovable.app"}/auth`;

    // Use password reset link instead of plaintext password
    const actionSection = resetLink
      ? `
        <div style="background-color: #f3f4f6; padding: 16px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0 0 8px 0; color: #374151; font-weight: 600;">আপনার একাউন্ট সেটআপ করুন:</p>
          <p style="margin: 0 0 12px 0; color: #6b7280; font-size: 14px;">নিচের বাটনে ক্লিক করে আপনার পাসওয়ার্ড সেট করুন। এই লিংক সীমিত সময়ের জন্য কার্যকর।</p>
          <div style="text-align: center;">
            <a href="${resetLink}" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              🔑 পাসওয়ার্ড সেট করুন
            </a>
          </div>
          <p style="margin: 12px 0 0 0; color: #6b7280; font-size: 13px;">⚠️ এই লিংক শুধুমাত্র একবার ব্যবহারযোগ্য এবং কিছু সময় পর মেয়াদ শেষ হয়ে যাবে।</p>
        </div>
      `
      : `
        <div style="margin: 24px 0;">
          <a href="${loginUrl}" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px;">
            🔐 লগইন করুন
          </a>
        </div>
      `;

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "BTEB Buddy <onboarding@resend.dev>",
        to: [email],
        subject: `স্বাগতম ${name}! - BTEB Buddy`,
        html: `
          <!DOCTYPE html>
          <html lang="bn">
          <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
          </head>
          <body style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
              <h1 style="color: white; margin: 0; font-size: 28px;">🎓 BTEB Buddy</h1>
              <p style="color: rgba(255,255,255,0.9); margin: 10px 0 0 0;">বাংলাদেশ কারিগরি শিক্ষা বোর্ড ম্যানেজমেন্ট সিস্টেম</p>
            </div>
            
            <div style="background: white; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
              <h2 style="color: #1f2937; margin-top: 0;">স্বাগতম, ${name}! 👋</h2>
              
              <p style="color: #4b5563;">
                আপনাকে <strong>BTEB Buddy</strong> সিস্টেমে <strong style="color: #10b981;">${roleLabel}</strong> হিসেবে যোগ করা হয়েছে।
              </p>
              
              ${actionSection}
              
              <div style="background-color: #ecfdf5; padding: 16px; border-radius: 8px; border-left: 4px solid #10b981;">
                <h3 style="margin: 0 0 12px 0; color: #065f46;">BTEB Buddy এ আপনি পাবেন:</h3>
                <ul style="margin: 0; padding-left: 20px; color: #047857;">
                  ${role === "teacher" ? `
                    <li>শিক্ষার্থীদের উপস্থিতি ম্যানেজমেন্ট</li>
                    <li>মূল্যায়ন ও মার্কস এন্ট্রি</li>
                    <li>সাবজেক্ট অ্যাসাইনমেন্ট</li>
                    <li>রেজাল্ট শিট তৈরি</li>
                  ` : `
                    <li>উপস্থিতি রেকর্ড দেখুন</li>
                    <li>পরীক্ষার ফলাফল</li>
                    <li>ফি পেমেন্ট স্ট্যাটাস</li>
                    <li>ব্যক্তিগত ড্যাশবোর্ড</li>
                  `}
                </ul>
              </div>
              
              <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
              
              <p style="color: #6b7280; font-size: 14px; margin-bottom: 0;">
                কোনো সমস্যা হলে আপনার প্রতিষ্ঠানের অ্যাডমিনের সাথে যোগাযোগ করুন।
              </p>
            </div>
            
            <p style="text-align: center; color: #9ca3af; font-size: 12px; margin-top: 20px;">
              © ${new Date().getFullYear()} BTEB Buddy. সর্বস্বত্ব সংরক্ষিত।
            </p>
          </body>
          </html>
        `,
      }),
    });

    const emailData = await emailResponse.json();

    if (!emailResponse.ok) {
      console.error("Email API error:", emailData);
      throw new Error("ইমেইল পাঠাতে সমস্যা হয়েছে");
    }

    console.log("Welcome email sent successfully");

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error sending welcome email:", error);
    return new Response(
      JSON.stringify({ error: 'ইমেইল পাঠাতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।' }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);

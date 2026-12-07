import { attachDatabasePool, upgradeWebSocket } from "@neon/functions";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { Client, Pool } from "pg";
import crypto from "node:crypto";

const databaseUrl = process.env.DATABASE_URL;
const unpooledUrl = process.env.DATABASE_URL_UNPOOLED || databaseUrl;
const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
const authBaseUrl = process.env.NEON_AUTH_BASE_URL;

if (!databaseUrl) throw new Error("DATABASE_URL is required");
if (!jwksUrl || !authBaseUrl) throw new Error("NEON_AUTH_JWKS_URL and NEON_AUTH_BASE_URL are required");

const pool = new Pool({ connectionString: databaseUrl, max: 5 });
attachDatabasePool(pool);

const jwks = createRemoteJWKSet(new URL(jwksUrl));
const issuer = new URL(authBaseUrl).origin;

const s3 = new S3Client({
  forcePathStyle: true,
});
const AVATAR_BUCKET = "avatars";
const ASSIGNMENT_BUCKET = "assignments";
const MATERIALS_BUCKET = "materials";
const MAX_ASSIGNMENT_FILE_BYTES = 15 * 1024 * 1024;
const MAX_MATERIAL_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_ASSIGNMENT_EXTS = new Set([
  "pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx",
  "txt", "csv", "md", "zip", "png", "jpg", "jpeg", "webp",
]);

function validateDocumentFile(rawName: string | undefined, fileSize: number | undefined, maxBytes: number) {
  const safeBase = (rawName || "file.pdf").trim().replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "resource";
  const ext = (safeBase.split(".").pop() || "").toLowerCase();
  if (!ALLOWED_ASSIGNMENT_EXTS.has(ext)) {
    return { error: `Unsupported file extension .${ext || "unknown"}`, safeBase };
  }
  if (fileSize && fileSize > maxBytes) {
    return { error: `File size exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`, safeBase };
  }
  return { error: null, safeBase };
}

const clients = new Set<WebSocket>();
let listenerStarted = false;

async function startPostgresListener() {
  if (listenerStarted || !unpooledUrl) return;
  listenerStarted = true;

  const connectLoop = async () => {
    const client = new Client({ connectionString: unpooledUrl });
    client.on("error", (err) => {
      console.error("PG listener error:", err.message);
    });
    client.on("end", () => {
      setTimeout(connectLoop, 3000);
    });

    try {
      await client.connect();
      await client.query("LISTEN diet_realtime");
      client.on("notification", (msg) => {
        if (!msg.payload) return;
        for (const ws of clients) {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(msg.payload);
            } catch {
              clients.delete(ws);
            }
          }
        }
      });
    } catch (err: any) {
      console.error("PG LISTEN connect failed:", err?.message || err);
      try {
        await client.end();
      } catch {}
      setTimeout(connectLoop, 5000);
    }
  };

  void connectLoop();
}

void startPostgresListener();

function corsHeaders(request: Request): Headers {
  const origin = request.headers.get("origin") || "*";
  const headers = new Headers({
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  });
  return headers;
}

function json(request: Request, body: unknown, status = 200): Response {
  const headers = corsHeaders(request);
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(body), { status, headers });
}

async function verifyJwt(token: string | null): Promise<{ userId: string } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer });
    if (!payload.sub) return null;
    return { userId: String(payload.sub) };
  } catch {
    return null;
  }
}

async function getBearerIdentity(request: Request): Promise<{ userId: string } | null> {
  const auth = request.headers.get("authorization");
  if (!auth?.toLowerCase().startsWith("bearer ")) return null;
  return verifyJwt(auth.slice(7).trim());
}

function hashBetterAuthPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const N = 16384;
  const r = 16;
  const p = 1;
  const key = crypto
    .scryptSync(password.normalize("NFKC"), salt, 64, {
      N,
      r,
      p,
      maxmem: 128 * N * r * 2,
    })
    .toString("hex");
  return `${salt}:${key}`;
}

function generateTempPassword(): string {
  const random = crypto.randomBytes(4).toString("hex");
  return `Diet@${random}`;
}

async function isUserAdmin(userId: string): Promise<boolean> {
  const { rows } = await pool.query(
    "SELECT 1 FROM public.user_roles WHERE user_id = $1 AND role = 'admin' LIMIT 1",
    [userId]
  );
  return rows.length > 0;
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.headers.get("upgrade")?.toLowerCase() === "websocket" && path === "/ws") {
      const identity = await verifyJwt(url.searchParams.get("token"));
      if (!identity) {
        return new Response("Unauthorized", { status: 401 });
      }
      const { socket, response } = upgradeWebSocket(request);
      clients.add(socket);

      const keepalive = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "ping", ts: Date.now() }));
        }
      }, 30000);

      socket.addEventListener("close", () => {
        clearInterval(keepalive);
        clients.delete(socket);
      });
      socket.addEventListener("error", () => {
        clearInterval(keepalive);
        clients.delete(socket);
      });
      socket.addEventListener("message", (event) => {
        if (event.data === "ping" && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "pong", ts: Date.now() }));
        }
      });

      return response;
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (request.method === "GET" && (path === "/" || path === "/health")) {
      return json(request, {
        ok: true,
        branch: process.env.NEON_BRANCH || null,
        wsClients: clients.size,
      });
    }

    const identity = await getBearerIdentity(request);
    if (!identity) {
      return json(request, { error: "Unauthorized" }, 401);
    }

    if (request.method === "POST" && path === "/admin/set-temp-password") {
      if (!(await isUserAdmin(identity.userId))) {
        return json(request, { error: "Admin access required" }, 403);
      }

      const body = (await request.json().catch(() => null)) as {
        userId?: string;
        email?: string;
        password?: string;
      } | null;

      const rawEmail = body?.email?.trim().toLowerCase() || "";
      const rawUserId = body?.userId?.trim() || "";
      if (!rawEmail && !rawUserId) {
        return json(request, { error: "userId or email is required" }, 400);
      }

      const tempPassword =
        body?.password && body.password.trim().length >= 6
          ? body.password.trim()
          : generateTempPassword();
      const hashedPassword = hashBetterAuthPassword(tempPassword);

      const client = await pool.connect();
      try {
        await client.query("BEGIN");

        let authUser: { id: string; email: string; name: string } | undefined;
        if (rawUserId) {
          const { rows } = await client.query(
            'SELECT id, email, name FROM neon_auth."user" WHERE id = $1 LIMIT 1',
            [rawUserId]
          );
          authUser = rows[0];
        }
        if (!authUser && rawEmail) {
          const { rows } = await client.query(
            'SELECT id, email, name FROM neon_auth."user" WHERE lower(email) = $1 LIMIT 1',
            [rawEmail]
          );
          authUser = rows[0];
        }

        const { rows: profRows } = await client.query(
          rawUserId
            ? "SELECT id, user_id, email, full_name, role FROM public.profiles WHERE user_id = $1 OR lower(email) = $2 LIMIT 1"
            : "SELECT id, user_id, email, full_name, role FROM public.profiles WHERE lower(email) = $1 LIMIT 1",
          rawUserId ? [rawUserId, rawEmail] : [rawEmail]
        );
        const profile = profRows[0];

        const targetEmail = authUser?.email || profile?.email || rawEmail;
        const targetName = authUser?.name || profile?.full_name || targetEmail.split("@")[0];
        if (!targetEmail) {
          await client.query("ROLLBACK");
          return json(request, { error: "User email not found" }, 404);
        }

        if (!authUser) {
          const newId = profile?.user_id || rawUserId || crypto.randomUUID();
          const { rows: insertedUser } = await client.query(
            `INSERT INTO neon_auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, true, now(), now())
             RETURNING id, email, name`,
            [newId, targetName, targetEmail.toLowerCase()]
          );
          authUser = insertedUser[0];
        }

        const { rows: existingAcc } = await client.query(
          'SELECT id FROM neon_auth.account WHERE "userId" = $1 AND "providerId" = \'credential\' LIMIT 1',
          [authUser.id]
        );

        if (existingAcc[0]) {
          await client.query(
            'UPDATE neon_auth.account SET password = $1, "updatedAt" = now() WHERE id = $2',
            [hashedPassword, existingAcc[0].id]
          );
        } else {
          await client.query(
            `INSERT INTO neon_auth.account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
             VALUES ($1, $2, 'credential', $3, $4, now(), now())`,
            [crypto.randomUUID(), authUser.id, authUser.id, hashedPassword]
          );
        }

        const { rows: actorRows } = await client.query(
          "SELECT full_name, role FROM public.profiles WHERE user_id = $1 LIMIT 1",
          [identity.userId]
        );
        await client.query(
          `INSERT INTO public.activity_logs (user_id, user_role, user_name, action, target_type, target_id, details)
           VALUES ($1, $2, $3, 'update', 'role', $4, $5::jsonb)`,
          [
            identity.userId,
            actorRows[0]?.role || "admin",
            actorRows[0]?.full_name || "Administrator",
            authUser.id,
            JSON.stringify({
              action: "set_temp_password",
              name: targetName,
              email: targetEmail,
            }),
          ]
        );

        await client.query("COMMIT");
        return json(request, {
          success: true,
          userId: authUser.id,
          email: targetEmail,
          fullName: targetName,
          role: profile?.role || "teacher",
          tempPassword,
        });
      } catch (err: any) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("set-temp-password failed:", err);
        return json(request, { error: err?.message || "Failed to set temporary password" }, 500);
      } finally {
        client.release();
      }
    }

    if (request.method === "POST" && path === "/admin/delete-user") {
      if (!(await isUserAdmin(identity.userId))) {
        return json(request, { error: "Admin access required" }, 403);
      }

      const body = (await request.json().catch(() => null)) as { targetUserId?: string } | null;
      const targetUserId = body?.targetUserId?.trim();
      if (!targetUserId) {
        return json(request, { error: "targetUserId is required" }, 400);
      }
      if (targetUserId === identity.userId) {
        return json(request, { error: "Cannot delete your own admin account" }, 400);
      }

      const client = await pool.connect();
      try {
        await client.query("BEGIN");

        const { rows: profRows } = await client.query(
          "SELECT id, full_name, email, role FROM public.profiles WHERE user_id = $1 LIMIT 1",
          [targetUserId]
        );
        const profile = profRows[0];

        if (profile?.id) {
          await client.query("UPDATE public.student_fees SET recorded_by = NULL WHERE recorded_by = $1", [profile.id]);
          await client.query("UPDATE public.payments SET recorded_by = NULL WHERE recorded_by = $1", [profile.id]);
          await client.query("DELETE FROM public.profiles WHERE id = $1", [profile.id]);
        }

        await client.query("DELETE FROM public.notifications WHERE user_id = $1", [targetUserId]);
        await client.query("DELETE FROM public.user_roles WHERE user_id = $1", [targetUserId]);
        await client.query('DELETE FROM neon_auth.session WHERE "userId" = $1', [targetUserId]);
        await client.query('DELETE FROM neon_auth.account WHERE "userId" = $1', [targetUserId]);
        await client.query("DELETE FROM neon_auth.user WHERE id = $1", [targetUserId]);

        const { rows: actorRows } = await client.query(
          "SELECT full_name, role FROM public.profiles WHERE user_id = $1 LIMIT 1",
          [identity.userId]
        );
        await client.query(
          `INSERT INTO public.activity_logs (user_id, user_role, user_name, action, target_type, target_id, details)
           VALUES ($1, $2, $3, 'delete', 'role', $4, $5::jsonb)`,
          [
            identity.userId,
            actorRows[0]?.role || "admin",
            actorRows[0]?.full_name || "Administrator",
            targetUserId,
            JSON.stringify({
              name: profile?.full_name || "Unknown",
              email: profile?.email || "",
              role: profile?.role || "",
              auth_deleted: true,
            }),
          ]
        );

        await client.query("COMMIT");
        return json(request, { success: true, authDeleted: true });
      } catch (err: any) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("delete-user failed:", err);
        return json(request, { error: err?.message || "Delete failed" }, 500);
      } finally {
        client.release();
      }
    }

    if (request.method === "POST" && path === "/storage/avatar-upload-url") {
      const body = (await request.json().catch(() => null)) as {
        contentType?: string;
        fileName?: string;
      } | null;
      const contentType = body?.contentType || "image/jpeg";
      if (!contentType.startsWith("image/")) {
        return json(request, { error: "Only image uploads are allowed" }, 400);
      }

      const ext = (body?.fileName?.split(".").pop() || "jpg").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "jpg";
      const key = `${identity.userId}/${crypto.randomUUID()}.${ext}`;

      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: AVATAR_BUCKET,
          Key: key,
          ContentType: contentType,
          CacheControl: "public, max-age=31536000, immutable",
        }),
        { expiresIn: 300 }
      );

      const viewUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: AVATAR_BUCKET, Key: key }),
        { expiresIn: 3600 }
      );

      return json(request, { key, uploadUrl, viewUrl });
    }

    if (request.method === "GET" && path === "/storage/avatar-url") {
      const key = url.searchParams.get("key")?.trim();
      if (!key) {
        return json(request, { error: "key is required" }, 400);
      }
      const viewUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: AVATAR_BUCKET, Key: key }),
        { expiresIn: 3600 }
      );
      return json(request, { url: viewUrl });
    }

    if (request.method === "POST" && path === "/storage/assignment-upload-url") {
      const body = (await request.json().catch(() => null)) as {
        scope?: "prompt" | "submission";
        assignmentId?: string;
        teacherAssignmentId?: string;
        fileName?: string;
        contentType?: string;
        fileSize?: number;
      } | null;

      const scope = body?.scope;
      const rawName = (body?.fileName || "file.pdf").trim();
      const safeBase = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "attachment";
      const ext = (safeBase.split(".").pop() || "").toLowerCase();
      if (!ALLOWED_ASSIGNMENT_EXTS.has(ext)) {
        return json(request, { error: `Unsupported file extension .${ext || "unknown"}` }, 400);
      }
      if (body?.fileSize && body.fileSize > MAX_ASSIGNMENT_FILE_BYTES) {
        return json(request, { error: "File size exceeds 15 MB limit" }, 400);
      }

      const contentType = body?.contentType || "application/octet-stream";
      const isAdmin = await isUserAdmin(identity.userId);
      let key = "";

      if (scope === "prompt") {
        let tsaId = body?.teacherAssignmentId?.trim() || "";
        if (!tsaId && body?.assignmentId) {
          const { rows } = await pool.query(
            "SELECT teacher_assignment_id FROM public.academic_assignments WHERE id = $1 LIMIT 1",
            [body.assignmentId]
          );
          tsaId = rows[0]?.teacher_assignment_id || "";
        }
        if (!tsaId) {
          return json(request, { error: "teacherAssignmentId or assignmentId is required for prompt uploads" }, 400);
        }
        const { rows: tsaRows } = await pool.query(
          `SELECT tsa.id, tsa.is_active, p.user_id AS teacher_user_id
           FROM public.teacher_subject_assignments tsa
           JOIN public.teachers t ON t.id = tsa.teacher_id
           JOIN public.profiles p ON p.id = t.profile_id
           WHERE tsa.id = $1 LIMIT 1`,
          [tsaId]
        );
        const tsa = tsaRows[0];
        if (!tsa || !tsa.is_active) {
          return json(request, { error: "Active teacher allocation not found" }, 404);
        }
        if (!isAdmin && tsa.teacher_user_id !== identity.userId) {
          return json(request, { error: "Unauthorized: only the assigned instructor can upload prompt attachments" }, 403);
        }
        key = `prompts/${tsaId}/${crypto.randomUUID()}-${safeBase}`;
      } else if (scope === "submission") {
        const assignmentId = body?.assignmentId?.trim();
        if (!assignmentId) {
          return json(request, { error: "assignmentId is required for submission uploads" }, 400);
        }
        const { rows: stuRows } = await pool.query(
          `SELECT st.id AS student_id
           FROM public.students st
           JOIN public.profiles p ON p.id = st.profile_id
           WHERE p.user_id = $1 AND COALESCE(st.is_deleted, false) = false
           LIMIT 1`,
          [identity.userId]
        );
        const studentId = stuRows[0]?.student_id;
        if (!studentId) {
          return json(request, { error: "Enrolled student profile required" }, 403);
        }
        const { rows: eligibleRows } = await pool.query(
          `SELECT
             a.status,
             a.due_at,
             a.allow_late_submission,
             a.allow_file_submission,
             public.is_student_enrolled_for_assignment($1, a.id) AS enrolled,
             (SELECT sub.status FROM public.assignment_submissions sub WHERE sub.assignment_id = a.id AND sub.student_id = $1 LIMIT 1) AS sub_status
           FROM public.academic_assignments a
           WHERE a.id = $2
           LIMIT 1`,
          [studentId, assignmentId]
        );
        const info = eligibleRows[0];
        if (!info || !info.enrolled) {
          return json(request, { error: "Unauthorized: you are not enrolled for this assignment" }, 403);
        }
        if (info.status !== "published") {
          return json(request, { error: "Assignment is not open for submissions" }, 400);
        }
        if (!info.allow_file_submission) {
          return json(request, { error: "File uploads are disabled for this assignment" }, 400);
        }
        if (info.sub_status && info.sub_status !== "resubmission_requested") {
          return json(request, { error: "Submission already locked unless resubmission is requested" }, 409);
        }
        if (new Date() > new Date(info.due_at) && !info.allow_late_submission) {
          return json(request, { error: "Deadline has passed and late submissions are disabled" }, 400);
        }
        key = `submissions/${assignmentId}/${studentId}/${crypto.randomUUID()}-${safeBase}`;
      } else {
        return json(request, { error: "scope must be 'prompt' or 'submission'" }, 400);
      }

      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: ASSIGNMENT_BUCKET,
          Key: key,
          ContentType: contentType,
        }),
        { expiresIn: 300 }
      );

      return json(request, { key, uploadUrl });
    }

    if (request.method === "GET" && path === "/storage/assignment-download-url") {
      const key = url.searchParams.get("key")?.trim();
      if (!key || key.includes("..")) {
        return json(request, { error: "Valid file key is required" }, 400);
      }

      const isAdmin = await isUserAdmin(identity.userId);
      let authorized = isAdmin;

      if (!authorized) {
        const parts = key.split("/");
        if (parts[0] === "prompts" && parts[1]) {
          const tsaId = parts[1];
          const { rows } = await pool.query(
            `SELECT 1
             FROM public.teacher_subject_assignments tsa
             LEFT JOIN public.teachers t ON t.id = tsa.teacher_id
             LEFT JOIN public.profiles tp ON tp.id = t.profile_id
             LEFT JOIN public.academic_assignments a ON a.attachment_key = $1
             WHERE tsa.id = $2
               AND (
                 tp.user_id = $3
                 OR EXISTS (
                   SELECT 1 FROM public.teachers ht
                   JOIN public.profiles hp ON hp.id = ht.profile_id
                   WHERE hp.user_id = $3
                     AND COALESCE(ht.is_deleted, false) = false
                     AND (lower(COALESCE(ht.system_role, '')) = 'hod' OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = $3 AND ur.role = 'hod'))
                     AND public.normalize_technology_code(COALESCE(ht.department_code, ht.department)) = tsa.technology_code
                 )
                 OR (
                   a.id IS NOT NULL
                   AND a.status IN ('published', 'closed')
                   AND EXISTS (
                     SELECT 1 FROM public.students st
                     JOIN public.profiles sp ON sp.id = st.profile_id
                     WHERE sp.user_id = $3
                       AND public.is_student_enrolled_for_assignment(st.id, a.id)
                   )
                 )
               )
             LIMIT 1`,
            [key, tsaId, identity.userId]
          );
          authorized = rows.length > 0;
        } else if (parts[0] === "submissions" && parts[1] && parts[2]) {
          const [, assignmentId, ownerStudentId] = parts;
          const { rows } = await pool.query(
            `SELECT 1
             FROM public.academic_assignments a
             JOIN public.teachers t ON t.id = a.teacher_id
             JOIN public.profiles tp ON tp.id = t.profile_id
             WHERE a.id = $1
               AND (
                 tp.user_id = $2
                 OR EXISTS (
                   SELECT 1 FROM public.teachers ht
                   JOIN public.profiles hp ON hp.id = ht.profile_id
                   WHERE hp.user_id = $2
                     AND COALESCE(ht.is_deleted, false) = false
                     AND (lower(COALESCE(ht.system_role, '')) = 'hod' OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = $2 AND ur.role = 'hod'))
                     AND public.normalize_technology_code(COALESCE(ht.department_code, ht.department)) = a.technology_code
                 )
                 OR EXISTS (
                   SELECT 1 FROM public.students st
                   JOIN public.profiles sp ON sp.id = st.profile_id
                   WHERE sp.user_id = $2
                     AND st.id = $3
                     AND COALESCE(st.is_deleted, false) = false
                 )
               )
             LIMIT 1`,
            [assignmentId, identity.userId, ownerStudentId]
          );
          authorized = rows.length > 0;
        }
      }

      if (!authorized) {
        return json(request, { error: "Forbidden: you do not have permission to access this file" }, 403);
      }

      const viewUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: ASSIGNMENT_BUCKET, Key: key }),
        { expiresIn: 900 }
      );
      return json(request, { url: viewUrl });
    }

    if (request.method === "POST" && path === "/storage/material-upload-url") {
      const body = (await request.json().catch(() => null)) as {
        teacherAssignmentId?: string;
        materialId?: string;
        fileName?: string;
        contentType?: string;
        fileSize?: number;
      } | null;

      const { error: fileErr, safeBase } = validateDocumentFile(
        body?.fileName,
        body?.fileSize,
        MAX_MATERIAL_FILE_BYTES
      );
      if (fileErr) {
        return json(request, { error: fileErr }, 400);
      }

      let tsaId = body?.teacherAssignmentId?.trim() || "";
      if (!tsaId && body?.materialId) {
        const { rows } = await pool.query(
          "SELECT teacher_assignment_id FROM public.course_materials WHERE id = $1 LIMIT 1",
          [body.materialId]
        );
        tsaId = rows[0]?.teacher_assignment_id || "";
      }
      if (!tsaId) {
        return json(request, { error: "teacherAssignmentId or materialId is required" }, 400);
      }

      const isAdmin = await isUserAdmin(identity.userId);
      const { rows: tsaRows } = await pool.query(
        `SELECT tsa.id, tsa.is_active, p.user_id AS teacher_user_id
         FROM public.teacher_subject_assignments tsa
         JOIN public.teachers t ON t.id = tsa.teacher_id
         JOIN public.profiles p ON p.id = t.profile_id
         WHERE tsa.id = $1 LIMIT 1`,
        [tsaId]
      );
      const tsa = tsaRows[0];
      if (!tsa || !tsa.is_active) {
        return json(request, { error: "Active teacher allocation not found" }, 404);
      }
      if (!isAdmin && tsa.teacher_user_id !== identity.userId) {
        return json(request, { error: "Unauthorized: only the assigned instructor can upload course materials" }, 403);
      }

      const key = `materials/${tsaId}/${crypto.randomUUID()}-${safeBase}`;
      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: MATERIALS_BUCKET,
          Key: key,
          ContentType: body?.contentType || "application/octet-stream",
        }),
        { expiresIn: 300 }
      );
      return json(request, { key, uploadUrl });
    }

    if (request.method === "GET" && path === "/storage/material-download-url") {
      const key = url.searchParams.get("key")?.trim();
      if (!key || key.includes("..") || !key.startsWith("materials/")) {
        return json(request, { error: "Valid material file key is required" }, 400);
      }

      const isAdmin = await isUserAdmin(identity.userId);
      let authorized = isAdmin;

      if (!authorized) {
        const tsaId = key.split("/")[1];
        if (tsaId) {
          const { rows } = await pool.query(
            `SELECT 1
             FROM public.teacher_subject_assignments tsa
             LEFT JOIN public.teachers t ON t.id = tsa.teacher_id
             LEFT JOIN public.profiles tp ON tp.id = t.profile_id
             LEFT JOIN public.course_materials m ON m.attachment_key = $1
             WHERE tsa.id = $2
               AND (
                 tp.user_id = $3
                 OR EXISTS (
                   SELECT 1 FROM public.teachers ht
                   JOIN public.profiles hp ON hp.id = ht.profile_id
                   WHERE hp.user_id = $3
                     AND COALESCE(ht.is_deleted, false) = false
                     AND (lower(COALESCE(ht.system_role, '')) = 'hod' OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = $3 AND ur.role = 'hod'))
                     AND public.normalize_technology_code(COALESCE(ht.department_code, ht.department)) = tsa.technology_code
                 )
                 OR (
                   m.id IS NOT NULL
                   AND m.status = 'published'
                   AND EXISTS (
                     SELECT 1 FROM public.students st
                     JOIN public.profiles sp ON sp.id = st.profile_id
                     WHERE sp.user_id = $3
                       AND public.is_student_enrolled_for_material(st.id, m.id)
                   )
                 )
               )
             LIMIT 1`,
            [key, tsaId, identity.userId]
          );
          authorized = rows.length > 0;
        }
      }

      if (!authorized) {
        return json(request, { error: "Forbidden: you do not have permission to access this course material" }, 403);
      }

      const viewUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: MATERIALS_BUCKET, Key: key }),
        { expiresIn: 900 }
      );
      return json(request, { url: viewUrl });
    }

    if (request.method === "POST" && path === "/admin/send-welcome-email") {
      if (!(await isUserAdmin(identity.userId))) {
        return json(request, { error: "Admin access required" }, 403);
      }
      const resendKey = process.env.RESEND_API_KEY;
      if (!resendKey) {
        return json(request, { sent: false, configured: false });
      }
      const body = (await request.json().catch(() => null)) as {
        to?: string;
        fullName?: string;
        role?: string;
        tempPassword?: string;
        loginUrl?: string;
      } | null;
      if (!body?.to || !body?.fullName) {
        return json(request, { error: "to and fullName are required" }, 400);
      }

      const fromEmail = process.env.FROM_EMAIL || "DIET Academic OS <onboarding@resend.dev>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [body.to],
          subject: "Your DIET Academic Portal Account",
          html: `<p>Hello ${body.fullName},</p><p>Your <strong>${body.role || "portal"}</strong> account has been created.</p>${
            body.tempPassword ? `<p>Temporary password: <code>${body.tempPassword}</code></p>` : ""
          }<p>Sign in at <a href="${body.loginUrl || "https://diet-sandy.vercel.app/auth"}">${body.loginUrl || "DIET Portal"}</a>.</p>`,
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        return json(request, { sent: false, error: errText }, 502);
      }
      return json(request, { sent: true });
    }

    return json(request, { error: "Not found" }, 404);
  },
};

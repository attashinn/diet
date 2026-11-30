-- handle_new_user is invoked by AFTER INSERT trigger on auth.users; no client should call it
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- promote_user_role is an admin RPC; never callable by anon
REVOKE EXECUTE ON FUNCTION public.promote_user_role(uuid, text) FROM PUBLIC, anon;

-- RLS helpers: must remain executable by authenticated (used in policies); revoke from anon/public
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_profile_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_teacher_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_student_owner(uuid) FROM PUBLIC, anon;
-- 크루 기능 롤백 — 20261227_crew_schema.sql이 만든 것을 전부 되돌립니다.
-- 적용 순서는 만든 순서의 역순(함수 → 트리거 → 테이블)입니다.
-- 아직 운영 Supabase에 원본 마이그레이션 자체가 적용된 적이 없으므로, 이 파일도
-- 로컬 테스트 DB를 정리할 때만 쓰면 됩니다(운영에는 둘 다 적용 전).

drop function if exists public.crew_delete(uuid);
drop function if exists public.crew_leave(uuid);
drop function if exists public.crew_kick(uuid, uuid);
drop function if exists public.crew_set_tier(uuid, text, boolean);
drop function if exists public.crew_join(uuid, text);
drop function if exists public.crew_regenerate_invite(uuid);
drop function if exists public.crew_rename(uuid, text);
drop function if exists public.crew_create(text);
drop function if exists public.crew_preview(uuid);

drop trigger if exists crew_members_after_delete on public.crew_members;
drop function if exists public.crew_members_cleanup();

drop policy if exists crew_members_read_fellow on public.crew_members;
drop policy if exists crews_read_members on public.crews;
drop function if exists public.is_crew_member(uuid);

drop table if exists public.crew_members;
drop table if exists public.crews;

-- 크루 기능 롤백(v3) — 20261227_crew_schema.sql이 만든 것을 전부 되돌립니다.
-- 적용 순서는 만든 순서의 역순(정책 → 함수 → 트리거 → 테이블)입니다.
-- 아직 운영 Supabase에 원본 마이그레이션 자체가 적용된 적이 없으므로, 이 파일도
-- 로컬 테스트 DB를 정리할 때만 쓰면 됩니다(운영에는 둘 다 적용 전).

drop policy if exists records_block_anonymous_update on public.records;
drop policy if exists records_block_anonymous_insert on public.records;

drop function if exists public.crew_get();
drop function if exists public.crew_delete(uuid);
drop function if exists public.crew_leave(uuid);
drop function if exists public.crew_kick(uuid, uuid);
drop function if exists public.crew_set_tier(uuid, text, date);
drop function if exists public.crew_join(uuid, text);
drop function if exists public.crew_regenerate_invite(uuid);
drop function if exists public.crew_rename(uuid, text);
drop function if exists public.crew_create(text, text);
drop function if exists public.crew_preview(uuid);

drop trigger if exists crew_members_after_delete on public.crew_members;
drop function if exists public.crew_members_cleanup();

drop function if exists public.crew_ensure_profile(text);
drop function if exists public.crew_members_ordered(uuid);

drop table if exists public.crew_members;
drop table if exists public.crews;

drop function if exists public.text_has_control_or_invisible(text);
drop function if exists public.crew_tier_rank(text);
drop function if exists public.crew_tier_is_resting(date);
drop function if exists public.kst_month();
drop function if exists public.kst_today();

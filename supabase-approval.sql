-- 회원가입 관리자 승인제 (Supabase SQL Editor 에서 한 번 실행)
-- 실행 전에 이미 가입한 모든 회원은 자동으로 "승인" 처리되어 기존 사용자는 그대로 접속됩니다.
-- 실행 후부터 새로 가입한 회원은 "대기" 상태가 되며, 관리자가 승인해야 데이터에 접근할 수 있습니다.
-- 먼저 supabase.sql / supabase-admin.sql 이 실행되어 있어야 합니다.

create table if not exists public.pms_approval (
  user_id uuid primary key,
  email text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.pms_approval enable row level security;   -- 정책 없음 = 직접 접근 불가, 아래 함수로만 사용

-- 기존 회원 일괄 승인
insert into public.pms_approval (user_id, email, status, decided_at)
select id, email, 'approved', now() from auth.users
on conflict (user_id) do nothing;

-- 새로 가입하면 자동으로 "대기" 등록
create or replace function public.pms_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.pms_approval (user_id, email, status) values (new.id, new.email, 'pending')
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists pms_on_signup on auth.users;
create trigger pms_on_signup after insert on auth.users for each row execute function public.pms_on_signup();

-- 승인된 회원(또는 관리자)인지 확인
create or replace function public.pms_is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pms_approval where user_id = auth.uid() and status = 'approved')
      or exists (select 1 from public.pms_roles where user_id = auth.uid() and role = 'admin');
$$;

-- 내 승인 상태 (approved / pending / rejected). 앱이 로그인 직후 호출합니다.
create or replace function public.pms_my_status() returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); st text;
begin
  if uid is null then return 'none'; end if;
  if public.pms_admin_check() then return 'approved'; end if;
  select status into st from public.pms_approval where user_id = uid;
  if st is null then
    insert into public.pms_approval (user_id, email, status)
    values (uid, (select email from auth.users where id = uid), 'pending') on conflict do nothing;
    st := 'pending';
  end if;
  return st;
end $$;

-- 관리자: 승인 / 거절 / 대기로 변경
create or replace function public.pms_set_approval(target uuid, new_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pms_admin_check() then raise exception 'forbidden'; end if;
  if new_status not in ('approved','rejected','pending') then raise exception 'invalid status'; end if;
  if target = auth.uid() and new_status <> 'approved' then raise exception '본인 계정은 변경할 수 없습니다'; end if;
  insert into public.pms_approval (user_id, email, status, decided_at)
  values (target, (select email from auth.users where id = target), new_status, now())
  on conflict (user_id) do update set status = excluded.status, decided_at = now();
end $$;

-- 관리자 회원 목록에 승인 상태 포함
create or replace function public.pms_members() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.pms_admin_check() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at,
           'last_sign_in_at', u.last_sign_in_at, 'role', r.role,
           'status', case when r.role = 'admin' then 'approved' else coalesce(a.status, 'pending') end) order by u.created_at)
         from auth.users u
         left join public.pms_roles r on r.user_id = u.id
         left join public.pms_approval a on a.user_id = u.id), '[]'::jsonb);
end $$;

-- 멤버 삭제 시 승인 기록도 함께 삭제
create or replace function public.pms_delete_member(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pms_admin_check() then raise exception 'forbidden'; end if;
  if target = auth.uid() then raise exception '본인 계정은 삭제할 수 없습니다'; end if;
  if (select role from public.pms_roles where user_id = target) = 'admin'
     and (select count(*) from public.pms_roles where role = 'admin') <= 1 then
    raise exception '마지막 관리자는 삭제할 수 없습니다';
  end if;
  delete from public.pms_roles where user_id = target;
  delete from public.pms_approval where user_id = target;
  delete from public.pms_docs where (col = 'profiles' or col = 'planreads') and id = target::text;
  delete from auth.users where id = target;
end $$;

revoke all on function public.pms_is_member() from public, anon;
revoke all on function public.pms_my_status() from public, anon;
revoke all on function public.pms_set_approval(uuid, text) from public, anon;
revoke all on function public.pms_members() from public, anon;
revoke all on function public.pms_delete_member(uuid) from public, anon;
grant execute on function public.pms_is_member() to authenticated;
grant execute on function public.pms_my_status() to authenticated;
grant execute on function public.pms_set_approval(uuid, text) to authenticated;
grant execute on function public.pms_members() to authenticated;
grant execute on function public.pms_delete_member(uuid) to authenticated;

-- 핵심: 데이터/파일 접근을 "승인된 회원"으로 제한 (이전에는 로그인만 하면 전부 허용)
drop policy if exists "pms_auth" on public.pms_docs;
create policy "pms_auth" on public.pms_docs
  for all to authenticated using (public.pms_is_member()) with check (public.pms_is_member());

drop policy if exists "pms_img_auth" on storage.objects;
create policy "pms_img_auth" on storage.objects
  for all to authenticated
  using (bucket_id = 'pms-images' and public.pms_is_member())
  with check (bucket_id = 'pms-images' and public.pms_is_member());

notify pgrst, 'reload schema';

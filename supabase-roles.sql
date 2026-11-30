-- 역할을 "관리자(admin)" / "회원(member)" 두 가지로 단순화 (Supabase SQL Editor 에서 한 번 실행)
-- 새로 가입한 회원은 자동으로 "회원" 역할이 됩니다. 기존 editor/viewer/미지정 회원도 모두 "회원"으로 바뀝니다.
-- 먼저 supabase.sql / supabase-admin.sql / supabase-approval.sql 이 실행되어 있어야 합니다.

do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.pms_roles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%' loop
    execute format('alter table public.pms_roles drop constraint %I', c);
  end loop;
end $$;

update public.pms_roles set role = 'member' where role <> 'admin';
alter table public.pms_roles alter column role set default 'member';
alter table public.pms_roles add constraint pms_roles_role_check check (role in ('admin','member'));

-- 기존 가입자 중 역할 행이 없는 사람도 "회원"으로
insert into public.pms_roles (user_id, email, role)
select id, email, 'member' from auth.users
on conflict (user_id) do nothing;

-- 새 가입자: 승인 대기 등록 + 기본 역할 "회원"
create or replace function public.pms_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.pms_approval (user_id, email, status) values (new.id, new.email, 'pending')
  on conflict (user_id) do nothing;
  insert into public.pms_roles (user_id, email, role) values (new.id, new.email, 'member')
  on conflict (user_id) do nothing;
  return new;
end $$;

create or replace function public.pms_set_role(target uuid, new_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pms_admin_check() then raise exception 'forbidden'; end if;
  if new_role is null or new_role not in ('admin','member') then raise exception 'invalid role'; end if;
  if new_role <> 'admin' and (select role from public.pms_roles where user_id = target) = 'admin'
     and (select count(*) from public.pms_roles where role = 'admin') <= 1 then
    raise exception '마지막 관리자는 변경할 수 없습니다';
  end if;
  insert into public.pms_roles (user_id, email, role)
  values (target, (select email from auth.users where id = target), new_role)
  on conflict (user_id) do update set role = excluded.role;
end $$;

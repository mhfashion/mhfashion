-- MH Fashion: provision an application role for an invited Supabase Auth user.
--
-- Security rule: never grant an admin role to every public signup. An operator must first insert the
-- normalized email and intended role into public.admin_role_invites. The auth.users trigger consumes that
-- invite and creates the matching public.user_roles row after signup.

create table if not exists public.admin_role_invites (
  email text primary key,
  role public.app_role not null,
  username text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz,
  consumed_at timestamptz
);

comment on table public.admin_role_invites is 'One-time allowlist for provisioning an invited Supabase Auth user into user_roles. Public signup alone never grants admin access.';
comment on column public.admin_role_invites.email is 'Lowercase normalized email address expected from auth.users.email.';
comment on column public.admin_role_invites.username is 'Optional unique admin handle; when empty, a collision-safe handle is generated from the new Auth user id.';

alter table public.admin_role_invites enable row level security;
revoke all on table public.admin_role_invites from anon, authenticated;

create or replace function public.provision_invited_auth_user_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  invite public.admin_role_invites%rowtype;
  generated_username text;
begin
  if new.email is null or btrim(new.email) = '' then
    return new;
  end if;

  select * into invite
  from public.admin_role_invites
  where lower(email) = lower(btrim(new.email))
    and (expires_at is null or expires_at > now())
    and consumed_at is null
  for update;

  if not found then
    return new;
  end if;

  generated_username := coalesce(nullif(btrim(invite.username), ''), 'admin-' || left(replace(new.id::text, '-', ''), 12));

  insert into public.user_roles (user_id, username, role)
  values (new.id, generated_username, invite.role)
  on conflict (user_id) do nothing;

  update public.admin_role_invites
  set consumed_at = now()
  where email = invite.email
    and consumed_at is null;

  return new;
end;
$$;

revoke all on function public.provision_invited_auth_user_role() from public;

drop trigger if exists on_auth_user_created_provision_role on auth.users;
create trigger on_auth_user_created_provision_role
after insert on auth.users
for each row execute function public.provision_invited_auth_user_role();

-- Example for the owner to run before creating an admin account (do not execute blindly):
-- insert into public.admin_role_invites (email, role, username, expires_at)
-- values ('admin@example.com', 'admin'::public.app_role, 'admin', now() + interval '1 day');

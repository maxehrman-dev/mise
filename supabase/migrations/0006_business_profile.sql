-- Onboarding answers. An owner saves the business type and profile; nothing else
-- in businesses.settings can be written this way. Sample businesses are never changed.

create or replace function set_business_profile(b uuid, kind text, profile jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from memberships m where m.business_id = b and m.user_id = auth.uid() and m.role = 'owner') then
    return false;
  end if;
  if kind not in ('cafe', 'restaurant', 'retail', 'collectibles', 'service', 'appointments') then
    return false;
  end if;
  if pg_column_size(profile) > 4000 then
    return false;
  end if;
  update businesses set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('kind', kind, 'profile', profile)
   where id = b and not is_sample;
  return found;
end $$;

revoke all on function set_business_profile(uuid, text, jsonb) from public, anon;
grant execute on function set_business_profile(uuid, text, jsonb) to authenticated;

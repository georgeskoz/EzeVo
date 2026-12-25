-- Emails and notifications follow the language someone last chose in the app.
create function public.set_language(p_language text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.cleaners set language = p_language where user_id = uid and language <> p_language;
  -- Repeat visits copy the language of the visit before.
  update public.bookings set language = p_language where customer_id = uid and language <> p_language;
end;
$$;
revoke execute on function public.set_language(text) from public, anon;
grant execute on function public.set_language(text) to authenticated;

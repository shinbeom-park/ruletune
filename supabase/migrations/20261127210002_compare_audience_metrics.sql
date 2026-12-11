create function public.compare_beta_audience_metrics(p_internal_emails text[])
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'joined', count(*),
    'submitted', count(*) filter (where member.first_submitted_at is not null),
    'compared', count(*) filter (where exists (
      select 1 from public.compare_turns turn
      where turn.user_id = member.user_id and turn.status = 'committed'
    )),
    'copied', count(*) filter (where member.first_post_compare_copy_at is not null),
    'alerts', count(*) filter (where member.alerts_opt_in),
    'ratings', count(survey.stars),
    'average', round(avg(survey.stars), 2)
  )
  from public.compare_members member
  join auth.users account on account.id = member.user_id
  left join public.compare_surveys survey on survey.user_id = member.user_id
  where not coalesce(lower(account.email) = any(p_internal_emails), false);
$$;

revoke all on function public.compare_beta_audience_metrics(text[])
  from public, anon, authenticated;
grant execute on function public.compare_beta_audience_metrics(text[])
  to service_role;

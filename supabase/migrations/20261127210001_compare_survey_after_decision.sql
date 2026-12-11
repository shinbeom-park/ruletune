alter table public.compare_surveys
  drop constraint compare_surveys_source_check,
  add constraint compare_surveys_source_check
    check (source in ('after_copy', 'after_decision', 'turn_limit'));

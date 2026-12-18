-- Partial ISO dates preserve exactly what the writer knows. No invented day
-- or month, no time zone conversion, and no relationship to chapter order.
begin;
create table public.writing_idea_events (
  user_id uuid not null,
  idea_id uuid not null,
  starts_on text,
  ends_on text,
  approximate boolean not null,
  theme text not null default '' check(length(theme)<=80),
  revision bigint not null check(revision>0),
  mutation_id uuid not null,
  primary key(user_id,idea_id),
  foreign key(user_id,idea_id) references public.writing_ideas(user_id,id) on delete cascade,
  check(starts_on is not null or (ends_on is null and not approximate))
);
alter table public.writing_idea_events enable row level security;
revoke all on public.writing_idea_events from public,anon,authenticated;
grant select on public.writing_idea_events to authenticated;
create policy own_events on public.writing_idea_events for select to authenticated
 using(user_id=(select auth.uid()) and (select public.workspace_has_pro_access()));

-- Reuse the board's existing ownership and project filters. Only return
-- positions on a named board as membership, never as a source of chronology.
create function public.workspace_idea_timeline(p_owner uuid,p_project uuid,p_board uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare board jsonb := public.workspace_idea_canvas(p_owner,p_project,p_board);
begin
 return jsonb_build_object('user_id',p_owner,'id',p_board,'projects',board->'projects','boards',board->'boards',
   'items',coalesce((select jsonb_agg((card.value-'place')||jsonb_build_object(
    'starts_on',e.starts_on,'ends_on',e.ends_on,'approximate',coalesce(e.approximate,false),
    'theme',coalesce(e.theme,''),'event_revision',coalesce(e.revision,0))
    order by e.starts_on collate "C" nulls last,card.n)
    from jsonb_array_elements(board->'items') with ordinality card(value,n)
    left join public.writing_idea_events e on e.user_id=p_owner and e.idea_id=(card.value->>'id')::uuid
    where p_board=coalesce(p_project,p_owner) or jsonb_typeof(card.value->'place')='object'),'[]'));
end $$;

create function public.workspace_save_idea_event(p_owner uuid,p_idea uuid,p_revision bigint,p_mutation uuid,
 p_start text,p_end text,p_approximate boolean,p_theme text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=public.workspace_project_owner();
 prev public.writing_idea_events;
 part text;
 precision_length int:=least(length(p_start),length(p_end));
begin
 if u is null or u is distinct from p_owner then raise exception 'account_changed'; end if;
 if p_mutation is null or p_approximate is null or p_theme is null or length(p_theme)>80
    or (p_start is null and (p_end is not null or p_approximate))
    or left(p_start,precision_length) collate "C" > left(p_end,precision_length)
 then raise exception 'invalid_idea_event'; end if;
 foreach part in array array[p_start,p_end] loop
   if part is null then continue; end if;
   if part !~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$' or left(part,4)='0000'
    then raise exception 'invalid_idea_event'; end if;
   -- Validate with the Gregorian calendar. Only the original string is stored.
   begin
    perform make_date(left(part,4)::int,coalesce(nullif(substr(part,6,2),'')::int,1),
      coalesce(nullif(substr(part,9,2),'')::int,1));
   exception when datetime_field_overflow then raise exception 'invalid_idea_event';
   end;
 end loop;
 perform from public.writing_ideas where user_id=u and id=p_idea and archived_at is null for update;
 if not found then raise exception 'resource_not_found'; end if;
 select * into prev from public.writing_idea_events where user_id=u and idea_id=p_idea;
 if prev.mutation_id=p_mutation then
  return jsonb_build_object('user_id',u,'idea_id',p_idea,'revision',prev.revision,'mutation_id',p_mutation);
 end if;
 if coalesce(prev.revision,0) is distinct from p_revision then raise exception 'event_revision_conflict'; end if;
 insert into public.writing_idea_events(user_id,idea_id,starts_on,ends_on,approximate,theme,revision,mutation_id)
 values(u,p_idea,p_start,p_end,p_approximate,btrim(p_theme),p_revision+1,p_mutation)
 on conflict(user_id,idea_id) do update set starts_on=excluded.starts_on,ends_on=excluded.ends_on,
   approximate=excluded.approximate,theme=excluded.theme,revision=excluded.revision,mutation_id=excluded.mutation_id;
 return jsonb_build_object('user_id',u,'idea_id',p_idea,'revision',p_revision+1,'mutation_id',p_mutation);
end $$;
revoke all on function public.workspace_idea_timeline(uuid,uuid,uuid),
 public.workspace_save_idea_event(uuid,uuid,bigint,uuid,text,text,boolean,text) from public,anon;
grant execute on function public.workspace_idea_timeline(uuid,uuid,uuid),
 public.workspace_save_idea_event(uuid,uuid,bigint,uuid,text,text,boolean,text) to authenticated;
commit;

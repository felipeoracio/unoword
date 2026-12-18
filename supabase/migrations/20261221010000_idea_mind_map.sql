-- Independent map metadata. Virtual default boards do not require a canvas write.
begin;
create table public.writing_idea_maps (
 user_id uuid not null references auth.users(id) on delete cascade,
 board_id uuid not null, project_id uuid, revision bigint not null, mutation_id uuid not null,
 primary key(user_id,board_id),
 foreign key(user_id,project_id) references public.writing_projects(user_id,id) on delete cascade
);
create index idea_maps_project on public.writing_idea_maps(user_id,project_id);
create table public.writing_idea_map_nodes (
 user_id uuid not null, board_id uuid not null, idea_id uuid not null,
 x int not null check(x between -1000000 and 1000000), y int not null check(y between -1000000 and 1000000),
 width int not null check(width between 200 and 560), expanded boolean not null, central boolean not null,
 primary key(user_id,board_id,idea_id),
 foreign key(user_id,board_id) references public.writing_idea_maps on delete cascade,
 foreign key(user_id,idea_id) references public.writing_ideas on delete cascade
);
create index idea_nodes_idea on public.writing_idea_map_nodes(user_id,idea_id);
create table public.writing_idea_connections (
 user_id uuid not null, board_id uuid not null, source uuid not null, target uuid not null,
 label text not null default '' check(length(label)<=80),
 primary key(user_id,board_id,source,target),
 check(source<>target),
 foreign key(user_id,board_id) references public.writing_idea_maps on delete cascade,
 foreign key(user_id,source) references public.writing_ideas on delete cascade,
 foreign key(user_id,target) references public.writing_ideas on delete cascade
);
create index idea_connections_source on public.writing_idea_connections(user_id,source);
create index idea_connections_target on public.writing_idea_connections(user_id,target);
do $$
declare tab text;
begin
 foreach tab in array array['writing_idea_maps','writing_idea_map_nodes','writing_idea_connections'] loop
  execute format('alter table public.%I enable row level security',tab);
  execute format('revoke all on public.%I from public,anon,authenticated',tab);
  execute format('grant select on public.%I to authenticated',tab);
  execute format('create policy own_rows on public.%I for select to authenticated using
    (user_id=(select auth.uid()) and (select public.workspace_has_pro_access()))',tab);
 end loop;
end $$;

create function public.workspace_idea_map(p_owner uuid,p_project uuid,p_board uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 b jsonb:=public.workspace_idea_canvas(p_owner,p_project,p_board);
 m public.writing_idea_maps;
begin
 select * into m from public.writing_idea_maps where user_id=p_owner and board_id=p_board;
 if found and m.project_id is distinct from p_project then raise exception 'resource_not_found'; end if;
 return (
  with members as materialized (
   select (card.value->>'id')::uuid as id,card.value-'place' as item,card.n
   from jsonb_array_elements(b->'items') with ordinality card(value,n)
   where p_board=coalesce(p_project,p_owner) or jsonb_typeof(card.value->'place')='object'
  )
  select jsonb_build_object('id',p_board,'user_id',p_owner,'revision',coalesce(m.revision,0),
   'mutation_id',m.mutation_id,'name',b->'name','boards',b->'boards','projects',b->'projects','groups','[]'::jsonb,
   'items',coalesce((select jsonb_agg(i.item||jsonb_build_object('place',case when p.idea_id is not null then
     jsonb_build_object('x',p.x,'y',p.y,'width',p.width,'expanded',p.expanded,'central',p.central,
                        'group_id',null,'color','cream') end) order by i.n)
    from members i left join public.writing_idea_map_nodes p on p.user_id=p_owner and p.board_id=p_board and p.idea_id=i.id),'[]'),
   'links',coalesce((select jsonb_agg(jsonb_build_object('source',c.source,'target',c.target,'label',c.label)
      order by c.source,c.target)
    from public.writing_idea_connections c join members s on s.id=c.source join members t on t.id=c.target
    where c.user_id=p_owner and c.board_id=p_board),'[]'))
 );
end $$;

-- One compare-and-swap revision for a batch of node and connection changes.
create function public.workspace_save_idea_map(p_owner uuid,p_project uuid,p_board uuid,p_revision bigint,
 p_mutation uuid,p_nodes jsonb,p_links jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.workspace_project_owner(); m public.writing_idea_maps;
begin
 if u is null or u is distinct from p_owner then raise exception 'account_changed'; end if;
 if p_board is null or p_revision is null or p_mutation is null or jsonb_typeof(p_nodes) is distinct from 'array'
    or jsonb_typeof(p_links) is distinct from 'array' or jsonb_array_length(p_nodes)>10000
    or jsonb_array_length(p_links)>10000 or pg_column_size(p_nodes)+pg_column_size(p_links)>4000000
 then raise exception 'invalid_idea_map'; end if;
 if p_project is not null and not exists(select from public.writing_projects where user_id=u and id=p_project and status<>'archived')
 then raise exception 'project_not_found'; end if;
 if p_board<>coalesce(p_project,u) and not exists(select from public.writing_idea_boards
    where user_id=u and id=p_board and project_id is not distinct from p_project)
 then raise exception 'resource_not_found'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||':map:'||p_board::text,0));
 select * into m from public.writing_idea_maps where user_id=u and board_id=p_board for update;
 if found and m.project_id is distinct from p_project then raise exception 'resource_not_found'; end if;
 if m.mutation_id=p_mutation then
    return jsonb_build_object('user_id',u,'id',p_board,'revision',m.revision,'mutation_id',p_mutation);
 end if;
 if coalesce(m.revision,0)<>p_revision then raise exception 'map_revision_conflict'; end if;
 if exists(select from jsonb_to_recordset(p_links) l(source uuid,target uuid,label text)
     where l.source=l.target or length(l.label)>80)
    or exists(select from (
       select (n->>'id')::uuid id from jsonb_array_elements(p_nodes) n
       union select (l->>'source')::uuid from jsonb_array_elements(p_links) l
       union select (l->>'target')::uuid from jsonb_array_elements(p_links) l
    ) a where not exists(select from public.writing_ideas i where i.user_id=u and i.id=a.id and i.archived_at is null)
     or (p_project is not null and not exists(select from public.writing_idea_projects l
        where l.user_id=u and l.idea_id=a.id and l.project_id=p_project))
     or (p_board<>coalesce(p_project,u) and not exists(select from public.writing_idea_positions p
        where p.user_id=u and p.board_id=p_board and p.idea_id=a.id)))
 then raise exception 'invalid_resource_selection'; end if;

 insert into public.writing_idea_maps values(u,p_board,p_project,p_revision+1,p_mutation)
 on conflict(user_id,board_id) do update set revision=excluded.revision,mutation_id=excluded.mutation_id;
 insert into public.writing_idea_map_nodes(user_id,board_id,idea_id,x,y,width,expanded,central)
 select u,p_board,id,x,y,width,expanded,central from jsonb_to_recordset(p_nodes)
   n(id uuid,x int,y int,width int,expanded boolean,central boolean)
 on conflict(user_id,board_id,idea_id) do update set x=excluded.x,y=excluded.y,width=excluded.width,
    expanded=excluded.expanded,central=excluded.central;
 delete from public.writing_idea_connections c using jsonb_to_recordset(p_links) l(source uuid,target uuid,removed boolean)
   where l.removed and c.user_id=u and c.board_id=p_board and c.source=l.source and c.target=l.target;
 insert into public.writing_idea_connections(user_id,board_id,source,target,label)
 select u,p_board,source,target,btrim(coalesce(label,'')) from jsonb_to_recordset(p_links)
   l(source uuid,target uuid,label text,removed boolean) where not coalesce(removed,false)
 on conflict(user_id,board_id,source,target) do update set label=excluded.label;
 return jsonb_build_object('user_id',u,'id',p_board,'revision',p_revision+1,'mutation_id',p_mutation);
end $$;
revoke all on function public.workspace_idea_map(uuid,uuid,uuid),
 public.workspace_save_idea_map(uuid,uuid,uuid,bigint,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.workspace_idea_map(uuid,uuid,uuid),
 public.workspace_save_idea_map(uuid,uuid,uuid,bigint,uuid,jsonb,jsonb) to authenticated;
commit;

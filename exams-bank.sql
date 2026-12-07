-- exams-bank.sql: بنك الأسئلة (مجموعات = شباتر) وسحب عشوائي من كل مجموعة لكل طالب (مثل مودل)
-- يُشغَّل آخراً: بعد exams.sql و exams-free.sql و exams-release.sql و exams-nojust.sql. وإن أُعيد تشغيل أيٍّ منها فأعد تشغيل هذا الملف بعدها.
-- لا يغيّر الاختبارات الحالية: اختبار بلا سحب من البنك يعمل تماماً كما كان. شغّله خارج أوقات الاختبارات.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ex_exams' and column_name = 'use_just')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ex_exams' and column_name = 'nav_mode')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ex_exams' and column_name = 'release_mode') then
    raise exception 'شغّل أولاً: exams.sql ثم exams-free.sql ثم exams-release.sql ثم exams-nojust.sql';
  end if;
end $$;

-- ───── البنك: بنوك ← مجموعات (شباتر) ← أسئلة ─────
create table if not exists public.ex_banks (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid(),
  title text not null check (length(trim(title)) between 1 and 150),
  created_at timestamptz not null default now()
);
create table if not exists public.ex_bank_groups (
  id bigint generated always as identity primary key,
  bank_id bigint not null references public.ex_banks(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 100),
  pos integer not null default 0
);
create table if not exists public.ex_bank_qs (
  id bigint generated always as identity primary key,
  group_id bigint not null references public.ex_bank_groups(id) on delete cascade,
  pos integer not null default 0,
  stem text not null check (length(trim(stem)) between 1 and 4000),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 10),
  correct_options integer[] not null check (array_length(correct_options, 1) >= 1),
  multi_select boolean not null default false,
  time_sec integer check (time_sec is null or time_sec between 10 and 7200),
  key_reasoning text not null default '',
  concepts jsonb not null default '[]'::jsonb,
  required_concepts text[] not null default '{}'
);
create index if not exists ex_bank_groups_bank on public.ex_bank_groups (bank_id, pos, id);
create index if not exists ex_bank_qs_group on public.ex_bank_qs (group_id, pos, id);

-- سحب الاختبار من المجموعات (عدد الأسئلة العشوائية من كل مجموعة)
create table if not exists public.ex_exam_picks (
  exam_id bigint not null references public.ex_exams(id) on delete cascade,
  group_id bigint not null,
  n integer not null check (n between 1 and 500),
  primary key (exam_id, group_id)
);
-- أسئلة الاختبار المنسوخة من البنك (مجمّع السحب) تحمل grp؛ والأسئلة الثابتة grp = null
alter table public.ex_questions add column if not exists grp bigint;
alter table public.ex_questions add column if not exists src bigint;
-- ما سُحب لكل طالب (يُسحب مرة واحدة عند بدء المحاولة ويبقى ثابتاً)
create table if not exists public.ex_attempt_qs (
  attempt_id bigint not null references public.ex_attempts(id) on delete cascade,
  question_id bigint not null references public.ex_questions(id) on delete cascade,
  rk integer not null default 0,
  primary key (attempt_id, question_id)
);

alter table public.ex_banks enable row level security;
alter table public.ex_bank_groups enable row level security;
alter table public.ex_bank_qs enable row level security;
alter table public.ex_exam_picks enable row level security;
alter table public.ex_attempt_qs enable row level security;
revoke all on public.ex_banks, public.ex_bank_groups, public.ex_bank_qs, public.ex_exam_picks, public.ex_attempt_qs from public, anon, authenticated;

create or replace function public.ex_can_bank(p_bank bigint) returns boolean
language sql stable security definer set search_path = public set row_security = off as $$
  select public.admin_can('ex') or (public.current_user_role() = 'professor' and exists (select 1 from ex_banks b where b.id = p_bank and b.owner = auth.uid()))
$$;
create or replace function public.ex_can_group(p_group bigint) returns boolean
language sql stable security definer set search_path = public set row_security = off as $$
  select exists (select 1 from ex_bank_groups g where g.id = p_group and public.ex_can_bank(g.bank_id))
$$;
revoke execute on function public.ex_can_bank(bigint), public.ex_can_group(bigint) from public, anon;
grant execute on function public.ex_can_bank(bigint), public.ex_can_group(bigint) to authenticated;

drop policy if exists "ex banks mgr" on public.ex_banks;
create policy "ex banks mgr" on public.ex_banks for all to authenticated
  using (public.admin_can('ex') or (public.current_user_role() = 'professor' and owner = auth.uid()))
  with check (public.admin_can('ex') or (public.current_user_role() = 'professor' and owner = auth.uid()));
drop policy if exists "ex bank groups mgr" on public.ex_bank_groups;
create policy "ex bank groups mgr" on public.ex_bank_groups for all to authenticated using (public.ex_can_bank(bank_id)) with check (public.ex_can_bank(bank_id));
drop policy if exists "ex bank qs mgr" on public.ex_bank_qs;
create policy "ex bank qs mgr" on public.ex_bank_qs for all to authenticated using (public.ex_can_group(group_id)) with check (public.ex_can_group(group_id));
drop policy if exists "ex picks mgr" on public.ex_exam_picks;
create policy "ex picks mgr" on public.ex_exam_picks for select to authenticated using (public.ex_can_manage(exam_id));
grant select, insert, update, delete on public.ex_banks, public.ex_bank_groups, public.ex_bank_qs to authenticated;
grant select on public.ex_exam_picks to authenticated;

-- أسئلة محاولة طالب: الثابتة + ما سُحب له (تُرقَّم pos بالترتيب: الثابتة ثم المجموعات بترتيبها ثم ترتيب السحب). داخلية فقط
do $x$ begin
  execute 'create or replace function public.ex_aq(p_exam bigint, p_attempt bigint) returns setof public.ex_questions
language sql stable security definer set search_path = public set row_security = off as $f$
  select q.id, q.exam_id, (row_number() over (order by (q.grp is not null), coalesce(g.pos, 0), coalesce(x.rk, q.pos), q.id))::integer,
         q.stem, q.options, q.correct_options, q.multi_select, q.category, q.time_sec, q.grp, q.src' ||
         case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ex_questions' and column_name = 'img') then ', q.img' else '' end || '
    from ex_questions q left join ex_bank_groups g on g.id = q.grp left join ex_attempt_qs x on x.attempt_id = p_attempt and x.question_id = q.id
   where q.exam_id = p_exam and (q.grp is null or x.question_id is not null)
$f$';
end $x$;
revoke execute on function public.ex_aq(bigint, bigint) from public, anon, authenticated;

-- السحب العشوائي لمحاولة (مرة واحدة)
create or replace function public.ex_bank_draw(p_attempt bigint) returns void
language plpgsql security definer set search_path = public set row_security = off as $$
declare a ex_attempts; p record;
begin
  select * into a from ex_attempts where id = p_attempt; if not found then return; end if;
  if exists (select 1 from ex_attempt_qs where attempt_id = a.id) then return; end if;
  for p in select * from ex_exam_picks where exam_id = a.exam_id loop
    insert into ex_attempt_qs (attempt_id, question_id, rk)
      select a.id, s.id, (row_number() over (order by random()))::integer
        from (select id from ex_questions where exam_id = a.exam_id and grp = p.group_id order by random() limit p.n) s;
  end loop;
end $$;
revoke execute on function public.ex_bank_draw(bigint) from public, anon, authenticated;

-- المدرّس: يعتمد سحب الاختبار من البنك. p_picks = [{"g": رقم المجموعة, "n": العدد}]. ينسخ أسئلة المجموعات المختارة إلى الاختبار (مجمّع السحب)
create or replace function public.ex_bank_apply(p_exam bigint, p_picks jsonb) returns jsonb
language plpgsql security definer set search_path = public set row_security = off as $$
declare x jsonb; gid bigint; k integer; cnt integer; g ex_bank_groups; nq bigint; total integer := 0; pc integer := 0;
begin
  if not public.ex_can_manage(p_exam) then raise exception 'not allowed'; end if;
  if exists (select 1 from ex_attempts where exam_id = p_exam) then raise exception 'لا يمكن تغيير السحب من البنك بعد أن بدأ طالب الاختبار'; end if;
  if p_picks is null or jsonb_typeof(p_picks) <> 'array' then raise exception 'بيانات غير صالحة'; end if;
  delete from ex_exam_picks where exam_id = p_exam;
  delete from ex_questions where exam_id = p_exam and grp is not null;
  for x in select * from jsonb_array_elements(p_picks) loop
    gid := (x->>'g')::bigint; k := coalesce((x->>'n')::integer, 0);
    if k <= 0 then continue; end if;
    select * into g from ex_bank_groups where id = gid; if not found or not public.ex_can_bank(g.bank_id) then raise exception 'مجموعة غير متاحة'; end if;
    select count(*) into cnt from ex_bank_qs where group_id = gid;
    if k > cnt then raise exception 'المجموعة «%» فيها % سؤالاً فقط وطلبتَ %', g.title, cnt, k; end if;
    insert into ex_exam_picks (exam_id, group_id, n) values (p_exam, gid, k);
    for nq in
      with ins as (
        insert into ex_questions (exam_id, pos, stem, options, correct_options, multi_select, category, time_sec, grp, src)
        select p_exam, 100000 + b.pos, b.stem, b.options, b.correct_options, b.multi_select, left(g.title, 100), b.time_sec, gid, b.id from ex_bank_qs b where b.group_id = gid order by b.pos, b.id
        returning id, src)
      select id from ins loop
      insert into justification_rubrics (question_id, key_reasoning, concepts, required_concepts)
        select nq, b.key_reasoning, b.concepts, b.required_concepts from ex_questions q join ex_bank_qs b on b.id = q.src where q.id = nq
          and (b.key_reasoning <> '' or b.concepts <> '[]'::jsonb or cardinality(b.required_concepts) > 0);
    end loop;
    total := total + k; pc := pc + 1;
  end loop;
  return jsonb_build_object('groups', pc, 'drawn', total);
end $$;
revoke execute on function public.ex_bank_apply(bigint, jsonb) from public, anon;
grant execute on function public.ex_bank_apply(bigint, jsonb) to authenticated;

-- عدد أسئلة كل اختبار للمدرّس: ثابتة + مسحوبة لكل طالب
create or replace function public.ex_exam_counts() returns table(exam_id bigint, fixed bigint, drawn bigint, pool bigint)
language sql stable security definer set search_path = public set row_security = off as $$
  select e.id, (select count(*) from ex_questions q where q.exam_id = e.id and q.grp is null),
         (select coalesce(sum(p.n), 0) from ex_exam_picks p where p.exam_id = e.id),
         (select count(*) from ex_questions q where q.exam_id = e.id and q.grp is not null)
    from ex_exams e where public.ex_can_manage(e.id)
$$;
revoke execute on function public.ex_exam_counts() from public, anon;
grant execute on function public.ex_exam_counts() to authenticated;

-- ───── الدوال المعدَّلة لتقرأ أسئلة كل محاولة (الثابتة + المسحوبة) ─────
create or replace function public.ex_start(p_exam bigint) returns jsonb
language plpgsql security definer set search_path = public set row_security = off as $$
declare e ex_exams; a ex_attempts;
begin
  select * into e from ex_exams where id = p_exam and published;
  if not found or not exists (select 1 from comm_cohort_members m where m.user_id = auth.uid() and m.cohort_id = any(e.cohort_ids)) then raise exception 'الاختبار غير متاح لك'; end if;
  if e.opens_at is not null and now() < e.opens_at then raise exception 'لم يبدأ الاختبار بعد'; end if;
  if e.closes_at is not null and now() > e.closes_at then raise exception 'انتهى وقت الاختبار'; end if;
  if not exists (select 1 from ex_questions where exam_id = e.id) then raise exception 'الاختبار لا يحتوي أسئلة'; end if;
  select * into a from ex_attempts where exam_id = e.id and student_id = auth.uid();
  if not found then
    insert into ex_attempts (exam_id, student_id, deadline_at)
    values (e.id, auth.uid(), case when e.duration_min is null then null else now() + make_interval(mins => e.duration_min) end) returning * into a;
    perform public.ex_bank_draw(a.id);
  end if;
  return public.ex_state(a.id);
end $$;

create or replace function public.ex_state_core(p_attempt bigint) returns jsonb
language plpgsql security definer set search_path = public set row_security = off as $$
declare a ex_attempts; e ex_exams; q ex_questions; total integer; nw timestamptz := clock_timestamp(); qsec integer; n integer := 0;
begin
  select * into a from ex_attempts where id = p_attempt and student_id = auth.uid() for update;
  if not found then raise exception 'not found'; end if;
  select * into e from ex_exams where id = a.exam_id;
  if e.nav_mode = 'free' then return public.ex_free_state(p_attempt); end if;   -- نمط التنقل الحر
  select count(*) into total from ex_aq(e.id, a.id);
  loop
    n := n + 1; exit when n > 500 or a.status = 'finished';
    if (a.deadline_at is not null and nw > a.deadline_at + interval '2 seconds') or (e.closes_at is not null and nw > e.closes_at + interval '2 seconds') or a.cur_pos >= total then
      a.status := 'finished'; a.submitted_at := nw; exit;
    end if;
    select * into q from ex_aq(e.id, a.id) order by pos, id offset a.cur_pos limit 1;
    qsec := coalesce(q.time_sec, e.per_question_sec);
    if a.q_deadline is not null and nw > a.q_deadline + interval '3 seconds' then       -- انتهى زمن السؤال: يُسجَّل فارغاً ويُنتقل للتالي
      insert into ex_answers (attempt_id, question_id, selected_options, choice_score) values (a.id, q.id, '{}', 0) on conflict do nothing;
      insert into ex_justifications (attempt_id, question_id, student_id, student_text, status, flags) values (a.id, q.id, a.student_id, '', 'needs_review', array['timeout']) on conflict do nothing;
      a.cur_pos := a.cur_pos + 1; a.q_started_at := null; a.q_deadline := null; continue;
    end if;
    if a.q_started_at is null then
      a.q_started_at := nw; a.q_deadline := case when qsec is not null then nw + make_interval(secs => qsec) else null end;
      if a.deadline_at is not null and a.q_deadline is not null and a.q_deadline > a.deadline_at then a.q_deadline := a.deadline_at; end if;
    end if;
    exit;
  end loop;
  update ex_attempts set status = a.status, submitted_at = a.submitted_at, cur_pos = a.cur_pos, q_started_at = a.q_started_at, q_deadline = a.q_deadline where id = a.id;
  if a.status = 'finished' then
    return jsonb_build_object('status', 'finished', 'total', total, 'pos', a.cur_pos, 'server_now', nw);
  end if;
  return jsonb_build_object('status', 'in_progress', 'attempt_id', a.id, 'total', total, 'pos', a.cur_pos,
    'question', jsonb_build_object('id', q.id, 'stem', q.stem, 'options', q.options, 'multi', q.multi_select),
    'q_left_s', case when a.q_deadline is null then null else greatest(0, ceil(extract(epoch from a.q_deadline - nw)))::int end,
    'total_left_s', case when a.deadline_at is null then null else greatest(0, ceil(extract(epoch from a.deadline_at - nw)))::int end,
    'server_now', nw);
end $$;

create or replace function public.ex_free_state(p_attempt bigint) returns jsonb
language plpgsql security definer set search_path = public set row_security = off as $$
declare a ex_attempts; e ex_exams; nw timestamptz := clock_timestamp(); total integer;
begin
  select * into a from ex_attempts where id = p_attempt and student_id = auth.uid(); if not found then raise exception 'not found'; end if;
  select * into e from ex_exams where id = a.exam_id;
  if a.status <> 'finished' and ((a.deadline_at is not null and nw > a.deadline_at + interval '2 seconds') or (e.closes_at is not null and nw > e.closes_at + interval '2 seconds')) then
    perform public.ex_free_finalize(a.id); select * into a from ex_attempts where id = p_attempt;
  end if;
  if a.status = 'finished' then return jsonb_build_object('status', 'finished', 'mode', 'free', 'server_now', nw); end if;
  select count(*) into total from ex_aq(e.id, a.id);
  return jsonb_build_object('status', 'in_progress', 'mode', 'free', 'attempt_id', a.id, 'total', total, 'page_size', e.page_size,
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'stem', q.stem, 'options', q.options, 'multi', q.multi_select) order by q.pos, q.id), '[]'::jsonb) from ex_aq(e.id, a.id) q),
    'drafts', (select coalesce(jsonb_object_agg(d.question_id::text, jsonb_build_object('sel', d.selected, 'text', d.student_text, 'flag', d.flagged)), '{}'::jsonb) from ex_drafts d where d.attempt_id = a.id),
    'total_left_s', case when a.deadline_at is null then null else greatest(0, ceil(extract(epoch from a.deadline_at - nw)))::int end,
    'server_now', nw);
end $$;

create or replace function public.ex_free_save(p_attempt bigint, p_question bigint, p_selected integer[], p_text text, p_flag boolean, p_signals jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public set row_security = off as $$
declare a ex_attempts; e ex_exams; q ex_questions; sel integer[]; sg jsonb := '{}'::jsonb; nw timestamptz := clock_timestamp();
begin
  select * into a from ex_attempts where id = p_attempt and student_id = auth.uid(); if not found then raise exception 'not found'; end if;
  if a.status = 'finished' then return jsonb_build_object('finished', true); end if;
  select * into e from ex_exams where id = a.exam_id;
  if e.nav_mode <> 'free' then raise exception 'هذا الاختبار ليس بنمط التنقل الحر'; end if;
  if (a.deadline_at is not null and nw > a.deadline_at + interval '2 seconds') or (e.closes_at is not null and nw > e.closes_at + interval '2 seconds') then
    perform public.ex_free_finalize(a.id); return jsonb_build_object('finished', true);
  end if;
  select * into q from ex_aq(a.exam_id, a.id) x where x.id = p_question; if not found then raise exception 'السؤال غير موجود'; end if;
  select coalesce(array_agg(distinct x order by x), '{}') into sel from unnest(coalesce(p_selected, '{}')) x;
  if exists (select 1 from unnest(sel) x where x < 0 or x >= jsonb_array_length(q.options)) then raise exception 'اختيار غير صحيح'; end if;
  if not q.multi_select and cardinality(sel) > 1 then raise exception 'اختر خياراً واحداً'; end if;
  if jsonb_typeof(p_signals) = 'object' then
    sg := jsonb_build_object('paste', least(greatest(coalesce((p_signals->>'paste')::numeric, 0), 0), 1000), 'blur', least(greatest(coalesce((p_signals->>'blur')::numeric, 0), 0), 1000),
                             'typed_ms', least(greatest(coalesce((p_signals->>'typed_ms')::numeric, 0), 0), 86400000), 'keys', least(greatest(coalesce((p_signals->>'keys')::numeric, 0), 0), 100000));
  end if;
  insert into ex_drafts (attempt_id, question_id, selected, student_text, flagged, signals, updated_at)
  values (a.id, q.id, sel, left(coalesce(p_text, ''), 600), coalesce(p_flag, false), sg, now())
  on conflict (attempt_id, question_id) do update set selected = excluded.selected, student_text = excluded.student_text, flagged = excluded.flagged, signals = excluded.signals, updated_at = now();
  return jsonb_build_object('saved', true);
end $$;

create or replace function public.ex_free_finalize(p_attempt bigint) returns bigint[]
language plpgsql security definer set search_path = public set row_security = off as $$
declare a ex_attempts; q ex_questions; d ex_drafts; ids bigint[] := '{}'; jid bigint; sel integer[]; txt text; cs numeric; ok boolean; total integer := 0; nw timestamptz := clock_timestamp();
begin
  select * into a from ex_attempts where id = p_attempt for update;
  if not found or a.status = 'finished' then return ids; end if;
  for q in select * from ex_aq(a.exam_id, a.id) order by pos, id loop
    total := total + 1;
    select * into d from ex_drafts where attempt_id = a.id and question_id = q.id;
    select coalesce(array_agg(distinct x order by x), '{}') into sel from unnest(coalesce(d.selected, '{}')) x where x >= 0 and x < jsonb_array_length(q.options);
    txt := trim(coalesce(d.student_text, ''));
    ok := cardinality(sel) > 0 and length(txt) >= 5;
    cs := case when cardinality(sel) = 0 then 0 else public.ex_choice_score(q.correct_options, sel, q.multi_select) end;
    insert into ex_answers (attempt_id, question_id, selected_options, choice_score) values (a.id, q.id, sel, cs) on conflict do nothing;
    jid := null;
    insert into ex_justifications (attempt_id, question_id, student_id, student_text, signals, status, flags)
    values (a.id, q.id, a.student_id, txt, coalesce(d.signals, '{}'::jsonb), case when ok then 'pending' else 'needs_review' end,
            case when cardinality(sel) = 0 and txt = '' then array['unanswered'] when not ok then array['incomplete'] else '{}'::text[] end)
    on conflict do nothing returning id into jid;
    if jid is not null and ok then ids := ids || jid; end if;
  end loop;
  update ex_attempts set status = 'finished', submitted_at = nw, cur_pos = total, q_started_at = null, q_deadline = null where id = a.id;
  return ids;
end $$;

create or replace function public.ex_my_results(p_exam bigint) returns jsonb
language plpgsql stable security definer set search_path = public set row_security = off as $$
declare e ex_exams; a ex_attempts; vis boolean; rows jsonb; tc numeric; tj numeric; n integer;
begin
  select * into e from ex_exams where id = p_exam; select * into a from ex_attempts where exam_id = p_exam and student_id = auth.uid();
  if not found then return jsonb_build_object('visible', false, 'status', 'none'); end if;
  vis := e.released or (e.feedback_mode = 'immediate' and a.status = 'finished');
  if not vis then return jsonb_build_object('visible', false, 'status', a.status); end if;
  select count(*) into n from ex_aq(p_exam, a.id);
  select coalesce(jsonb_agg(jsonb_build_object('pos', q.pos, 'stem', q.stem, 'options', q.options, 'multi', q.multi_select, 'selected', an.selected_options, 'correct', q.correct_options,
           'choice_score', an.choice_score, 'just_text', case when e.release_mode = 'choice' then null else j.student_text end,
           'just_score', case when e.release_mode = 'choice' then null when coalesce(j.approved, false) then coalesce(j.instructor_score, j.ai_score, 0) end,
           'feedback', case when e.release_mode = 'choice' then null when coalesce(j.approved, false) then coalesce(nullif(j.instructor_note, ''), j.ai_feedback) end,
           'pending', e.release_mode <> 'choice' and not coalesce(j.approved, false)) order by q.pos, q.id), '[]'::jsonb),
         coalesce(sum(an.choice_score), 0), coalesce(sum(case when j.approved then coalesce(j.instructor_score, j.ai_score, 0) else 0 end), 0)
    into rows, tc, tj
    from ex_aq(p_exam, a.id) q left join ex_answers an on an.question_id = q.id and an.attempt_id = a.id
    left join ex_justifications j on j.question_id = q.id and j.attempt_id = a.id;
  return jsonb_build_object('visible', true, 'mode', e.release_mode, 'status', a.status, 'rows', rows, 'choice_total', round(tc * e.choice_weight, 2), 'just_total', case when e.release_mode = 'choice' then 0 else round(tj * e.just_weight, 2) end,
    'total', case when e.release_mode = 'choice' then round(tc * e.choice_weight, 2) else round(tc * e.choice_weight + tj * e.just_weight, 2) end,
    'unreviewed', case when e.release_mode = 'choice' then 0 else (select count(*) from ex_justifications j2 where j2.attempt_id = a.id and not j2.approved) end,
    'max', case when e.release_mode = 'choice' then round(n * e.choice_weight, 2) else round(n * (e.choice_weight + e.just_weight), 2) end);
end $$;

create or replace function public.ex_results_table(p_exam bigint) returns jsonb
language plpgsql stable security definer set search_path = public set row_security = off as $$
declare e ex_exams;
begin
  if not public.ex_can_manage(p_exam) then raise exception 'not allowed'; end if;
  select * into e from ex_exams where id = p_exam;
  return coalesce((select jsonb_agg(jsonb_build_object('student', p.full_name, 'student_no', p.university_id, 'status', a.status,
      'answered', (select count(*) from ex_answers an where an.attempt_id = a.id),
      'choice', round(coalesce((select sum(an.choice_score) from ex_answers an where an.attempt_id = a.id), 0) * e.choice_weight, 2),
      'just', round(coalesce((select sum(coalesce(j.instructor_score, j.ai_score, 0)) from ex_justifications j where j.attempt_id = a.id), 0) * e.just_weight, 2),
      'review', (select count(*) from ex_justifications j where j.attempt_id = a.id and j.status in ('needs_review', 'pending') and not j.approved),
      'max', round((select count(*) from ex_aq(p_exam, a.id)) * (e.choice_weight + e.just_weight), 2)) order by p.full_name)
    from ex_attempts a left join profiles p on p.id = a.student_id where a.exam_id = p_exam), '[]'::jsonb);
end $$;

create or replace function public.ex_my_exams() returns jsonb
language sql stable security definer set search_path = public set row_security = off as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'title', e.title, 'description', e.description, 'opens_at', e.opens_at, 'closes_at', e.closes_at,
      'duration_min', e.duration_min, 'per_question_sec', e.per_question_sec,
      'questions', (select count(*) from ex_questions q where q.exam_id = e.id and q.grp is null) + (select coalesce(sum(p.n), 0) from ex_exam_picks p where p.exam_id = e.id),
      'attempt_id', a.id, 'attempt_status', a.status, 'released', e.released, 'feedback_mode', e.feedback_mode,
      'state', case when a.status = 'finished' then 'finished'
                    when e.closes_at is not null and now() > e.closes_at then 'closed'
                    when e.opens_at is not null and now() < e.opens_at then 'upcoming'
                    when a.id is not null then 'in_progress' else 'open' end
    ) order by coalesce(e.opens_at, e.created_at) desc), '[]'::jsonb)
  from ex_exams e
  left join ex_attempts a on a.exam_id = e.id and a.student_id = auth.uid()
  where e.published and exists (select 1 from comm_cohort_members m where m.user_id = auth.uid() and m.cohort_id = any(e.cohort_ids))
$$;

-- غلاف use_just كما في exams-nojust.sql (ex_state تستدعي ex_state_core)
create or replace function public.ex_state(p_attempt bigint) returns jsonb
language plpgsql security definer set search_path = public set row_security = off as $$
declare r jsonb; uj boolean;
begin
  r := public.ex_state_core(p_attempt);
  select e.use_just into uj from ex_attempts a join ex_exams e on e.id = a.exam_id where a.id = p_attempt;
  return r || jsonb_build_object('use_just', coalesce(uj, true));
end $$;
revoke execute on function public.ex_state(bigint), public.ex_state_core(bigint) from public, anon, authenticated;
revoke execute on function public.ex_free_finalize(bigint), public.ex_free_state(bigint) from public, anon, authenticated;
select 'ready' as status;

-- ═══════════════════════════════════════════════════════════════
-- إضافات الاختبارات: ترتيب عشوائي، صور الأسئلة، رصد الخروج من الصفحة، تحليل جودة الأسئلة
-- شغّله بعد exams-bank.sql (وأعد تشغيله بعد أي إعادة تشغيل لـ exams-bank.sql). آمن لإعادة التشغيل.
-- ═══════════════════════════════════════════════════════════════
do $$ begin
  if to_regclass('public.ex_attempt_qs') is null then raise exception 'شغّل exams-bank.sql أولاً'; end if;
end $$;

alter table public.ex_exams add column if not exists shuffle_q boolean not null default false;
alter table public.ex_exams add column if not exists shuffle_o boolean not null default false;
alter table public.ex_questions add column if not exists img text check (img is null or (img like 'data:image/%' and length(img) <= 600000));
alter table public.ex_bank_qs add column if not exists img text check (img is null or (img like 'data:image/%' and length(img) <= 600000));
alter table public.ex_attempts add column if not exists leaves integer not null default 0;
alter table public.ex_attempts add column if not exists leave_s integer not null default 0;

-- ex_aq يضمّ عمود img (الدالة تعيد صفوف ex_questions كاملة)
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

-- سحب الأسئلة عند بدء المحاولة: + ترتيب الأسئلة الثابتة عشوائياً لكل طالب إذا فُعّل (يعمل في النمطين التسلسلي والحر)
create or replace function public.ex_bank_draw(p_attempt bigint) returns void
language plpgsql security definer set search_path = public set row_security = off as $$
declare a ex_attempts; p record; sq boolean;
begin
  select * into a from ex_attempts where id = p_attempt; if not found then return; end if;
  if exists (select 1 from ex_attempt_qs where attempt_id = a.id) then return; end if;
  for p in select * from ex_exam_picks where exam_id = a.exam_id loop
    insert into ex_attempt_qs (attempt_id, question_id, rk)
      select a.id, s.id, (row_number() over (order by random()))::integer
        from (select id from ex_questions where exam_id = a.exam_id and grp = p.group_id order by random() limit p.n) s;
  end loop;
  select shuffle_q into sq from ex_exams where id = a.exam_id;
  if coalesce(sq, false) then
    insert into ex_attempt_qs (attempt_id, question_id, rk)
      select a.id, q.id, (row_number() over (order by random()))::integer from ex_questions q where q.exam_id = a.exam_id and q.grp is null;
  end if;
end $$;
revoke execute on function public.ex_bank_draw(bigint) from public, anon, authenticated;

-- غلاف الحالة: يضيف خيارات الترتيب العشوائي
create or replace function public.ex_state(p_attempt bigint) returns jsonb
language plpgsql security definer set search_path = public set row_security = off as $$
declare r jsonb; uj boolean; sq boolean; so boolean;
begin
  r := public.ex_state_core(p_attempt);
  select e.use_just, e.shuffle_q, e.shuffle_o into uj, sq, so from ex_attempts a join ex_exams e on e.id = a.exam_id where a.id = p_attempt;
  return r || jsonb_build_object('use_just', coalesce(uj, true), 'shuffle_q', coalesce(sq, false), 'shuffle_o', coalesce(so, false));
end $$;
revoke execute on function public.ex_state(bigint) from public, anon, authenticated;

-- صور أسئلة محاولة (للطالب صاحب المحاولة أو لمن يدير الاختبار)
create or replace function public.ex_q_images(p_attempt bigint, p_ids bigint[]) returns jsonb
language plpgsql stable security definer set search_path = public set row_security = off as $$
declare a ex_attempts; r jsonb;
begin
  select * into a from ex_attempts where id = p_attempt; if not found then raise exception 'not found'; end if;
  if a.student_id <> auth.uid() and not public.ex_can_manage(a.exam_id) then raise exception 'not allowed'; end if;
  if cardinality(coalesce(p_ids, '{}')) > 60 then raise exception 'too many'; end if;
  select coalesce(jsonb_object_agg(q.id::text, coalesce(q.img, b.img)), '{}'::jsonb) into r
    from ex_aq(a.exam_id, a.id) q left join ex_bank_qs b on b.id = q.src
   where q.id = any(coalesce(p_ids, '{}')) and coalesce(q.img, b.img) is not null;
  return r;
end $$;
revoke execute on function public.ex_q_images(bigint, bigint[]) from public, anon;
grant execute on function public.ex_q_images(bigint, bigint[]) to authenticated;

-- رصد خروج الطالب من صفحة الاختبار (يُضاف كل خروج: عدد وثوانٍ)
create or replace function public.ex_leave(p_attempt bigint, p_n integer, p_s integer) returns void
language plpgsql security definer set search_path = public set row_security = off as $$
begin
  update ex_attempts set leaves = least(leaves + least(greatest(coalesce(p_n, 0), 0), 20), 100000), leave_s = least(leave_s + least(greatest(coalesce(p_s, 0), 0), 86400), 10000000)
   where id = p_attempt and student_id = auth.uid() and status = 'in_progress';
end $$;
revoke execute on function public.ex_leave(bigint, integer, integer) from public, anon;
grant execute on function public.ex_leave(bigint, integer, integer) to authenticated;

-- جدول النتائج: نفس exams-bank.sql مع أعمدة الخروج من الصفحة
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
      'leaves', a.leaves, 'leave_s', a.leave_s,
      'max', round((select count(*) from ex_aq(p_exam, a.id)) * (e.choice_weight + e.just_weight), 2)) order by p.full_name)
    from ex_attempts a left join profiles p on p.id = a.student_id where a.exam_id = p_exam), '[]'::jsonb);
end $$;
revoke execute on function public.ex_results_table(bigint) from public, anon;
grant execute on function public.ex_results_table(bigint) to authenticated;

-- تحليل جودة الأسئلة (للمحاولات المنتهية): صعوبة، توزيع الخيارات، معامل التمييز (أعلى 27٪ مقابل أدنى 27٪)
create or replace function public.ex_item_analysis(p_exam bigint) returns jsonb
language plpgsql stable security definer set search_path = public set row_security = off as $$
declare res jsonb; nfin integer;
begin
  if not public.ex_can_manage(p_exam) then raise exception 'not allowed'; end if;
  select count(*) into nfin from ex_attempts where exam_id = p_exam and status = 'finished';
  with fin as (select id from ex_attempts where exam_id = p_exam and status = 'finished'),
  asg as (
    select f.id as aid, q.id as qid from fin f join ex_questions q on q.exam_id = p_exam and q.grp is null
    union all select x.attempt_id, x.question_id from ex_attempt_qs x join fin f on f.id = x.attempt_id join ex_questions qq on qq.id = x.question_id and qq.grp is not null
  ),
  sc as (select s.aid, s.qid, coalesce(an.choice_score, 0) as sc, an.selected_options as sel, (an.id is not null) as ans from asg s left join ex_answers an on an.attempt_id = s.aid and an.question_id = s.qid),
  tot as (select aid, sum(sc) as t, ntile(100) over (order by sum(sc)) as pct from sc group by aid),
  grp as (select sc.*, case when tot.pct > 73 then 'u' when tot.pct <= 27 then 'l' else 'm' end as band from sc join tot on tot.aid = sc.aid),
  agg as (
    select qid, count(*) as n, count(*) filter (where ans) as answered, avg(sc) as p, count(*) filter (where sc >= 0.999) as full_ok,
           avg(sc) filter (where band = 'u') as pu, avg(sc) filter (where band = 'l') as pl, count(*) filter (where band = 'u') as nu, count(*) filter (where band = 'l') as nl
      from grp group by qid)
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'pos', q.pos, 'stem', q.stem, 'options', q.options, 'correct', q.correct_options, 'grp', g.title,
      'n', a.n, 'answered', a.answered, 'p', round(a.p::numeric, 3), 'full', a.full_ok,
      'disc', case when nfin >= 8 and a.nu > 0 and a.nl > 0 then round((a.pu - a.pl)::numeric, 3) else null end,
      'dist', (select coalesce(jsonb_agg(coalesce((select count(*) from grp gg where gg.qid = q.id and o - 1 = any(gg.sel)), 0) order by o), '[]'::jsonb) from generate_series(1, jsonb_array_length(q.options)) o))
      order by (q.grp is not null), coalesce(g.pos, 0), q.pos, q.id), '[]'::jsonb) into res
    from agg a join ex_questions q on q.id = a.qid left join ex_bank_groups g on g.id = q.grp;
  return jsonb_build_object('finished', nfin, 'rows', res);
end $$;
revoke execute on function public.ex_item_analysis(bigint) from public, anon;
grant execute on function public.ex_item_analysis(bigint) to authenticated;
select 'ready' as status;

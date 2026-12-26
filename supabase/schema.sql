-- مدرسة التعليم القرآني — إعداد Supabase
-- شغّل هذا الملف كاملًا في Supabase Dashboard > SQL Editor
-- الأمان: لا صلاحيات مباشرة للزوار على الجداول. الولي يستعمل RPC فقط.

create extension if not exists pgcrypto;

create table if not exists public.school_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  school_name text not null default 'مدرسة التعليم القرآني',
  teacher_name text not null default '',
  weekly_goal_ayahs integer not null default 20 check (weekly_goal_ayahs between 1 and 1000),
  updated_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  color text not null default '#0f766e',
  created_at timestamptz not null default now(),
  unique(owner_id, name)
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  group_id uuid references public.groups(id) on delete set null,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  parent_code text not null unique check (parent_code ~ '^[A-Z2-9]{4}-[A-Z2-9]{4}$'),
  parent_phone text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists students_owner_idx on public.students(owner_id);
create index if not exists students_group_idx on public.students(group_id);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  day date not null default current_date,
  status text not null check (status in ('present','absent','late','excused')),
  note text,
  created_at timestamptz not null default now(),
  unique(student_id, day)
);

create table if not exists public.memorization (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  day date not null default current_date,
  surah text not null,
  ayah_from integer not null check (ayah_from > 0),
  ayah_to integer not null check (ayah_to >= ayah_from),
  grade text not null default 'جيد',
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.points (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  amount integer not null check (amount <> 0 and amount between -1000 and 1000),
  reason text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  sender text not null check (sender in ('parent','teacher')),
  body text not null check (char_length(trim(body)) between 1 and 2000),
  read_by_teacher boolean not null default false,
  read_by_parent boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists messages_student_idx on public.messages(student_id, created_at);
create index if not exists attendance_student_idx on public.attendance(student_id, day desc);
create index if not exists memorization_student_idx on public.memorization(student_id, day desc);
create index if not exists points_student_idx on public.points(student_id, created_at desc);

alter table public.school_settings enable row level security;
alter table public.groups enable row level security;
alter table public.students enable row level security;
alter table public.attendance enable row level security;
alter table public.memorization enable row level security;
alter table public.points enable row level security;
alter table public.messages enable row level security;

-- إزالة أي صلاحيات مباشرة عن الزوار (anon)
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on public.school_settings, public.groups, public.students,
  public.attendance, public.memorization, public.points, public.messages to authenticated;

-- سياسات المعلم: كل معلم يرى ويدير بياناته فقط
do $$
declare t text;
begin
  foreach t in array array['school_settings','groups','students','attendance','memorization','points','messages'] loop
    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
  end loop;
end $$;

create policy school_settings_owner_all on public.school_settings
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy groups_owner_all on public.groups
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy students_owner_all on public.students
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy attendance_owner_all on public.attendance
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy memorization_owner_all on public.memorization
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy points_owner_all on public.points
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy messages_owner_all on public.messages
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- تطبيع كود الولي: يقبل الحروف الصغيرة والأرقام العربية والمسافات
create or replace function public.normalize_parent_code(p_code text)
returns text language sql immutable as $$
  select case
    when length(regexp_replace(upper(translate(coalesce(p_code,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')), '[^A-Z2-9]', '', 'g')) = 8
    then substr(regexp_replace(upper(translate(coalesce(p_code,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')), '[^A-Z2-9]', '', 'g'),1,4)
      || '-' ||
      substr(regexp_replace(upper(translate(coalesce(p_code,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')), '[^A-Z2-9]', '', 'g'),5,4)
    else null end;
$$;

-- عرض الولي: يرجع ابنه فقط، بلا كشف أي جدول مباشرة
create or replace function public.get_parent_view(p_code text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_student public.students%rowtype;
  v_code text := public.normalize_parent_code(p_code);
begin
  if v_code is null then
    return jsonb_build_object('ok', false, 'error', 'الكود غير صحيح');
  end if;
  select * into v_student from public.students
   where parent_code = v_code and active = true limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'الكود غير صحيح');
  end if;

  update public.messages set read_by_parent = true
   where student_id = v_student.id and sender = 'teacher' and read_by_parent = false;

  return jsonb_build_object(
    'ok', true,
    'school', coalesce((select jsonb_build_object('school_name', school_name, 'teacher_name', teacher_name, 'weekly_goal_ayahs', weekly_goal_ayahs)
                         from public.school_settings where owner_id = v_student.owner_id),
                        jsonb_build_object('school_name','مدرسة التعليم القرآني','teacher_name','','weekly_goal_ayahs',20)),
    'student', jsonb_build_object(
      'id', v_student.id,
      'full_name', v_student.full_name,
      'group_name', (select name from public.groups where id = v_student.group_id)
    ),
    'points_total', coalesce((select sum(amount) from public.points where student_id = v_student.id),0),
    'attendance', coalesce((select jsonb_agg(to_jsonb(a) order by a.day desc) from (
        select day, status, note from public.attendance where student_id = v_student.id order by day desc limit 60) a), '[]'::jsonb),
    'memorization', coalesce((select jsonb_agg(to_jsonb(m) order by m.day desc, m.created_at desc) from (
        select day, surah, ayah_from, ayah_to, grade, note from public.memorization where student_id = v_student.id order by day desc, created_at desc limit 60) m), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from (
        select amount, reason, created_at from public.points where student_id = v_student.id order by created_at desc limit 60) p), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (
        select sender, body, created_at from public.messages where student_id = v_student.id order by created_at limit 200) x), '[]'::jsonb)
  );
end;
$$;

create or replace function public.send_parent_message(p_code text, p_body text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_student public.students%rowtype;
  v_code text := public.normalize_parent_code(p_code);
  v_body text := trim(coalesce(p_body,''));
begin
  if v_code is null or char_length(v_body) < 1 or char_length(v_body) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'الكود أو الرسالة غير صحيحة');
  end if;
  select * into v_student from public.students
   where parent_code = v_code and active = true limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'الكود غير صحيح');
  end if;
  -- حد بسيط ضد الإغراق: 20 رسالة في الساعة لكل تلميذ
  if (select count(*) from public.messages where student_id = v_student.id and sender='parent'
        and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'أرسلت رسائل كثيرة، حاول لاحقًا');
  end if;
  insert into public.messages(owner_id, student_id, sender, body, read_by_parent)
  values (v_student.owner_id, v_student.id, 'parent', v_body, true);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.normalize_parent_code(text) from public;
revoke all on function public.get_parent_view(text) from public;
revoke all on function public.send_parent_message(text,text) from public;
grant execute on function public.get_parent_view(text) to anon, authenticated;
grant execute on function public.send_parent_message(text,text) to anon, authenticated;

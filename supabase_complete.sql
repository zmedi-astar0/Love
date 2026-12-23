-- =====================================================================
-- LOVE SPACE — مخطط Supabase (PostgreSQL)
-- التنفيذ: Supabase Dashboard ← SQL Editor ← الصق الملف كاملًا ← Run
-- يمكن تشغيله أكثر من مرة (idempotent حيثما أمكن).
--
-- هذا المخطط محفوظ كما هو لقاعدة Supabase الخارجية. تشغيله لا يربط GitHub Pages
-- بقاعدة البيانات: الموقع الثابت لا يشغّل Backend ولا يجب أن يحتوي service_role.
-- تفعيل ميزات الحسابات والجلسات يتطلب Backend موثوقًا يطبق الصلاحيات.
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- دوال مساعدة ----------
create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- الجداول ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text not null check (char_length(display_name) between 2 and 30),
  bio text not null default '' check (char_length(bio) <= 200),
  avatar_path text, cover_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz
);

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  theme text not null default 'midnight' check (theme in ('midnight','galaxy','rose','ocean','emerald','pearl')),
  perf_mode text not null default 'auto' check (perf_mode in ('auto','ultra','balanced','lite')),
  language text not null default 'ar' check (language in ('ar','en')),
  sound integer not null default 1 check (sound in (0,1)),
  privacy jsonb not null default '{"show_bio":true,"show_stats":true,"show_achievements":true}',
  equipped jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  owner_id uuid not null references public.profiles(id),
  duration_min integer not null check (duration_min between 5 and 720),
  status text not null check (status in ('pending','active','ended','expired')),
  invite_expires_at timestamptz not null,
  started_at timestamptz, expires_at timestamptz, ended_at timestamptz,
  end_reason text, purged_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_sessions_status on public.sessions(status);

create table if not exists public.session_members (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner','guest')),
  joined_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index if not exists idx_members_user on public.session_members(user_id);
-- حد صارم: لا أكثر من شخصين في أي جلسة (حماية إضافية فوق join_session)
create or replace function public.enforce_two_members() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.session_members where session_id = new.session_id) >= 2 then
    raise exception 'session is full';
  end if;
  return new;
end $$;
drop trigger if exists trg_two_members on public.session_members;
create trigger trg_two_members before insert on public.session_members for each row execute function public.enforce_two_members();

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('text','image','audio','sticker','card','system')),
  body text not null default '' check (char_length(body) <= 2000),
  reply_to uuid, created_at timestamptz not null default now(), read_at timestamptz, deleted_at timestamptz
);
create index if not exists idx_messages_session on public.messages(session_id, created_at);

create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  path text not null, mime text not null, size integer not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_attach_session on public.message_attachments(session_id);

create table if not exists public.love_cards (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  template text not null, message text not null check (char_length(message) <= 240),
  style jsonb not null default '{}', created_at timestamptz not null default now(), opened_at timestamptz
);
create index if not exists idx_cards_session on public.love_cards(session_id);

create table if not exists public.gifts (
  id text primary key, name text not null, kind text not null,
  description text not null default '', art text not null, effect text, sort integer not null default 0
);
create table if not exists public.user_gifts (
  id uuid primary key default gen_random_uuid(),
  gift_id text not null references public.gifts(id),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid references public.sessions(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_user_gifts_receiver on public.user_gifts(receiver_id);

create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  game_key text not null, status text not null, players jsonb not null, state jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists idx_rooms_session on public.game_rooms(session_id);

create table if not exists public.game_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.sessions(id) on delete set null,
  game_key text not null,
  player_a uuid not null references public.profiles(id) on delete cascade,
  player_b uuid not null references public.profiles(id) on delete cascade,
  winner_id uuid references public.profiles(id) on delete set null,
  scores jsonb not null default '{}', duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_results_a on public.game_results(player_a);
create index if not exists idx_results_b on public.game_results(player_b);

create table if not exists public.drawings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_key text, path text not null, created_at timestamptz not null default now()
);

create table if not exists public.achievements (
  id text primary key, title text not null, description text not null, icon text not null, sort integer not null default 0
);
create table if not exists public.user_achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievements(id),
  earned_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null, title text not null, body text not null default '', data jsonb not null default '{}',
  created_at timestamptz not null default now(), read_at timestamptz
);
create index if not exists idx_notif_user on public.notifications(user_id, created_at);

-- ---------- محفزات updated_at ----------
drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists trg_settings_updated on public.user_settings;
create trigger trg_settings_updated before update on public.user_settings for each row execute function public.set_updated_at();
drop trigger if exists trg_rooms_updated on public.game_rooms;
create trigger trg_rooms_updated before update on public.game_rooms for each row execute function public.set_updated_at();

-- ---------- دوال ----------
-- هل المستخدم عضو في الجلسة؟ (SECURITY DEFINER لتجنب تكرار RLS)
create or replace function public.is_session_member(p_session uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.session_members where session_id = p_session and user_id = p_user)
$$;

-- هل يتشارك المستخدمان جلسة نشطة؟
create or replace function public.shares_active_session(p_other uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.session_members a
    join public.session_members b on b.session_id = a.session_id
    join public.sessions s on s.id = a.session_id
    where a.user_id = p_user and b.user_id = p_other and s.status in ('pending','active'))
$$;

-- الانضمام الذري: قفل صف الجلسة (FOR UPDATE) يمنع انضمام ثالث عند طلبين متزامنين.
-- تُرجع jsonb: { status: ok|invalid|expired|full|own|already|busy, session }
create or replace function public.join_session(p_code text, p_user uuid, p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.sessions%rowtype; cnt integer;
begin
  select * into s from public.sessions where code = p_code for update;
  if not found then return jsonb_build_object('status','invalid'); end if;
  if s.status in ('ended','expired') then return jsonb_build_object('status','expired'); end if;
  if s.status = 'pending' and s.invite_expires_at <= p_now then
    update public.sessions set status='expired', ended_at=p_now, end_reason='invite_expired' where id = s.id;
    return jsonb_build_object('status','expired');
  end if;
  if exists (select 1 from public.session_members where session_id = s.id and user_id = p_user) then
    return jsonb_build_object('status', case when s.owner_id = p_user then 'own' else 'already' end, 'session', to_jsonb(s));
  end if;
  select count(*) into cnt from public.session_members where session_id = s.id;
  if s.status <> 'pending' or cnt >= 2 then return jsonb_build_object('status','full'); end if;
  if exists (select 1 from public.session_members m join public.sessions x on x.id = m.session_id
             where m.user_id = p_user and x.status in ('pending','active')) then
    return jsonb_build_object('status','busy');
  end if;
  insert into public.session_members (session_id, user_id, role, joined_at) values (s.id, p_user, 'guest', p_now);
  update public.sessions set status='active', started_at=p_now, expires_at = p_now + make_interval(mins => s.duration_min)
    where id = s.id returning * into s;
  return jsonb_build_object('status','ok','session', to_jsonb(s));
end $$;
-- الدالة للخادم فقط (service_role)، وليست متاحة للمتصفح
revoke all on function public.join_session(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.join_session(text, uuid, timestamptz) to service_role;

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.sessions enable row level security;
alter table public.session_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_attachments enable row level security;
alter table public.love_cards enable row level security;
alter table public.gifts enable row level security;
alter table public.user_gifts enable row level security;
alter table public.game_rooms enable row level security;
alter table public.game_results enable row level security;
alter table public.drawings enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.notifications enable row level security;

-- الملف الشخصي: صاحبه، أو الشريك في جلسة مشتركة
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_active_session(id));
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists settings_select_own on public.user_settings;
create policy settings_select_own on public.user_settings for select to authenticated using (user_id = auth.uid());
drop policy if exists settings_update_own on public.user_settings;
create policy settings_update_own on public.user_settings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists sessions_select_members on public.sessions;
create policy sessions_select_members on public.sessions for select to authenticated using (public.is_session_member(id));
drop policy if exists members_select on public.session_members;
create policy members_select on public.session_members for select to authenticated using (public.is_session_member(session_id));

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated using (public.is_session_member(session_id));
drop policy if exists attachments_select on public.message_attachments;
create policy attachments_select on public.message_attachments for select to authenticated using (public.is_session_member(session_id));
drop policy if exists cards_select on public.love_cards;
create policy cards_select on public.love_cards for select to authenticated using (public.is_session_member(session_id));
drop policy if exists rooms_select on public.game_rooms;
create policy rooms_select on public.game_rooms for select to authenticated using (public.is_session_member(session_id));
drop policy if exists drawings_select on public.drawings;
create policy drawings_select on public.drawings for select to authenticated using (public.is_session_member(session_id));

drop policy if exists user_gifts_select on public.user_gifts;
create policy user_gifts_select on public.user_gifts for select to authenticated using (receiver_id = auth.uid() or sender_id = auth.uid());
drop policy if exists results_select on public.game_results;
create policy results_select on public.game_results for select to authenticated using (player_a = auth.uid() or player_b = auth.uid());
drop policy if exists user_ach_select on public.user_achievements;
create policy user_ach_select on public.user_achievements for select to authenticated using (user_id = auth.uid());
drop policy if exists notif_select on public.notifications;
create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());

-- كتالوجات القراءة فقط للمسجّلين
drop policy if exists gifts_select on public.gifts;
create policy gifts_select on public.gifts for select to authenticated using (true);
drop policy if exists achievements_select on public.achievements;
create policy achievements_select on public.achievements for select to authenticated using (true);
-- لا توجد سياسات INSERT/DELETE لأي جدول: كل الكتابة تتم من الخادم بمفتاح service_role.

-- ---------- Storage ----------
-- Bucket خاص. المسارات: s/<session_id>/<file> و u/<user_id>/<file>
insert into storage.buckets (id, name, public, file_size_limit)
values ('love-space', 'love-space', false, 5242880)
on conflict (id) do update set public = false, file_size_limit = 5242880;

drop policy if exists "ls_read_session_files" on storage.objects;
create policy "ls_read_session_files" on storage.objects for select to authenticated
using (bucket_id = 'love-space' and (storage.foldername(name))[1] = 's'
       and public.is_session_member(((storage.foldername(name))[2])::uuid));
drop policy if exists "ls_read_profile_files" on storage.objects;
create policy "ls_read_profile_files" on storage.objects for select to authenticated
using (bucket_id = 'love-space' and (storage.foldername(name))[1] = 'u'
       and (((storage.foldername(name))[2])::uuid = auth.uid()
            or public.shares_active_session(((storage.foldername(name))[2])::uuid)));
-- لا سياسات رفع/حذف للمتصفح: الرفع يتم من الخادم فقط.

-- ---------- Realtime (اختياري، غير مطلوب) ----------
-- المشروع يستخدم Socket.IO. لو أردت بث تغييرات الرسائل عبر Supabase Realtime لاحقًا:
-- alter publication supabase_realtime add table public.messages;
-- وستحمي سياسة messages_select من يستقبل الأحداث.

-- ---------- بيانات أولية (الهدايا والإنجازات) ----------
insert into public.gifts (id,name,kind,description,art,effect,sort) values
  ('rose_red', 'وردة حمراء', 'flower', 'وردة تقول كل شيء', 'g_rose', 'petals', 1),
  ('bouquet', 'باقة ورد', 'flower', 'باقة من أجمل الزهور', 'g_bouquet', 'petals', 2),
  ('tulip', 'توليب وردي', 'flower', 'هدوء وحنان', 'g_tulip', 'petals', 3),
  ('box_gold', 'صندوق ذهبي', 'box', 'مفاجأة داخل صندوق', 'g_box', 'confetti', 4),
  ('box_heart', 'صندوق القلب', 'box', 'قلب صغير مغلّف', 'g_heartbox', 'hearts', 5),
  ('card_star', 'بطاقة نجمة', 'card', 'بطاقة تحمل أمنية', 'g_starcard', 'stars', 6),
  ('frame_gold', 'إطار ذهبي', 'frame', 'إطار فاخر لصورتك', 'g_frame_gold', null, 7),
  ('frame_neon', 'إطار نيون', 'frame', 'توهج نيون حول صورتك', 'g_frame_neon', null, 8),
  ('bg_stars', 'خلفية النجوم', 'background', 'خلفية شات ليلية', 'g_bg_stars', null, 9),
  ('bg_sunset', 'خلفية الغروب', 'background', 'خلفية شات دافئة', 'g_bg_sunset', null, 10),
  ('badge_heart', 'شارة القلب', 'badge', 'تظهر بجانب اسمك', 'g_badge_heart', null, 11),
  ('badge_crown', 'شارة التاج', 'badge', 'للملوك والملكات', 'g_badge_crown', null, 12),
  ('fx_hearts', 'مطر القلوب', 'effect', 'قلوب تتساقط عند الاستلام', 'g_fx_hearts', 'hearts', 13),
  ('fx_confetti', 'قصاصات الاحتفال', 'effect', 'احتفال ملوّن عند الاستلام', 'g_fx_confetti', 'confetti', 14)
on conflict (id) do update set name=excluded.name, kind=excluded.kind, description=excluded.description, art=excluded.art, effect=excluded.effect, sort=excluded.sort;

insert into public.achievements (id,title,description,icon,sort) values
  ('first_session', 'البداية', 'أول جلسة خاصة لك', 'heart', 1),
  ('first_game', 'لاعب جديد', 'أكملت أول لعبة', 'gamepad', 2),
  ('first_win', 'أول فوز', 'فزت في لعبة', 'trophy', 3),
  ('win_5', 'بطل', 'خمس انتصارات', 'crown', 4),
  ('games_10', 'مدمن ألعاب', 'أكملت عشر ألعاب', 'star', 5),
  ('first_gift', 'كريم', 'أرسلت أول هدية', 'gift', 6),
  ('first_card', 'رومانسي', 'أرسلت أول بطاقة حب', 'mail', 7),
  ('artist', 'فنان', 'حفظت رسمة مشتركة', 'brush', 8),
  ('mind_reader', 'قارئ أفكار', 'عرفت 6 إجابات صحيحة في "من يعرف الآخر"', 'sparkle', 9)
on conflict (id) do update set title=excluded.title, description=excluded.description, icon=excluded.icon, sort=excluded.sort;

-- =====================================================================
-- إضافات آمنة فوق المخطط الأصلي
-- لا تحذف هذه الإضافات أي صفوف أو جداول قائمة. لا تشغّل الملف على مشروع
-- إنتاجي قبل مراجعة النسخة الاحتياطية وسياسات المشروع الخاصة.
-- =====================================================================
begin;

-- game_catalog يحوي بيانات تعريفية عامة فقط؛ لا تحفظ الإجابات السرية فيه.
create table if not exists public.games (
  game_key text primary key,
  title text not null,
  category text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.games (game_key, title, category) values
  ('collabDraw', 'الرسم التعاوني', 'drawing'),
  ('drawGuess', 'ارسم وخمّن', 'drawing'),
  ('drawChallenge', 'تحدي الرسم', 'drawing'),
  ('quiz', 'اختبار المعلومات', 'quiz'),
  ('trueFalse', 'صح أم خطأ', 'quiz'),
  ('whoKnows', 'من يعرف الآخر؟', 'quiz'),
  ('completeSentence', 'أكمل الجملة', 'quiz'),
  ('guessWord', 'خمّن الكلمة', 'challenge'),
  ('memory', 'الذاكرة', 'challenge'),
  ('rps', 'حجر ورقة مقص', 'challenge'),
  ('tictactoe', 'إكس أو', 'challenge'),
  ('numberChallenge', 'تحدي الأرقام', 'challenge'),
  ('loveMatch', 'توافق الحب', 'quiz'),
  ('typing', 'سرعة الكتابة', 'challenge'),
  ('snake', 'الثعبان', 'action'),
  ('hockey', 'هوكي الهواء', 'action'),
  ('carRace', 'سباق السيارات', 'action'),
  ('obstacleRace', 'سباق العوائق', 'action'),
  ('mysteryBetweenUs', 'المجهول بيننا', 'final'),
  ('lastDecision', 'القرار الأخير', 'final')
on conflict (game_key) do update
  set title = excluded.title, category = excluded.category;

-- حالة الجولة المرئية لا تحتوي أسرارًا أو حلولًا.
create table if not exists public.game_rounds (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  game_key text not null references public.games(game_key),
  round_number integer not null check (round_number > 0),
  status text not null default 'active'
    check (status in ('active','completed','cancelled')),
  started_by uuid references public.profiles(id) on delete set null,
  public_state jsonb not null default '{}',
  started_at timestamptz not null default now(),
  ends_at timestamptz,
  completed_at timestamptz,
  unique (room_id, round_number)
);
create index if not exists idx_game_rounds_session
  on public.game_rounds(session_id, started_at desc);
create index if not exists idx_game_rounds_room_status
  on public.game_rounds(room_id, status);

create table if not exists public.game_progress (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.game_rounds(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  public_state jsonb not null default '{}',
  points integer not null default 0 check (points >= 0),
  updated_at timestamptz not null default now(),
  unique (round_id, user_id)
);
create index if not exists idx_game_progress_user
  on public.game_progress(user_id, updated_at desc);

create table if not exists public.game_scores (
  id uuid primary key default gen_random_uuid(),
  round_id uuid references public.game_rounds(id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  game_key text not null references public.games(game_key),
  user_id uuid not null references public.profiles(id) on delete cascade,
  points integer not null default 0 check (points >= 0),
  result jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists idx_game_scores_user
  on public.game_scores(user_id, created_at desc);
create index if not exists idx_game_scores_session
  on public.game_scores(session_id, created_at desc);

create table if not exists public.game_challenges (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.game_rounds(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  game_key text not null references public.games(game_key),
  created_by uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  challenge_type text not null,
  public_prompt jsonb not null default '{}',
  status text not null default 'open'
    check (status in ('open','answered','expired','cancelled')),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (created_by <> target_user_id)
);
create index if not exists idx_game_challenges_target
  on public.game_challenges(target_user_id, status, created_at desc);
create index if not exists idx_game_challenges_session
  on public.game_challenges(session_id, created_at desc);

-- لا توجد سياسة قراءة للعميل على الإجابات: تُقرأ وتُقيّم فقط بواسطة Edge Function.
create table if not exists public.game_answers (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.game_challenges(id) on delete cascade,
  responder_id uuid not null references public.profiles(id) on delete cascade,
  answer jsonb not null,
  is_correct boolean,
  answered_at timestamptz not null default now(),
  unique (challenge_id, responder_id)
);
create index if not exists idx_game_answers_challenge
  on public.game_answers(challenge_id);

create table if not exists public.game_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_key text not null references public.games(game_key),
  reward_key text not null,
  title text not null,
  metadata jsonb not null default '{}',
  awarded_at timestamptz not null default now(),
  unique (user_id, reward_key)
);
create index if not exists idx_game_rewards_user
  on public.game_rewards(user_id, awarded_at desc);

create table if not exists public.music_tracks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  object_path text not null unique,
  mime_type text not null check (mime_type in (
    'audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/wav','audio/webm'
  )),
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  duration_ms integer check (duration_ms is null or duration_ms between 1 and 3600000),
  position integer not null default 0 check (position between 0 and 2),
  created_at timestamptz not null default now(),
  check (object_path like user_id::text || '/%')
);
create index if not exists idx_music_tracks_owner
  on public.music_tracks(user_id, position, created_at);

create table if not exists public.user_backgrounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  object_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  check (object_path like user_id::text || '/%')
);
create index if not exists idx_user_backgrounds_owner
  on public.user_backgrounds(user_id, created_at desc);
create unique index if not exists idx_one_current_background_per_user
  on public.user_backgrounds(user_id) where is_current;

create table if not exists public.session_events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (char_length(event_type) between 1 and 80),
  event_data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists idx_session_events_session
  on public.session_events(session_id, created_at desc);

create table if not exists public.session_activity (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity text not null default 'online'
    check (activity in ('online','idle','typing','playing')),
  last_seen_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

-- event_key deduplicates trigger-generated notifications without touching old rows.
alter table public.notifications
  add column if not exists event_key text;
create unique index if not exists idx_notifications_event_key
  on public.notifications(event_key) where event_key is not null;

-- Create a profile and default settings for new Supabase Auth users.
create or replace function public.ls_create_user_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 30), ''),
    nullif(left(split_part(coalesce(new.email, 'User'), '@', 1), 30), '')
  );
  if v_name is null or char_length(v_name) < 2 then v_name := 'User'; end if;

  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, v_name)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists ls_auth_user_profile on auth.users;
create trigger ls_auth_user_profile
  after insert on auth.users
  for each row execute function public.ls_create_user_profile();

-- A user may create a session only for themselves, and only one live invite/session.
create or replace function public.create_session_for_user(p_duration_min integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_code text;
  v_session public.sessions%rowtype;
  v_random text;
begin
  if v_user is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if p_duration_min is null or p_duration_min not between 5 and 720 then
    raise exception 'invalid duration' using errcode = '22023';
  end if;

  perform 1 from public.profiles where id = v_user for update;
  if not found then raise exception 'profile required' using errcode = '23503'; end if;
  if exists (
    select 1 from public.session_members m
    join public.sessions s on s.id = m.session_id
    where m.user_id = v_user and s.status in ('pending','active')
  ) then raise exception 'active session exists' using errcode = '23505'; end if;

  loop
    v_random := encode(gen_random_bytes(4), 'hex');
    v_code := upper(substr(v_random, 1, 4) || '-' || substr(v_random, 5, 4));
    exit when not exists (select 1 from public.sessions where code = v_code);
  end loop;

  insert into public.sessions (code, owner_id, duration_min, status, invite_expires_at)
  values (v_code, v_user, p_duration_min, 'pending', now() + interval '120 minutes')
  returning * into v_session;
  insert into public.session_members (session_id, user_id, role)
  values (v_session.id, v_user, 'owner');

  return jsonb_build_object(
    'id', v_session.id, 'code', v_session.code, 'status', v_session.status,
    'durationMin', v_session.duration_min, 'inviteExpiresAt', v_session.invite_expires_at
  );
end $$;

create or replace function public.join_session_as_user(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_normalized text;
begin
  if v_user is null then raise exception 'authentication required' using errcode = '28000'; end if;
  v_normalized := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if char_length(v_normalized) <> 8 then
    return jsonb_build_object('status', 'invalid');
  end if;
  return public.join_session(
    substr(v_normalized, 1, 4) || '-' || substr(v_normalized, 5, 4),
    v_user,
    now()
  );
end $$;

create or replace function public.end_session_as_user(p_session_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if not public.is_session_member(p_session_id, v_user) then
    raise exception 'not a session member' using errcode = '42501';
  end if;
  update public.sessions
  set status = 'ended', ended_at = now(), end_reason = 'user_ended'
  where id = p_session_id and status in ('pending','active');
  return found;
end $$;

create or replace function public.mark_notification_read(p_notification_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode = '28000'; end if;
  update public.notifications
  set read_at = coalesce(read_at, now())
  where id = p_notification_id and user_id = auth.uid();
  return found;
end $$;

-- SECURITY DEFINER membership helpers must not permit callers to probe another user's membership.
create or replace function public.is_session_member(
  p_session uuid, p_user uuid default auth.uid()
) returns boolean language sql stable security definer set search_path = '' as $$
  select p_user = auth.uid()
    and exists (
      select 1 from public.session_members
      where session_id = p_session and user_id = auth.uid()
    )
$$;

create or replace function public.shares_active_session(
  p_other uuid, p_user uuid default auth.uid()
) returns boolean language sql stable security definer set search_path = '' as $$
  select p_user = auth.uid()
    and exists (
      select 1
      from public.session_members a
      join public.session_members b on b.session_id = a.session_id
      join public.sessions s on s.id = a.session_id
      where a.user_id = auth.uid()
        and b.user_id = p_other
        and s.status in ('pending','active')
    )
$$;

revoke all on function public.ls_create_user_profile() from public, anon, authenticated;
revoke all on function public.create_session_for_user(integer) from public, anon;
revoke all on function public.join_session_as_user(text) from public, anon;
revoke all on function public.end_session_as_user(uuid) from public, anon;
revoke all on function public.mark_notification_read(uuid) from public, anon;
revoke all on function public.is_session_member(uuid, uuid) from public, anon;
revoke all on function public.shares_active_session(uuid, uuid) from public, anon;
grant execute on function public.create_session_for_user(integer) to authenticated;
grant execute on function public.join_session_as_user(text) to authenticated;
grant execute on function public.end_session_as_user(uuid) to authenticated;
grant execute on function public.mark_notification_read(uuid) to authenticated;
grant execute on function public.is_session_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.shares_active_session(uuid, uuid) to authenticated, service_role;

-- At most three private music uploads per account, including concurrent inserts.
create or replace function public.enforce_music_track_limit()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  select count(*) into v_count from public.music_tracks
    where user_id = new.user_id
      and (tg_op <> 'UPDATE' or id <> old.id);
  if v_count >= 3 then raise exception 'music track limit reached' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists trg_music_track_limit on public.music_tracks;
create trigger trg_music_track_limit before insert or update of user_id
  on public.music_tracks for each row execute function public.enforce_music_track_limit();

-- Private notifications are deduplicated and sent only to actual session members.
create or replace function public.ls_notify_new_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, type, title, body, data, event_key)
  select m.user_id, 'message', 'رسالة جديدة', '', jsonb_build_object('sessionId', new.session_id),
         'message:' || new.id::text || ':' || m.user_id::text
  from public.session_members m
  where m.session_id = new.session_id and m.user_id <> new.sender_id
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_notify_new_message on public.messages;
create trigger trg_notify_new_message after insert on public.messages
  for each row execute function public.ls_notify_new_message();

create or replace function public.ls_notify_session_join()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, type, title, body, data, event_key)
  select m.user_id, 'session_join', 'انضم شريكك إلى الجلسة', '',
         jsonb_build_object('sessionId', new.session_id),
         'session-join:' || new.session_id::text || ':' || new.user_id::text || ':' || m.user_id::text
  from public.session_members m
  where m.session_id = new.session_id and m.user_id <> new.user_id;
  return new;
end $$;
drop trigger if exists trg_notify_session_join on public.session_members;
create trigger trg_notify_session_join after insert on public.session_members
  for each row execute function public.ls_notify_session_join();

create or replace function public.ls_notify_game_challenge()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, type, title, body, data, event_key)
  values (
    new.target_user_id, 'game_challenge', 'لديك تحدٍ جديد', '',
    jsonb_build_object('sessionId', new.session_id, 'challengeId', new.id),
    'game-challenge:' || new.id::text
  ) on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_notify_game_challenge on public.game_challenges;
create trigger trg_notify_game_challenge after insert on public.game_challenges
  for each row execute function public.ls_notify_game_challenge();

create or replace function public.ls_notify_game_round()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
  v_key text;
  v_title text;
begin
  if tg_op = 'INSERT' then
    v_kind := 'game_started';
    v_key := 'game-round-start:' || new.id::text;
    v_title := 'بدأ شريكك لعبة';
  elsif old.status is distinct from new.status and new.status = 'completed' then
    v_kind := 'game_completed';
    v_key := 'game-round-end:' || new.id::text;
    v_title := 'انتهت جولة اللعبة';
  else
    return new;
  end if;

  insert into public.notifications (user_id, type, title, body, data, event_key)
  select m.user_id, v_kind, v_title, '',
         jsonb_build_object('sessionId', new.session_id, 'roundId', new.id, 'gameKey', new.game_key),
         v_key || ':' || m.user_id::text
  from public.session_members m
  where m.session_id = new.session_id
    and m.user_id <> coalesce(new.started_by, auth.uid())
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_notify_game_round on public.game_rounds;
create trigger trg_notify_game_round after insert or update of status
  on public.game_rounds for each row execute function public.ls_notify_game_round();

create or replace function public.ls_notify_game_reward()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, type, title, body, data, event_key)
  values (
    new.user_id, 'game_reward', 'حصلت على مكافأة جديدة', new.title,
    jsonb_build_object('rewardId', new.id, 'rewardKey', new.reward_key, 'gameKey', new.game_key),
    'game-reward:' || new.id::text
  ) on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_notify_game_reward on public.game_rewards;
create trigger trg_notify_game_reward after insert on public.game_rewards
  for each row execute function public.ls_notify_game_reward();

-- RLS: new tables expose only public game/session data; writes stay behind trusted RPC/Edge Functions.
alter table public.games enable row level security;
alter table public.game_rounds enable row level security;
alter table public.game_progress enable row level security;
alter table public.game_scores enable row level security;
alter table public.game_challenges enable row level security;
alter table public.game_answers enable row level security;
alter table public.game_rewards enable row level security;
alter table public.music_tracks enable row level security;
alter table public.user_backgrounds enable row level security;
alter table public.session_events enable row level security;
alter table public.session_activity enable row level security;

drop policy if exists games_catalog_read on public.games;
create policy games_catalog_read on public.games for select to anon, authenticated
  using (is_active);
drop policy if exists game_rounds_member_read on public.game_rounds;
create policy game_rounds_member_read on public.game_rounds for select to authenticated
  using (public.is_session_member(session_id));
drop policy if exists game_progress_member_read on public.game_progress;
create policy game_progress_member_read on public.game_progress for select to authenticated
  using (public.is_session_member(session_id));
drop policy if exists game_scores_owner_read on public.game_scores;
create policy game_scores_owner_read on public.game_scores for select to authenticated
  using (user_id = auth.uid() or (session_id is not null and public.is_session_member(session_id)));
drop policy if exists game_challenges_member_read on public.game_challenges;
create policy game_challenges_member_read on public.game_challenges for select to authenticated
  using (public.is_session_member(session_id));
-- game_answers deliberately has no client policies: even the other session member cannot read answers.
drop policy if exists game_rewards_owner_read on public.game_rewards;
create policy game_rewards_owner_read on public.game_rewards for select to authenticated
  using (user_id = auth.uid());
drop policy if exists music_tracks_owner_all on public.music_tracks;
create policy music_tracks_owner_all on public.music_tracks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists user_backgrounds_owner_all on public.user_backgrounds;
create policy user_backgrounds_owner_all on public.user_backgrounds for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists session_events_member_read on public.session_events;
create policy session_events_member_read on public.session_events for select to authenticated
  using (public.is_session_member(session_id));
drop policy if exists session_activity_member_read on public.session_activity;
create policy session_activity_member_read on public.session_activity for select to authenticated
  using (public.is_session_member(session_id));
drop policy if exists session_activity_owner_write on public.session_activity;
create policy session_activity_owner_write on public.session_activity for all to authenticated
  using (user_id = auth.uid() and public.is_session_member(session_id))
  with check (user_id = auth.uid() and public.is_session_member(session_id));

drop policy if exists notifications_owner_update on public.notifications;
create policy notifications_owner_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.games to anon, authenticated;
grant select on public.game_rounds, public.game_progress, public.game_scores,
  public.game_challenges, public.game_rewards, public.session_events,
  public.session_activity to authenticated;
grant insert, update on public.session_activity to authenticated;
grant select, insert, update, delete on public.music_tracks, public.user_backgrounds
  to authenticated;
grant all on public.games, public.game_rounds, public.game_progress, public.game_scores,
  public.game_challenges, public.game_answers, public.game_rewards,
  public.music_tracks, public.user_backgrounds, public.session_events,
  public.session_activity to service_role;
grant update (read_at) on public.notifications to authenticated;
revoke all on public.game_answers from public, anon, authenticated;
-- Old game_rooms.state may contain legacy hidden fields; never expose it directly.
revoke all on public.game_rooms from public, anon, authenticated;
grant all on public.game_rooms to service_role;
revoke insert, update, delete on public.game_rounds, public.game_progress,
  public.game_scores, public.game_challenges, public.game_rewards,
  public.session_events from anon, authenticated;

revoke all on function public.create_session_for_user(integer) from public;
revoke all on function public.join_session_as_user(text) from public;
revoke all on function public.end_session_as_user(uuid) from public;
revoke all on function public.mark_notification_read(uuid) from public;

-- Private buckets: object path begins with the owning user's UUID.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('love-music', 'love-music', false, 20971520,
        array['audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/wav','audio/webm'])
on conflict (id) do update
  set public = false, file_size_limit = 20971520,
      allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('love-backgrounds', 'love-backgrounds', false, 10485760,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 10485760,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ls_music_owner_read on storage.objects;
create policy ls_music_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'love-music' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists ls_music_owner_insert on storage.objects;
create policy ls_music_owner_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'love-music'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.music_tracks t
      where t.user_id = auth.uid() and t.object_path = name
    )
  );
drop policy if exists ls_music_owner_delete on storage.objects;
create policy ls_music_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'love-music' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists ls_background_owner_read on storage.objects;
create policy ls_background_owner_read on storage.objects for select to authenticated
  using (
    bucket_id = 'love-backgrounds'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.shares_active_session(((storage.foldername(name))[1])::uuid)
    )
  );
drop policy if exists ls_background_owner_insert on storage.objects;
create policy ls_background_owner_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'love-backgrounds'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.user_backgrounds b
      where b.user_id = auth.uid() and b.object_path = name
    )
  );
drop policy if exists ls_background_owner_delete on storage.objects;
create policy ls_background_owner_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'love-backgrounds'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Subscribe only to RLS-protected rows; do not broadcast private answers or secret prompts.
alter table public.notifications replica identity full;
alter table public.messages replica identity full;
alter table public.game_rounds replica identity full;
alter table public.game_progress replica identity full;
alter table public.game_challenges replica identity full;
alter table public.session_activity replica identity full;

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'notifications','messages','session_members','game_rounds',
      'game_progress','game_challenges','session_activity'
    ] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end $$;

commit;

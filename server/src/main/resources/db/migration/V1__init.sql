-- edu-live class server, first schema (DESIGN.md 15.2, 15.4; DESIGN-M2-access.md)

create table course_packs (
    course_id   text        not null,
    version     text        not null,
    stored_at   timestamptz not null default now(),
    primary key (course_id, version)
);

create table rooms (
    code             varchar(6)  primary key,
    title            text        not null,
    course_id        text        not null,
    course_version   text        not null,
    policy           text        not null,
    ai_enabled       boolean     not null,
    ai_modes         text        not null,
    owner_name       text        not null,
    recovery_hash    text        not null,
    invite_hash      text,
    created_at       timestamptz not null default now(),
    last_activity_at timestamptz not null default now(),
    closed_at        timestamptz,
    foreign key (course_id, course_version) references course_packs (course_id, version)
);

-- Every token (owner, instructor, student) is stored only as its SHA-256 hash.
create table tokens (
    hash       text        primary key,
    room_code  varchar(6)  not null references rooms (code),
    role       text        not null check (role in ('owner', 'instructor', 'student')),
    subject    text        not null,
    name       text        not null,
    created_at timestamptz not null default now(),
    revoked_at timestamptz
);

create table students (
    id           text        primary key,
    room_code    varchar(6)  not null references rooms (code),
    display_name text        not null,
    seat         text        not null default '',
    joined_at    timestamptz not null default now()
);
create index students_room_idx on students (room_code);

-- Append-only. Student events keep the client's id so a resend after a reconnect is stored once.
create table events (
    id          uuid        primary key,
    seq         bigserial   not null,
    room_code   varchar(6)  not null,
    student_id  text,
    type        text        not null,
    ts          timestamptz not null,
    payload     jsonb       not null,
    received_at timestamptz not null default now()
);
create index events_room_seq_idx on events (room_code, seq);

begin;

create schema editorial_private;
revoke all on schema editorial_private from public, anon, authenticated;

create table editorial_private.article_discussions (
    article_id text primary key check (article_id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
    visibility text not null check (visibility in ('public', 'review')),
    review_proof_sha256 bytea,
    expires_at timestamptz,
    check (
        (visibility = 'public' and review_proof_sha256 is null)
        or (visibility = 'review' and review_proof_sha256 is not null
            and octet_length(review_proof_sha256) = 32 and expires_at is not null)
    )
);

create table editorial_private.article_comments (
    id uuid primary key default gen_random_uuid(),
    article_id text not null references editorial_private.article_discussions(article_id),
    author_id uuid not null references auth.users(id) on delete cascade,
    body text not null check (char_length(body) between 1 and 1000 and body = btrim(body)),
    created_at timestamptz not null default statement_timestamp()
);

create index article_comments_thread on editorial_private.article_comments
    (article_id, created_at desc, id desc);
create index article_comments_author on editorial_private.article_comments (author_id);

alter table editorial_private.article_discussions enable row level security;
alter table editorial_private.article_comments enable row level security;
revoke all on all tables in schema editorial_private from public, anon, authenticated;

create function editorial_private.can_read_discussion(p_article_id text, p_review_proof text)
returns boolean
language sql stable
set search_path = ''
as $$
    select exists (
        select 1
        from editorial_private.article_discussions as discussion
        where discussion.article_id = p_article_id
          and (discussion.expires_at is null or statement_timestamp() <= discussion.expires_at)
          and (
              discussion.visibility = 'public'
              or (auth.uid() is not null
                  and coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'true'
                  and p_review_proof ~ '^[0-9a-f]{64}$'
                  and discussion.review_proof_sha256 = sha256(convert_to(p_review_proof, 'UTF8')))
          )
    );
$$;
revoke all on function editorial_private.can_read_discussion(text, text)
    from public, anon, authenticated;

create function public.list_article_comments(p_article_id text, p_review_proof text default null)
returns table (id uuid, body text, created_at timestamptz, author_label text, is_mine boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
    if not editorial_private.can_read_discussion(p_article_id, p_review_proof) then
        raise exception 'Discussion is not available' using errcode = '42501';
    end if;

    return query
        select comment.id, comment.body, comment.created_at,
               '读者 ' || left(replace(comment.author_id::text, '-', ''), 12),
               coalesce(comment.author_id = auth.uid(), false)
        from editorial_private.article_comments as comment
        where comment.article_id = p_article_id
        order by comment.created_at desc, comment.id desc
        limit 100;
end;
$$;
revoke all on function public.list_article_comments(text, text) from public, anon, authenticated;
grant execute on function public.list_article_comments(text, text) to anon, authenticated;

create function public.post_article_comment(p_article_id text, p_body text, p_review_proof text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
    user_id uuid := auth.uid();
    clean_body text := regexp_replace(p_body, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    comment_id uuid;
begin
    if user_id is null or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true'
        or not editorial_private.can_read_discussion(p_article_id, p_review_proof) then
        raise exception 'Discussion is not available' using errcode = '42501';
    end if;

    if clean_body is null or char_length(clean_body) not between 1 and 1000 then
        raise exception 'Comment must contain 1 to 1000 characters' using errcode = '22023';
    end if;

    insert into editorial_private.article_comments (article_id, author_id, body)
    values (p_article_id, user_id, clean_body)
    returning id into comment_id;
    return comment_id;
end;
$$;
revoke all on function public.post_article_comment(text, text, text) from public, anon, authenticated;
grant execute on function public.post_article_comment(text, text, text) to authenticated;

commit;


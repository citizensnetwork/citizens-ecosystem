-- ════════════════════════════════════════════════════════════════════
--  232_comment_removal
--
--  Applied only on the founder's yes in chat (database change); the pull request and the journal say when. The code that is live today works better after it, not
--  differently: apply it at any time after 231. Then run docs/audit/probes/232_comment_removal.probe.sql, the last part of
--  docs/audit/probes/231_lets_rooms.probe.sql (it removes a comment) and the security advisor (0 ERROR, 0 new findings).
--
--  WHAT WAS WRONG
--    The rule for who may remove a comment read broadcast_messages.author_id. Signed-in people have no right to that column (226),
--    and Postgres checks every table a rule names, so removing any comment failed for everybody, their own included.
--    Found by the probe of 231 on the live database, 2026-12-27.
--
--  WHAT IT CHANGES
--    An event update belongs to an organisation, so its owner (or an editor) removes comments under it. That needs contributor_id
--    only. Nobody gets a new right to a column. Every other kind of comment keeps the rule of 231, word for word.
-- ════════════════════════════════════════════════════════════════════

begin;

alter policy content_comments_delete on public.content_comments using (
  user_id = (select auth.uid())
  or (select public.is_admin())
  or case target_type
    when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id and public.owns_contributor(n.contributor_id))
    when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id and public.owns_listing(e.created_by, e.contributor_id))
    when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id
      and (public.owns_contributor(b.contributor_id) or public.is_active_team_member(b.contributor_id, array['editor'])))
    when 'lets_week' then exists (select 1 from public.lets_weeks w join public.lets_activities a on a.id = w.activity_id
      where w.id = content_comments.target_id and a.created_by = (select auth.uid()))
    else false
  end);

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- the policy content_comments_delete of migration 231

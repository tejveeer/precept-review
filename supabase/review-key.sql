-- Sets the key that proves a call to start_check or finish_check comes from apps/app/worker, from
-- the REVIEW_KEY environment variable. Run with psql, which reads it without putting it on the
-- command line.
\set ON_ERROR_STOP on
\getenv key REVIEW_KEY
select private.set_review_key(:'key');

-- Sets the one account that can choose admins, from the SUPERADMIN_EMAIL environment variable. Run
-- with psql, which reads it without putting it on the command line.
\set ON_ERROR_STOP on
\getenv address SUPERADMIN_EMAIL
select private.set_superadmin(:'address');

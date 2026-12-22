-- Sets the admin password from the ADMIN_INITIAL_PASSWORD environment variable, unless one is
-- already set. Run with psql, which reads it without putting it on the command line.
\set ON_ERROR_STOP on
\getenv password ADMIN_INITIAL_PASSWORD
select private.set_initial_admin_password(:'password');

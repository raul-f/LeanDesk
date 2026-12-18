-- Only the first initialization runs this file. The service user owns one
-- schema and has no superuser, database creation or role creation rights.
\set app_password `cat /run/desk-key/password`
CREATE ROLE leandesk_app LOGIN PASSWORD :'app_password';
CREATE SCHEMA leandesk AUTHORIZATION leandesk_app;
\! echo ready > /run/desk-key/initialized

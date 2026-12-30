-- The tables of the server at commit b106dc1, before OAuth: copied from git show b106dc1:server/src/pg.mjs. A database that is in use looks like this.
CREATE TABLE IF NOT EXISTS wb_people (seq bigserial, id text PRIMARY KEY, code text UNIQUE NOT NULL, name text NOT NULL, monthly bigint NOT NULL, made text NOT NULL);
CREATE TABLE IF NOT EXISTS wb_spent (person text NOT NULL, month text NOT NULL, micro bigint NOT NULL, calls integer NOT NULL, PRIMARY KEY (person, month));
CREATE INDEX IF NOT EXISTS wb_spent_month ON wb_spent (month);
CREATE TABLE IF NOT EXISTS wb_connectors (person text PRIMARY KEY, code text UNIQUE NOT NULL, made text NOT NULL, used text);
CREATE TABLE IF NOT EXISTS wb_hits (k text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX IF NOT EXISTS wb_hits_k ON wb_hits (k, at);
CREATE TABLE IF NOT EXISTS wb_doc (person text PRIMARY KEY, rev integer NOT NULL, profile text);
CREATE TABLE IF NOT EXISTS wb_pics (person text NOT NULL, id text NOT NULL, sum text NOT NULL, pic text NOT NULL, PRIMARY KEY (person, id));
CREATE TABLE IF NOT EXISTS wb_inbox (n bigserial, person text NOT NULL, body text NOT NULL, PRIMARY KEY (person, n));

-- Executed once inside the migration transaction, with search_path set to leandesk.
CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL UNIQUE CHECK (kind = 'playground'),
  name text NOT NULL
);

CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  title text NOT NULL CHECK (length(trim(title)) > 0),
  source text NOT NULL DEFAULT '' CHECK (length(source) <= 1000000 AND position(chr(13) in source) = 0),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE playground_worksheets (
  document_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  pinned boolean NOT NULL DEFAULT false,
  ever_edited boolean NOT NULL DEFAULT false,
  checking_suspended boolean NOT NULL DEFAULT false,
  closed_at timestamptz,
  expires_at timestamptz,
  is_open boolean GENERATED ALWAYS AS (closed_at IS NULL) STORED,
  FOREIGN KEY (workspace_id, document_id) REFERENCES documents(workspace_id, id) ON DELETE CASCADE,
  UNIQUE (workspace_id, document_id, is_open),
  CHECK ((closed_at IS NULL) = (expires_at IS NULL)),
  CHECK (closed_at IS NULL OR (NOT pinned AND expires_at > closed_at AND expires_at <= closed_at + interval '90 days'))
);
CREATE UNIQUE INDEX open_position ON playground_worksheets(workspace_id, position) WHERE is_open;

CREATE TABLE playground_state (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id),
  active_document_id uuid NOT NULL,
  active_open boolean NOT NULL DEFAULT true CHECK (active_open),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  FOREIGN KEY (workspace_id, active_document_id, active_open)
    REFERENCES playground_worksheets(workspace_id, document_id, is_open)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE preferences (
  category text PRIMARY KEY,
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object'),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0)
);

WITH space AS (
  INSERT INTO workspaces (kind, name) VALUES ('playground', 'Playground') RETURNING id
), doc AS (
  INSERT INTO documents (workspace_id, title) SELECT id, 'Worksheet 1' FROM space RETURNING id, workspace_id
), tab AS (
  INSERT INTO playground_worksheets (workspace_id, document_id, position)
    SELECT workspace_id, id, 0 FROM doc RETURNING workspace_id, document_id
)
INSERT INTO playground_state(workspace_id, active_document_id)
SELECT workspace_id, document_id FROM tab;

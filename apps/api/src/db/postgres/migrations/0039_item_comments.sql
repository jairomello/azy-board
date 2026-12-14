CREATE TABLE IF NOT EXISTS item_comments (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id text NOT NULL,
  item_id text NOT NULL,
  parent_id text,
  author_id text NOT NULL,
  body text NOT NULL,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  edited_at text,
  CONSTRAINT item_comments_tenant_id_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT item_comments_project_fk FOREIGN KEY (tenant_id, project_id) REFERENCES projects(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT item_comments_item_fk FOREIGN KEY (tenant_id, item_id) REFERENCES items(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT item_comments_author_fk FOREIGN KEY (tenant_id, author_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT item_comments_parent_fk FOREIGN KEY (tenant_id, parent_id) REFERENCES item_comments(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS item_comments_tenant_item_parent_created_idx ON item_comments (tenant_id, item_id, parent_id, created_at);

CREATE TABLE IF NOT EXISTS item_comment_likes (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  comment_id text NOT NULL,
  user_id text NOT NULL,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT item_comment_likes_comment_fk FOREIGN KEY (tenant_id, comment_id) REFERENCES item_comments(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT item_comment_likes_user_fk FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS item_comment_likes_tenant_comment_user_unique ON item_comment_likes (tenant_id, comment_id, user_id);
CREATE INDEX IF NOT EXISTS item_comment_likes_tenant_comment_idx ON item_comment_likes (tenant_id, comment_id);

-- Additive, private Markdown store. No existing learning records are changed.
CREATE TABLE semester."agentDocuments" (
 "ownerId" text NOT NULL REFERENCES semester.workspaces ("ownerId") DEFERRABLE INITIALLY DEFERRED,
 id text NOT NULL CHECK (id ~ '^[a-zA-Z0-9_-]{1,100}$'),
 "moduleId" text,
 "fileName" text NOT NULL CHECK ("fileName" ~ '^[^/\\]+\.md$'),
 kind text NOT NULL CHECK (kind IN ('subject','workflow','method')),
 content text NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 1048576),
 version integer NOT NULL CONSTRAINT document_version_positive CHECK (version > 0),
 "contentHash" text NOT NULL,
 source text NOT NULL,
 "createdAt" text NOT NULL,
 "updatedAt" text NOT NULL,
 PRIMARY KEY ("ownerId",id), UNIQUE ("ownerId","fileName"),
 FOREIGN KEY ("ownerId","moduleId") REFERENCES semester.modules ("ownerId",id) DEFERRABLE INITIALLY DEFERRED,
 CHECK ((kind = 'subject' AND "moduleId" IS NOT NULL) OR (kind <> 'subject' AND "moduleId" IS NULL))
);
CREATE UNIQUE INDEX idx_subject_document ON semester."agentDocuments" ("ownerId","moduleId") WHERE kind='subject';
CREATE UNIQUE INDEX idx_global_document ON semester."agentDocuments" ("ownerId",kind) WHERE kind IN ('workflow','method');
CREATE TABLE semester."documentVersions" (
 "ownerId" text NOT NULL, "documentId" text NOT NULL, version integer NOT NULL,
 content text NOT NULL, "contentHash" text NOT NULL, source text NOT NULL,
 "updatedAt" text NOT NULL, actor text NOT NULL, reason text NOT NULL,
 PRIMARY KEY ("ownerId","documentId",version),
 FOREIGN KEY ("ownerId","documentId") REFERENCES semester."agentDocuments" ("ownerId",id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE semester."documentFeedback" (
 "ownerId" text NOT NULL, "feedbackId" text NOT NULL, "documentId" text NOT NULL,
 version integer NOT NULL, "sessionHash" text NOT NULL,
 PRIMARY KEY ("ownerId","feedbackId"),
 FOREIGN KEY ("ownerId","feedbackId") REFERENCES semester.sessions ("ownerId",id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY ("ownerId","documentId",version) REFERENCES semester."documentVersions" ("ownerId","documentId",version) DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE semester."agentDocuments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE semester."documentVersions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE semester."documentFeedback" ENABLE ROW LEVEL SECURITY;
CREATE POLICY owner_access ON semester."agentDocuments" TO authenticated USING ((SELECT auth.uid())::text = "ownerId") WITH CHECK ((SELECT auth.uid())::text = "ownerId");
CREATE POLICY owner_access ON semester."documentVersions" TO authenticated USING ((SELECT auth.uid())::text = "ownerId") WITH CHECK ((SELECT auth.uid())::text = "ownerId");
CREATE POLICY owner_access ON semester."documentFeedback" TO authenticated USING ((SELECT auth.uid())::text = "ownerId") WITH CHECK ((SELECT auth.uid())::text = "ownerId");
REVOKE ALL ON semester."agentDocuments", semester."documentVersions", semester."documentFeedback" FROM PUBLIC, anon, authenticated;
-- Deploy separately after review. Preserve tables/versions on rollback; no destructive down migration.

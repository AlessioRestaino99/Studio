CREATE TABLE odontogram_tooth_changes (
  versionId TEXT NOT NULL REFERENCES odontogram_versions(id),
  fdi INTEGER NOT NULL,
  PRIMARY KEY(versionId, fdi)
);

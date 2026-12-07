CREATE TABLE users (id TEXT PRIMARY KEY, password TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE sessions (id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE patients (
  id TEXT PRIMARY KEY, firstName TEXT NOT NULL, lastName TEXT NOT NULL, birthDate TEXT, sex TEXT, taxCode TEXT,
  phone TEXT, email TEXT, address TEXT, city TEXT, postalCode TEXT, province TEXT, notes TEXT,
  status TEXT NOT NULL CHECK(status IN ('active','archived')), fictional INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE INDEX patient_names ON patients(lastName COLLATE NOCASE,firstName COLLATE NOCASE);
CREATE INDEX patient_tax_code ON patients(taxCode);
CREATE TABLE patient_notes (
  id TEXT PRIMARY KEY, patientId TEXT NOT NULL REFERENCES patients(id), userId TEXT NOT NULL REFERENCES users(id),
  author TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL
);
CREATE INDEX notes_patient ON patient_notes(patientId,created);
CREATE TABLE appointment_types (id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE appointments (
  id TEXT PRIMARY KEY, patientId TEXT NOT NULL REFERENCES patients(id), typeId TEXT NOT NULL REFERENCES appointment_types(id),
  start TEXT NOT NULL, end TEXT NOT NULL CHECK(end > start), status TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL, updated TEXT NOT NULL, deleted TEXT
);
CREATE INDEX appointment_schedule ON appointments(start,end) WHERE deleted IS NULL;
CREATE INDEX appointment_patient ON appointments(patientId,start);
CREATE TABLE odontograms (id TEXT PRIMARY KEY, patientId TEXT NOT NULL UNIQUE REFERENCES patients(id), created TEXT NOT NULL);
CREATE TABLE odontogram_versions (
  id TEXT PRIMARY KEY, odontogramId TEXT NOT NULL REFERENCES odontograms(id), number INTEGER NOT NULL,
  userId TEXT NOT NULL REFERENCES users(id), author TEXT NOT NULL, created TEXT NOT NULL,
  UNIQUE(odontogramId,number)
);
CREATE TABLE teeth (id TEXT PRIMARY KEY, versionId TEXT NOT NULL REFERENCES odontogram_versions(id), fdi INTEGER NOT NULL, UNIQUE(versionId,fdi));
CREATE TABLE tooth_conditions (
  id TEXT PRIMARY KEY, toothId TEXT NOT NULL REFERENCES teeth(id), condition TEXT NOT NULL,
  phase TEXT NOT NULL, notes TEXT NOT NULL, observed TEXT NOT NULL
);
CREATE INDEX conditions_tooth ON tooth_conditions(toothId);
CREATE TABLE tooth_condition_surfaces (
  conditionId TEXT NOT NULL REFERENCES tooth_conditions(id), surface TEXT NOT NULL,
  PRIMARY KEY(conditionId,surface)
);
CREATE TABLE audit_logs (id TEXT PRIMARY KEY, userId TEXT REFERENCES users(id), action TEXT NOT NULL, subject TEXT, created TEXT NOT NULL);
CREATE INDEX audit_date ON audit_logs(created);
CREATE TABLE app_settings (id TEXT PRIMARY KEY, value TEXT NOT NULL);

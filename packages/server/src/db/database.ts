import { DatabaseSync } from 'node:sqlite';

export function openDatabase(dbPath: string): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  migrateDatabase(db);
  return db;
}

export function migrateDatabase(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      repo_path TEXT NOT NULL DEFAULT '',
      default_branch TEXT NOT NULL DEFAULT 'main',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS features (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      feature_key TEXT NOT NULL,
      parent_id INTEGER REFERENCES features(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(project_id, feature_key)
    );

    CREATE TABLE IF NOT EXISTS release_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      version_name TEXT NOT NULL,
      parent_version_id INTEGER REFERENCES release_versions(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'testing',
      git_branch TEXT NOT NULL DEFAULT 'main',
      release_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(project_id, version_name)
    );

    CREATE TABLE IF NOT EXISTS test_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      feature_id INTEGER NOT NULL REFERENCES features(id) ON DELETE CASCADE,
      case_key TEXT NOT NULL,
      current_version_no INTEGER NOT NULL DEFAULT 1,
      case_type TEXT NOT NULL DEFAULT 'e2e',
      priority TEXT NOT NULL DEFAULT 'P1',
      automation_ref TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'ai_generated',
      review_status TEXT NOT NULL DEFAULT 'pending',
      is_stale INTEGER NOT NULL DEFAULT 0,
      stale_reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, case_key)
    );

    CREATE TABLE IF NOT EXISTS test_case_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL,
      title TEXT NOT NULL,
      preconditions TEXT NOT NULL DEFAULT '',
      steps_json TEXT NOT NULL DEFAULT '[]',
      expected_result TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      change_note TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'ai-agent',
      created_at TEXT NOT NULL,
      UNIQUE(case_id, version_no)
    );

    CREATE TABLE IF NOT EXISTS version_case_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      release_version_id INTEGER NOT NULL REFERENCES release_versions(id) ON DELETE CASCADE,
      case_id INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
      case_version_id INTEGER NOT NULL REFERENCES test_case_versions(id) ON DELETE CASCADE,
      scope_role TEXT NOT NULL DEFAULT 'regression',
      updated_at TEXT NOT NULL,
      UNIQUE(release_version_id, case_id)
    );

    CREATE TABLE IF NOT EXISTS test_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      release_version_id INTEGER NOT NULL REFERENCES release_versions(id) ON DELETE CASCADE,
      round_no INTEGER NOT NULL DEFAULT 1,
      run_type TEXT NOT NULL DEFAULT 'full',
      git_branch TEXT NOT NULL DEFAULT '',
      git_commit TEXT NOT NULL DEFAULT '',
      trigger_source TEXT NOT NULL DEFAULT 'cli',
      framework TEXT NOT NULL DEFAULT 'generic',
      status TEXT NOT NULL DEFAULT 'completed',
      summary_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS test_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      case_id INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
      case_version_id INTEGER NOT NULL REFERENCES test_case_versions(id) ON DELETE CASCADE,
      external_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      error_signature TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      stack_trace TEXT NOT NULL DEFAULT '',
      assertion_diff_json TEXT,
      console_logs_json TEXT NOT NULL DEFAULT '[]',
      network_errors_json TEXT NOT NULL DEFAULT '[]',
      triage_status TEXT NOT NULL DEFAULT 'untriaged',
      triage_note TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS evidence_artifacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      result_id INTEGER NOT NULL REFERENCES test_results(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      step_index INTEGER,
      file_path TEXT NOT NULL,
      url TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'image/png',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      meta_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS fix_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      release_version_id INTEGER NOT NULL REFERENCES release_versions(id) ON DELETE CASCADE,
      case_id INTEGER REFERENCES test_cases(id) ON DELETE SET NULL,
      error_signature TEXT NOT NULL DEFAULT '',
      from_run_id INTEGER REFERENCES test_runs(id) ON DELETE SET NULL,
      to_run_id INTEGER REFERENCES test_runs(id) ON DELETE SET NULL,
      commit_sha TEXT NOT NULL DEFAULT '',
      agent_name TEXT NOT NULL DEFAULT 'local-ai-agent',
      summary TEXT NOT NULL,
      outcome TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quality_gates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL DEFAULT 'Default Release Gate',
      rules_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS review_policies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
      policy_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS methodology_policies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
      policy_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS version_lifecycle_stages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      release_version_id INTEGER NOT NULL REFERENCES release_versions(id) ON DELETE CASCADE,
      stage_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'not_started',
      summary TEXT NOT NULL DEFAULT '',
      doc_ref TEXT NOT NULL DEFAULT '',
      checklist_json TEXT NOT NULL DEFAULT '[]',
      updated_by TEXT NOT NULL DEFAULT 'system',
      updated_at TEXT NOT NULL,
      UNIQUE(release_version_id, stage_id)
    );

    CREATE TABLE IF NOT EXISTS dev_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      release_version_id INTEGER NOT NULL REFERENCES release_versions(id) ON DELETE CASCADE,
      feature_id INTEGER REFERENCES features(id) ON DELETE SET NULL,
      task_key TEXT NOT NULL,
      stage_id TEXT NOT NULL DEFAULT 'coding',
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      acceptance_criteria TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo',
      priority TEXT NOT NULL DEFAULT 'P1',
      owner_type TEXT NOT NULL DEFAULT 'ai',
      owner_name TEXT NOT NULL DEFAULT 'coding-agent',
      commit_sha TEXT NOT NULL DEFAULT '',
      linked_files_json TEXT NOT NULL DEFAULT '[]',
      blocker_reason TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(release_version_id, task_key)
    );

    CREATE TABLE IF NOT EXISTS project_decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      release_version_id INTEGER NOT NULL REFERENCES release_versions(id) ON DELETE CASCADE,
      feature_id INTEGER REFERENCES features(id) ON DELETE SET NULL,
      decision_key TEXT NOT NULL,
      stage_id TEXT NOT NULL DEFAULT 'design',
      category TEXT NOT NULL DEFAULT 'requirement',
      title TEXT NOT NULL,
      context TEXT NOT NULL DEFAULT '',
      options_json TEXT NOT NULL DEFAULT '[]',
      recommendation TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      resolution TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'ai-agent',
      decided_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      decided_at TEXT,
      UNIQUE(release_version_id, decision_key)
    );

    CREATE TABLE IF NOT EXISTS lifecycle_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      release_version_id INTEGER NOT NULL REFERENCES release_versions(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL DEFAULT 'note',
      stage_id TEXT NOT NULL DEFAULT 'coding',
      actor TEXT NOT NULL DEFAULT 'human',
      title TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lifecycle_step_evidences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      release_version_id INTEGER NOT NULL REFERENCES release_versions(id) ON DELETE CASCADE,
      entity_type TEXT NOT NULL,
      entity_key TEXT NOT NULL,
      step_index INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'passed',
      log_text TEXT NOT NULL DEFAULT '',
      screenshot_path TEXT NOT NULL DEFAULT '',
      screenshot_url TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT 'image/png',
      actor TEXT NOT NULL DEFAULT 'ai-agent',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_environments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      env_key TEXT NOT NULL,
      label TEXT NOT NULL,
      base_url TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'sky',
      env_vars_json TEXT NOT NULL DEFAULT '{}',
      description TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 10,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, env_key)
    );

    CREATE TABLE IF NOT EXISTS test_runner_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      runner_key TEXT NOT NULL,
      name TEXT NOT NULL,
      command TEXT NOT NULL,
      rerun_command TEXT NOT NULL DEFAULT '',
      cwd TEXT NOT NULL DEFAULT '',
      framework TEXT NOT NULL DEFAULT 'auto',
      report_path TEXT NOT NULL DEFAULT '',
      default_env TEXT NOT NULL DEFAULT 'local',
      default_run_type TEXT NOT NULL DEFAULT 'full',
      timeout_sec INTEGER NOT NULL DEFAULT 300,
      schedule_enabled INTEGER NOT NULL DEFAULT 0,
      schedule_spec TEXT NOT NULL DEFAULT '',
      last_triggered_at TEXT,
      next_run_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, runner_key)
    );

    CREATE TABLE IF NOT EXISTS runner_executions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      release_version_id INTEGER REFERENCES release_versions(id) ON DELETE SET NULL,
      version_name TEXT NOT NULL DEFAULT '',
      runner_id INTEGER REFERENCES test_runner_profiles(id) ON DELETE SET NULL,
      runner_key TEXT NOT NULL DEFAULT '',
      runner_name TEXT NOT NULL DEFAULT '',
      environment TEXT NOT NULL DEFAULT 'local',
      run_type TEXT NOT NULL DEFAULT 'full',
      trigger_source TEXT NOT NULL DEFAULT 'ui',
      command TEXT NOT NULL,
      cwd TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'running',
      exit_code INTEGER,
      ingested_run_id INTEGER REFERENCES test_runs(id) ON DELETE SET NULL,
      ingested_count INTEGER NOT NULL DEFAULT 0,
      log_text TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_cases_project ON test_cases(project_id);
    CREATE INDEX IF NOT EXISTS idx_case_versions_case ON test_case_versions(case_id);
    CREATE INDEX IF NOT EXISTS idx_plans_version ON version_case_plans(release_version_id);
    CREATE INDEX IF NOT EXISTS idx_runs_project_ver ON test_runs(project_id, release_version_id);
    CREATE INDEX IF NOT EXISTS idx_results_run ON test_results(run_id);
    CREATE INDEX IF NOT EXISTS idx_results_case ON test_results(case_id);
    CREATE INDEX IF NOT EXISTS idx_results_sig ON test_results(error_signature);
    CREATE INDEX IF NOT EXISTS idx_artifacts_result ON evidence_artifacts(result_id);
    CREATE INDEX IF NOT EXISTS idx_lifecycle_stages_ver ON version_lifecycle_stages(release_version_id);
    CREATE INDEX IF NOT EXISTS idx_dev_tasks_ver ON dev_tasks(release_version_id);
    CREATE INDEX IF NOT EXISTS idx_decisions_ver ON project_decisions(release_version_id);
    CREATE INDEX IF NOT EXISTS idx_events_ver ON lifecycle_events(release_version_id);
    CREATE INDEX IF NOT EXISTS idx_step_evidences_entity ON lifecycle_step_evidences(release_version_id, entity_type, entity_key);
    CREATE INDEX IF NOT EXISTS idx_envs_project ON project_environments(project_id);
    CREATE INDEX IF NOT EXISTS idx_runners_project ON test_runner_profiles(project_id);
    CREATE INDEX IF NOT EXISTS idx_runner_execs_project ON runner_executions(project_id, started_at DESC);
  `);

  // Idempotent column migrations for existing local SQLite databases
  const cols = db.prepare('PRAGMA table_info(test_cases)').all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => String(c.name)));
  if (!colNames.has('quality_score')) {
    db.exec('ALTER TABLE test_cases ADD COLUMN quality_score INTEGER NOT NULL DEFAULT 100');
  }
  if (!colNames.has('quality_flags_json')) {
    db.exec("ALTER TABLE test_cases ADD COLUMN quality_flags_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!colNames.has('reviewed_by')) {
    db.exec("ALTER TABLE test_cases ADD COLUMN reviewed_by TEXT NOT NULL DEFAULT ''");
  }
  if (!colNames.has('review_note')) {
    db.exec("ALTER TABLE test_cases ADD COLUMN review_note TEXT NOT NULL DEFAULT ''");
  }
  if (!colNames.has('reviewed_at')) {
    db.exec('ALTER TABLE test_cases ADD COLUMN reviewed_at TEXT');
  }
  if (!colNames.has('design_method')) {
    db.exec("ALTER TABLE test_cases ADD COLUMN design_method TEXT NOT NULL DEFAULT 'unspecified'");
  }
  if (!colNames.has('requirement_ref')) {
    db.exec("ALTER TABLE test_cases ADD COLUMN requirement_ref TEXT NOT NULL DEFAULT ''");
  }

  const runCols = db.prepare('PRAGMA table_info(test_runs)').all() as Array<{ name: string }>;
  const runColNames = new Set(runCols.map((c) => String(c.name)));
  if (!runColNames.has('environment')) {
    db.exec("ALTER TABLE test_runs ADD COLUMN environment TEXT NOT NULL DEFAULT 'local'");
  }
}

import type { MigrationDefinition } from '@/types/db'

export const initialSchemaMigration: MigrationDefinition = {
  id: '001_initial_schema',
  name: 'Esquema relacional completo de Todo Kanban',
  statements: [
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      id VARCHAR(120) NOT NULL,
      name VARCHAR(255) NOT NULL,
      applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS users (
      id CHAR(36) NOT NULL,
      email VARCHAR(255) NOT NULL,
      username VARCHAR(80) NOT NULL,
      password_hash VARCHAR(255) NULL,
      google_id VARCHAR(255) NULL,
      full_name VARCHAR(160) NOT NULL,
      avatar_url VARCHAR(500) NULL,
      bio TEXT NULL,
      timezone VARCHAR(80) NOT NULL DEFAULT 'UTC',
      language VARCHAR(16) NOT NULL DEFAULT 'es',
      role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      theme ENUM('light', 'dark', 'system') NOT NULL DEFAULT 'system',
      card_density ENUM('comfortable', 'compact') NOT NULL DEFAULT 'comfortable',
      text_size ENUM('sm', 'md', 'lg') NOT NULL DEFAULT 'md',
      reduce_motion TINYINT(1) NOT NULL DEFAULT 0,
      keyboard_shortcuts_enabled TINYINT(1) NOT NULL DEFAULT 1,
      onboarding_completed TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_users_email (email),
      UNIQUE KEY uq_users_username (username),
      UNIQUE KEY uq_users_google_id (google_id),
      KEY idx_users_role_active (role, is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS user_sessions (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      token_hash VARCHAR(255) NOT NULL,
      device_label VARCHAR(120) NULL,
      user_agent VARCHAR(500) NULL,
      ip_address VARCHAR(64) NULL,
      expires_at DATETIME(3) NOT NULL,
      revoked_at DATETIME(3) NULL,
      last_seen_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_user_sessions_token_hash (token_hash),
      KEY idx_user_sessions_user_active (user_id, revoked_at, expires_at),
      CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      token_hash VARCHAR(255) NOT NULL,
      expires_at DATETIME(3) NOT NULL,
      used_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_password_reset_token_hash (token_hash),
      KEY idx_password_reset_user_expires (user_id, expires_at),
      CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS workspaces (
      id CHAR(36) NOT NULL,
      name VARCHAR(160) NOT NULL,
      slug VARCHAR(160) NOT NULL,
      description TEXT NULL,
      visibility ENUM('private', 'public') NOT NULL DEFAULT 'private',
      who_can_create_boards ENUM('any_member', 'admins_only') NOT NULL DEFAULT 'any_member',
      plan_tier ENUM('free', 'standard', 'premium', 'enterprise') NOT NULL DEFAULT 'free',
      previous_plan_tier ENUM('free', 'standard', 'premium', 'enterprise') NULL,
      owner_id CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_workspaces_slug (slug),
      KEY idx_workspaces_owner (owner_id),
      KEY idx_workspaces_plan (plan_tier),
      CONSTRAINT fk_workspaces_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS workspace_members (
      workspace_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      role ENUM('owner', 'admin', 'member', 'guest') NOT NULL DEFAULT 'member',
      joined_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (workspace_id, user_id),
      KEY idx_workspace_members_user (user_id, role),
      CONSTRAINT fk_workspace_members_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
      CONSTRAINT fk_workspace_members_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS workspace_invitations (
      id CHAR(36) NOT NULL,
      workspace_id CHAR(36) NOT NULL,
      email VARCHAR(255) NOT NULL,
      token_hash VARCHAR(255) NOT NULL,
      role ENUM('admin', 'member', 'guest') NOT NULL DEFAULT 'member',
      invited_by CHAR(36) NOT NULL,
      expires_at DATETIME(3) NOT NULL,
      accepted_at DATETIME(3) NULL,
      revoked_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_workspace_invitations_token (token_hash),
      KEY idx_workspace_invitations_ws_email (workspace_id, email),
      CONSTRAINT fk_workspace_invitations_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
      CONSTRAINT fk_workspace_invitations_inviter FOREIGN KEY (invited_by) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS board_collections (
      id CHAR(36) NOT NULL,
      workspace_id CHAR(36) NOT NULL,
      name VARCHAR(120) NOT NULL,
      color VARCHAR(32) NOT NULL DEFAULT 'blue',
      created_by CHAR(36) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_board_collections_ws_name (workspace_id, name),
      CONSTRAINT fk_board_collections_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
      CONSTRAINT fk_board_collections_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS boards (
      id CHAR(36) NOT NULL,
      workspace_id CHAR(36) NOT NULL,
      collection_id CHAR(36) NULL,
      title VARCHAR(180) NOT NULL,
      description TEXT NULL,
      visibility ENUM('private', 'workspace', 'public') NOT NULL DEFAULT 'workspace',
      public_share_token VARCHAR(120) NULL,
      background_type ENUM('solid', 'gradient', 'pattern', 'image') NOT NULL DEFAULT 'gradient',
      background_value VARCHAR(500) NOT NULL DEFAULT 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0284c7 100%)',
      is_closed TINYINT(1) NOT NULL DEFAULT 0,
      closed_at DATETIME(3) NULL,
      is_template TINYINT(1) NOT NULL DEFAULT 0,
      template_category VARCHAR(64) NULL,
      template_visibility ENUM('private', 'workspace', 'public') NULL,
      allow_comments_scope ENUM('disabled', 'members', 'workspace', 'observers') NOT NULL DEFAULT 'members',
      allow_members_scope ENUM('admins_only', 'all_members') NOT NULL DEFAULT 'all_members',
      allow_invitations_scope ENUM('admins_only', 'all_members') NOT NULL DEFAULT 'admins_only',
      show_card_covers TINYINT(1) NOT NULL DEFAULT 1,
      voting_enabled TINYINT(1) NOT NULL DEFAULT 0,
      created_by CHAR(36) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_boards_public_share_token (public_share_token),
      KEY idx_boards_workspace_closed (workspace_id, is_closed, updated_at),
      KEY idx_boards_template (is_template, template_category, template_visibility),
      KEY idx_boards_collection (collection_id),
      CONSTRAINT fk_boards_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
      CONSTRAINT fk_boards_collection FOREIGN KEY (collection_id) REFERENCES board_collections (id) ON DELETE SET NULL,
      CONSTRAINT fk_boards_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS board_members (
      board_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      role ENUM('admin', 'member', 'observer') NOT NULL DEFAULT 'member',
      joined_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (board_id, user_id),
      KEY idx_board_members_user (user_id, role),
      CONSTRAINT fk_board_members_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE,
      CONSTRAINT fk_board_members_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS board_stars (
      user_id CHAR(36) NOT NULL,
      board_id CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (user_id, board_id),
      KEY idx_board_stars_board (board_id),
      CONSTRAINT fk_board_stars_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      CONSTRAINT fk_board_stars_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS lists (
      id CHAR(36) NOT NULL,
      board_id CHAR(36) NOT NULL,
      title VARCHAR(180) NOT NULL,
      position DOUBLE NOT NULL DEFAULT 1000,
      color_key VARCHAR(32) NOT NULL DEFAULT 'default',
      wip_limit INT UNSIGNED NULL,
      is_archived TINYINT(1) NOT NULL DEFAULT 0,
      archived_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_lists_board_order (board_id, is_archived, position),
      CONSTRAINT fk_lists_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS cards (
      id CHAR(36) NOT NULL,
      board_id CHAR(36) NOT NULL,
      list_id CHAR(36) NOT NULL,
      title VARCHAR(255) NOT NULL,
      description LONGTEXT NULL,
      position DOUBLE NOT NULL DEFAULT 1000,
      card_type ENUM('standard', 'link', 'template') NOT NULL DEFAULT 'standard',
      link_url VARCHAR(1000) NULL,
      is_separator TINYINT(1) NOT NULL DEFAULT 0,
      is_done TINYINT(1) NOT NULL DEFAULT 0,
      done_at DATETIME(3) NULL,
      start_date DATETIME(3) NULL,
      due_date DATETIME(3) NULL,
      due_reminder_minutes INT UNSIGNED NULL,
      cover_type ENUM('none', 'color', 'attachment') NOT NULL DEFAULT 'none',
      cover_value VARCHAR(500) NULL,
      cover_size ENUM('header', 'full') NOT NULL DEFAULT 'header',
      location_name VARCHAR(255) NULL,
      location_lat DECIMAL(10, 7) NULL,
      location_lng DECIMAL(10, 7) NULL,
      is_archived TINYINT(1) NOT NULL DEFAULT 0,
      archived_at DATETIME(3) NULL,
      version INT UNSIGNED NOT NULL DEFAULT 1,
      created_by CHAR(36) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_cards_list_order (list_id, is_archived, position),
      KEY idx_cards_board_due (board_id, is_archived, due_date),
      KEY idx_cards_board_done (board_id, is_done, is_archived),
      KEY idx_cards_location (board_id, location_lat, location_lng),
      CONSTRAINT fk_cards_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE,
      CONSTRAINT fk_cards_list FOREIGN KEY (list_id) REFERENCES lists (id) ON DELETE CASCADE,
      CONSTRAINT fk_cards_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS card_mirrors (
      id CHAR(36) NOT NULL,
      source_card_id CHAR(36) NOT NULL,
      target_board_id CHAR(36) NOT NULL,
      target_list_id CHAR(36) NOT NULL,
      position DOUBLE NOT NULL DEFAULT 1000,
      created_by CHAR(36) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_card_mirrors_source_list (source_card_id, target_list_id),
      KEY idx_card_mirrors_target_board (target_board_id, target_list_id, position),
      CONSTRAINT fk_card_mirrors_source FOREIGN KEY (source_card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_card_mirrors_board FOREIGN KEY (target_board_id) REFERENCES boards (id) ON DELETE CASCADE,
      CONSTRAINT fk_card_mirrors_list FOREIGN KEY (target_list_id) REFERENCES lists (id) ON DELETE CASCADE,
      CONSTRAINT fk_card_mirrors_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS labels (
      id CHAR(36) NOT NULL,
      board_id CHAR(36) NOT NULL,
      name VARCHAR(80) NOT NULL DEFAULT '',
      color_key VARCHAR(32) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_labels_board (board_id),
      CONSTRAINT fk_labels_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS card_labels (
      card_id CHAR(36) NOT NULL,
      label_id CHAR(36) NOT NULL,
      PRIMARY KEY (card_id, label_id),
      KEY idx_card_labels_label (label_id),
      CONSTRAINT fk_card_labels_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_card_labels_label FOREIGN KEY (label_id) REFERENCES labels (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS card_members (
      card_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      assigned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (card_id, user_id),
      KEY idx_card_members_user (user_id),
      CONSTRAINT fk_card_members_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_card_members_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS checklists (
      id CHAR(36) NOT NULL,
      card_id CHAR(36) NOT NULL,
      title VARCHAR(180) NOT NULL,
      position DOUBLE NOT NULL DEFAULT 1000,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_checklists_card_order (card_id, position),
      CONSTRAINT fk_checklists_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS checklist_items (
      id CHAR(36) NOT NULL,
      checklist_id CHAR(36) NOT NULL,
      title VARCHAR(255) NOT NULL,
      is_completed TINYINT(1) NOT NULL DEFAULT 0,
      position DOUBLE NOT NULL DEFAULT 1000,
      assignee_id CHAR(36) NULL,
      due_date DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_checklist_items_order (checklist_id, position),
      KEY idx_checklist_items_assignee (assignee_id, due_date),
      CONSTRAINT fk_checklist_items_checklist FOREIGN KEY (checklist_id) REFERENCES checklists (id) ON DELETE CASCADE,
      CONSTRAINT fk_checklist_items_assignee FOREIGN KEY (assignee_id) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS attachments (
      id CHAR(36) NOT NULL,
      card_id CHAR(36) NOT NULL,
      uploaded_by CHAR(36) NULL,
      file_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(160) NOT NULL,
      size_bytes BIGINT UNSIGNED NOT NULL,
      storage_path VARCHAR(500) NOT NULL,
      is_cover TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_attachments_card (card_id, created_at),
      CONSTRAINT fk_attachments_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_attachments_uploader FOREIGN KEY (uploaded_by) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS comments (
      id CHAR(36) NOT NULL,
      card_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      body TEXT NOT NULL,
      edited_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_comments_card_created (card_id, created_at),
      CONSTRAINT fk_comments_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_comments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS comment_reactions (
      id CHAR(36) NOT NULL,
      comment_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      emoji VARCHAR(32) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_comment_reactions_unique (comment_id, user_id, emoji),
      CONSTRAINT fk_comment_reactions_comment FOREIGN KEY (comment_id) REFERENCES comments (id) ON DELETE CASCADE,
      CONSTRAINT fk_comment_reactions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS card_votes (
      card_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (card_id, user_id),
      KEY idx_card_votes_user (user_id),
      CONSTRAINT fk_card_votes_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_card_votes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS custom_field_definitions (
      id CHAR(36) NOT NULL,
      board_id CHAR(36) NOT NULL,
      name VARCHAR(120) NOT NULL,
      field_type ENUM('text', 'number', 'date', 'checkbox', 'dropdown') NOT NULL,
      options_json JSON NULL,
      show_on_front TINYINT(1) NOT NULL DEFAULT 1,
      position DOUBLE NOT NULL DEFAULT 1000,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_custom_fields_board_order (board_id, position),
      CONSTRAINT fk_custom_fields_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS custom_field_values (
      card_id CHAR(36) NOT NULL,
      field_id CHAR(36) NOT NULL,
      value_text VARCHAR(1000) NULL,
      value_number DECIMAL(18, 4) NULL,
      value_date DATETIME(3) NULL,
      value_boolean TINYINT(1) NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (card_id, field_id),
      KEY idx_custom_field_values_field (field_id),
      CONSTRAINT fk_custom_field_values_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_custom_field_values_field FOREIGN KEY (field_id) REFERENCES custom_field_definitions (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS stickers (
      id VARCHAR(64) NOT NULL,
      workspace_id CHAR(36) NULL,
      user_id CHAR(36) NULL,
      name VARCHAR(120) NOT NULL,
      category VARCHAR(64) NOT NULL DEFAULT 'general',
      asset_url TEXT NOT NULL,
      is_animated TINYINT(1) NOT NULL DEFAULT 0,
      is_system TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_stickers_scope (is_system, workspace_id, user_id),
      CONSTRAINT fk_stickers_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
      CONSTRAINT fk_stickers_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS card_stickers (
      id CHAR(36) NOT NULL,
      card_id CHAR(36) NOT NULL,
      sticker_id VARCHAR(64) NOT NULL,
      pos_x DECIMAL(6, 2) NOT NULL DEFAULT 50.00,
      pos_y DECIMAL(6, 2) NOT NULL DEFAULT 50.00,
      rotation DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
      z_index INT NOT NULL DEFAULT 1,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_card_stickers_card (card_id, z_index),
      CONSTRAINT fk_card_stickers_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_card_stickers_sticker FOREIGN KEY (sticker_id) REFERENCES stickers (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS automation_rules (
      id CHAR(36) NOT NULL,
      board_id CHAR(36) NOT NULL,
      name VARCHAR(180) NOT NULL,
      trigger_type VARCHAR(80) NOT NULL,
      trigger_config_json JSON NOT NULL,
      conditions_json JSON NULL,
      actions_json JSON NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      is_paused_by_quota TINYINT(1) NOT NULL DEFAULT 0,
      created_by CHAR(36) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_automation_rules_board_active (board_id, is_active, trigger_type),
      CONSTRAINT fk_automation_rules_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE,
      CONSTRAINT fk_automation_rules_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS automation_runs (
      id CHAR(36) NOT NULL,
      rule_id CHAR(36) NOT NULL,
      workspace_id CHAR(36) NOT NULL,
      board_id CHAR(36) NOT NULL,
      card_id CHAR(36) NULL,
      status ENUM('success', 'skipped', 'failed', 'quota_blocked') NOT NULL,
      details_json JSON NULL,
      executed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_automation_runs_ws_month (workspace_id, executed_at),
      KEY idx_automation_runs_rule (rule_id, executed_at),
      CONSTRAINT fk_automation_runs_rule FOREIGN KEY (rule_id) REFERENCES automation_rules (id) ON DELETE CASCADE,
      CONSTRAINT fk_automation_runs_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
      CONSTRAINT fk_automation_runs_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE,
      CONSTRAINT fk_automation_runs_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS inbox_items (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      due_date DATETIME(3) NULL,
      is_done TINYINT(1) NOT NULL DEFAULT 0,
      position DOUBLE NOT NULL DEFAULT 1000,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_inbox_items_user_order (user_id, is_done, position),
      CONSTRAINT fk_inbox_items_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS planner_focus_blocks (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      title VARCHAR(180) NOT NULL,
      start_at DATETIME(3) NOT NULL,
      end_at DATETIME(3) NOT NULL,
      notes TEXT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_planner_blocks_user_range (user_id, start_at, end_at),
      CONSTRAINT fk_planner_blocks_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS planner_block_cards (
      id CHAR(36) NOT NULL,
      block_id CHAR(36) NOT NULL,
      card_id CHAR(36) NULL,
      inbox_item_id CHAR(36) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_planner_block_cards_block (block_id),
      KEY idx_planner_block_cards_card (card_id),
      KEY idx_planner_block_cards_inbox (inbox_item_id),
      CONSTRAINT fk_planner_block_cards_block FOREIGN KEY (block_id) REFERENCES planner_focus_blocks (id) ON DELETE CASCADE,
      CONSTRAINT fk_planner_block_cards_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE CASCADE,
      CONSTRAINT fk_planner_block_cards_inbox FOREIGN KEY (inbox_item_id) REFERENCES inbox_items (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS watchers (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      entity_type ENUM('board', 'list', 'card') NOT NULL,
      entity_id CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_watchers_user_entity (user_id, entity_type, entity_id),
      KEY idx_watchers_entity (entity_type, entity_id),
      CONSTRAINT fk_watchers_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS muted_entities (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      entity_type ENUM('board', 'card') NOT NULL,
      entity_id CHAR(36) NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_muted_entities_user_entity (user_id, entity_type, entity_id),
      CONSTRAINT fk_muted_entities_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS notifications (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      actor_id CHAR(36) NULL,
      event_type VARCHAR(80) NOT NULL,
      entity_type VARCHAR(40) NOT NULL,
      entity_id CHAR(36) NOT NULL,
      title VARCHAR(255) NOT NULL,
      body TEXT NULL,
      link_path VARCHAR(500) NULL,
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      read_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_notifications_user_read (user_id, is_read, created_at),
      CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      CONSTRAINT fk_notifications_actor FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id CHAR(36) NOT NULL,
      event_type VARCHAR(80) NOT NULL,
      in_app_enabled TINYINT(1) NOT NULL DEFAULT 1,
      desktop_enabled TINYINT(1) NOT NULL DEFAULT 0,
      email_frequency ENUM('instant', 'hourly', 'daily', 'never') NOT NULL DEFAULT 'daily',
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (user_id, event_type),
      CONSTRAINT fk_notification_preferences_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS activity_logs (
      id CHAR(36) NOT NULL,
      workspace_id CHAR(36) NOT NULL,
      board_id CHAR(36) NULL,
      card_id CHAR(36) NULL,
      actor_id CHAR(36) NULL,
      action_type VARCHAR(80) NOT NULL,
      summary VARCHAR(500) NOT NULL,
      metadata_json JSON NULL,
      undo_payload_json JSON NULL,
      undone_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_activity_logs_board_created (board_id, created_at),
      KEY idx_activity_logs_card_created (card_id, created_at),
      KEY idx_activity_logs_workspace_created (workspace_id, created_at),
      CONSTRAINT fk_activity_logs_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
      CONSTRAINT fk_activity_logs_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE SET NULL,
      CONSTRAINT fk_activity_logs_card FOREIGN KEY (card_id) REFERENCES cards (id) ON DELETE SET NULL,
      CONSTRAINT fk_activity_logs_actor FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS saved_searches (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      name VARCHAR(120) NOT NULL,
      query_json JSON NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_saved_searches_user (user_id, created_at),
      CONSTRAINT fk_saved_searches_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id CHAR(36) NOT NULL,
      admin_user_id CHAR(36) NULL,
      action_type VARCHAR(80) NOT NULL,
      target_type VARCHAR(60) NOT NULL,
      target_id VARCHAR(120) NOT NULL,
      details_json JSON NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_admin_audit_logs_created (created_at),
      KEY idx_admin_audit_logs_admin (admin_user_id, created_at),
      CONSTRAINT fk_admin_audit_logs_admin FOREIGN KEY (admin_user_id) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS changelog_entries (
      id CHAR(36) NOT NULL,
      version_tag VARCHAR(40) NOT NULL,
      title_es VARCHAR(200) NOT NULL,
      title_en VARCHAR(200) NOT NULL,
      summary_es TEXT NOT NULL,
      summary_en TEXT NOT NULL,
      published_at DATETIME(3) NOT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY uq_changelog_version_tag (version_tag),
      KEY idx_changelog_published (published_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS outbound_emails (
      id CHAR(36) NOT NULL,
      recipient_email VARCHAR(255) NOT NULL,
      subject VARCHAR(255) NOT NULL,
      html_body LONGTEXT NOT NULL,
      text_body LONGTEXT NOT NULL,
      status ENUM('queued', 'sent', 'dev_captured', 'failed') NOT NULL DEFAULT 'dev_captured',
      sent_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_outbound_emails_recipient (recipient_email, created_at),
      KEY idx_outbound_emails_status (status, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ]
}

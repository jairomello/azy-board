export type McpPolicy = { globalGroup: 'TEAM_MEMBER' | 'MANAGER' | 'ADMIN' | 'ROOT'; localRole?: 'VIEWER' | 'MEMBER' | 'ADMIN' }

const read: McpPolicy = { globalGroup: 'TEAM_MEMBER', localRole: 'VIEWER' }
const write: McpPolicy = { globalGroup: 'TEAM_MEMBER', localRole: 'MEMBER' }
const admin: McpPolicy = { globalGroup: 'MANAGER', localRole: 'ADMIN' }

export const MCP_TOOL_POLICIES: Readonly<Record<string, McpPolicy>> = {
  list_projects: { globalGroup: 'TEAM_MEMBER' },
  list_my_notifications: read, get_my_notification: read, get_my_notification_preferences: read,
  preview_my_notification_preferences: read, update_my_notification_preferences: write, create_project: { globalGroup: 'MANAGER' }, create_project_structure: { globalGroup: 'MANAGER' },
  get_project: read, get_board: read, get_tree: read, get_shadow_markdown: read,
  get_screen_overview: read, get_dashboard_metrics: read, query_planning_gaps: read,
  prepare_structure_duplication: read,
  prepare_sprint_transition: admin,
  list_tasks: read, list_modules: read, get_current_sprint: read, list_columns: read,
  list_sprints: read, list_tags: read, list_versions: read, list_members: read,
  list_squads: read, list_item_logs: read, list_cost_centers: read, list_attachments: read, read_attachment: read,
  list_item_links: read,
  list_item_comments: read,
  list_comment_replies: read,
  create_item_comment: write,
  update_item_comment: write,
  delete_item_comment: write,
  like_item_comment: write,
  unlike_item_comment: write,
  list_item_dependencies: read,
  create_item_dependency: write, update_item_dependency: write, delete_item_dependency: write,
  list_checklists: read,
  claim_task: write, move_task: write, batch_move: write, complete_task: write, create_task: write,
  create_checklist: write, add_checklist_item: write, add_checklist_item_to_task: write, check_item: write, check_items: write, set_item_tokens: write, update_item: write,
  release_task: write, archive_item: write, unarchive_item: write, delete_item: write, set_item_tags: write,
  create_item_log: write, reorder_items: write, update_checklist: write,
  create_item_link: write, update_item_link: write, delete_item_link: write,
  delete_checklist: write, update_checklist_item: write, delete_checklist_item: write,
  update_item_log: write, batch: write, update_items: write, duplicate_structure: write,
  apply_sprint_transition: admin,
  update_project: admin, delete_project: admin, create_module: admin,
  create_column: admin, reorder_columns: admin, create_sprint: admin,
  activate_sprint: admin, close_sprint: admin, create_tag: admin, create_version: admin,
  update_sprint: admin, update_version: admin,
  update_module: admin, update_cost_center: admin, create_cost_center: admin,
  add_member: admin, update_member: admin, set_member_squad: admin, remove_member: admin, create_squad: admin, update_squad: admin,
  update_tag: write,
}

export function hasMcpPolicy(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(MCP_TOOL_POLICIES, name)
}

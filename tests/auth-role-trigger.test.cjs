const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const sql = readFileSync(path.join(__dirname, "..", "SQL", "0013_auth_user_role_trigger.sql"), "utf8");

function statement(pattern, message) {
  assert.match(sql, pattern, message);
}

test("role provisioning has an invite table and auth.users trigger", () => {
  statement(/create table if not exists public\.admin_role_invites/i);
  statement(/role public\.app_role not null/i);
  statement(/create trigger on_auth_user_created_provision_role\s+after insert on auth\.users/i);
  statement(/execute function public\.provision_invited_auth_user_role\(\)/i);
});

test("public signup without an invite receives no role", () => {
  statement(/where lower\(email\) = lower\(btrim\(new\.email\)\)[\s\S]*and consumed_at is null/i);
  statement(/if not found then\s+return new;/i);
});

test("expired invites are not eligible for provisioning", () => {
  statement(/expires_at timestamptz/i);
  statement(/\(expires_at is null or expires_at > now\(\)\)/i);
});

test("an invited email receives the exact invited role and is consumed", () => {
  statement(/values \(new\.id, generated_username, invite\.role\)/i);
  statement(/set consumed_at = now\(\)/i);
  statement(/and consumed_at is null;/i);
});

test("the trigger is safe against repeat execution and username collisions", () => {
  statement(/on conflict \(user_id\) do nothing/i);
  statement(/'admin-' \|\| left\(replace\(new\.id::text, '-', ''\), 12\)/i);
  statement(/for update;/i);
});

test("the function is security definer with a fixed search path", () => {
  statement(/language plpgsql\s+security definer\s+set search_path = public/i);
  statement(/revoke all on function public\.provision_invited_auth_user_role\(\) from public/i);
});

test("ordinary clients cannot self-assign or mutate invites", () => {
  statement(/alter table public\.admin_role_invites enable row level security/i);
  statement(/revoke all on table public\.admin_role_invites from anon, authenticated/i);
  assert.doesNotMatch(sql, /grant\s+(insert|update|delete|all)\s+on\s+table\s+public\.user_roles\s+to\s+(anon|authenticated)/i);
});

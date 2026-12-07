import { randomBytes } from 'crypto';
import { pool, Queryable } from '../config/database.js';

/**
 * Organizations are the tenant boundary used by the review platform
 * (database/migrations/001_review_platform.sql). The FastAPI service
 * resolves a caller's organization from `organization_members` on every
 * request, so a user with no membership cannot use the product at all.
 */

export type MembershipRole = 'applicant' | 'reviewer' | 'supervisor' | 'admin';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  created_at: Date;
}

/** URL-safe, unique-enough slug: slugified name plus a random suffix. */
export function makeSlug(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'org';
  return `${base}-${randomBytes(3).toString('hex')}`;
}

export async function createOrganization(
  name: string,
  db: Queryable = pool
): Promise<Organization> {
  const trimmed = name.trim().slice(0, 255);
  const result = await db.query(
    `INSERT INTO organizations (name, slug)
     VALUES ($1, $2)
     RETURNING id, name, slug, is_active, created_at`,
    [trimmed, makeSlug(trimmed)]
  );
  return result.rows[0];
}

export async function addMember(
  organizationId: string,
  userId: string,
  role: MembershipRole,
  db: Queryable = pool
): Promise<void> {
  await db.query(
    `INSERT INTO organization_members (organization_id, user_id, role)
     VALUES ($1, $2, $3)
     ON CONFLICT (organization_id, user_id) DO NOTHING`,
    [organizationId, userId, role]
  );
}

export async function findMembership(
  userId: string,
  db: Queryable = pool
): Promise<{ organization_id: string; organization_name: string; role: MembershipRole } | null> {
  const result = await db.query(
    `SELECT m.organization_id, o.name AS organization_name, m.role
     FROM organization_members m
     JOIN organizations o ON o.id = m.organization_id
     WHERE m.user_id = $1
     ORDER BY m.created_at
     LIMIT 1`,
    [userId]
  );
  return result.rows[0] || null;
}

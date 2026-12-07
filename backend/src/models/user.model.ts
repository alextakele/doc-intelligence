import { pool, query, Queryable } from '../config/database.js';
import { User, UserProfile, UserRole } from '../types/index.js';
import { hashPassword } from '../utils/hash.js';

/**
 * Create a new user.
 *
 * The live `users` table has no `full_name` column (database/schema.sql
 * declares one; the running database does not -- see REPOSITORY_AUDIT.md).
 * Names are stored on `user_profiles.first_name/last_name` instead, so this
 * insert deliberately writes only the columns that exist.
 */
export async function createUser(
  userData: {
    email: string;
    password: string;
    role: UserRole;
  },
  db: Queryable = pool
): Promise<User> {
  const passwordHash = await hashPassword(userData.password);

  const result = await db.query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, $3)
     RETURNING id, role, email, is_verified, is_active, mfa_enabled, created_at, updated_at`,
    [userData.email, passwordHash, userData.role]
  );

  return result.rows[0];
}

/**
 * Find user by email
 */
export async function findUserByEmail(email: string): Promise<User | null> {
  const result = await query(
    'SELECT * FROM users WHERE email = $1',
    [email]
  );
  
  return result.rows[0] || null;
}

/**
 * Find user by ID
 */
export async function findUserById(id: string): Promise<User | null> {
  const result = await query(
    'SELECT id, role, email, is_verified, is_active, mfa_enabled, last_login_at, created_at, updated_at FROM users WHERE id = $1',
    [id]
  );
  
  return result.rows[0] || null;
}

/**
 * Update user's last login
 */
export async function updateLastLogin(userId: string): Promise<void> {
  await query(
    'UPDATE users SET last_login_at = NOW() WHERE id = $1',
    [userId]
  );
}

/**
 * Update user verification status
 */
export async function verifyUser(userId: string): Promise<void> {
  await query(
    'UPDATE users SET is_verified = TRUE WHERE id = $1',
    [userId]
  );
}

/**
 * Create user profile
 */
export async function createUserProfile(
  profileData: {
    user_id: string;
    first_name?: string;
    last_name?: string;
    phone_number?: string;
    nationality?: string;
    date_of_birth?: string;
  },
  db: Queryable = pool
): Promise<UserProfile> {
  const result = await db.query(
    `INSERT INTO user_profiles (user_id, first_name, last_name, phone_number, nationality, date_of_birth)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      profileData.user_id,
      profileData.first_name || null,
      profileData.last_name || null,
      profileData.phone_number || null,
      profileData.nationality || null,
      profileData.date_of_birth || null,
    ]
  );

  return result.rows[0];
}

/**
 * Get user profile
 */
export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const result = await query(
    'SELECT * FROM user_profiles WHERE user_id = $1',
    [userId]
  );
  
  return result.rows[0] || null;
}

/**
 * Update user profile
 */
export async function updateUserProfile(
  userId: string,
  updates: Partial<UserProfile>
): Promise<UserProfile> {
  const fields: string[] = [];
  const values: any[] = [];
  let paramCount = 1;

  Object.entries(updates).forEach(([key, value]) => {
    if (key !== 'user_id' && key !== 'created_at' && key !== 'updated_at') {
      fields.push(`${key} = $${paramCount}`);
      values.push(value);
      paramCount++;
    }
  });

  values.push(userId);

  const result = await query(
    `UPDATE user_profiles 
     SET ${fields.join(', ')}, updated_at = NOW()
     WHERE user_id = $${paramCount}
     RETURNING *`,
    values
  );

  return result.rows[0];
}

/**
 * Get user with profile
 */
export async function getUserWithProfile(userId: string): Promise<{ user: User; profile: UserProfile | null }> {
  const user = await findUserById(userId);
  if (!user) {
    throw new Error('User not found');
  }

  const profile = await getUserProfile(userId);

  return { user, profile };
}

/**
 * Store refresh token
 */
export async function storeRefreshToken(userId: string, token: string, expiresAt: Date): Promise<void> {
  await query(
    `INSERT INTO refresh_tokens (user_id, token, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, token, expiresAt]
  );
}

/**
 * Find refresh token
 */
export async function findRefreshToken(token: string): Promise<any> {
  const result = await query(
    `SELECT * FROM refresh_tokens 
     WHERE token = $1 AND expires_at > NOW() AND revoked_at IS NULL`,
    [token]
  );
  
  return result.rows[0] || null;
}

/**
 * Revoke refresh token
 */
export async function revokeRefreshToken(token: string): Promise<void> {
  await query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE token = $1',
    [token]
  );
}

/**
 * List users (admin only)
 */
export async function listUsers(filters: {
  role?: UserRole;
  is_active?: boolean;
  page?: number;
  limit?: number;
}): Promise<{ users: User[]; total: number }> {
  const { role, is_active, page = 1, limit = 10 } = filters;
  const offset = (page - 1) * limit;

  let whereClause = '';
  const params: any[] = [];
  let paramCount = 1;

  if (role) {
    whereClause += `WHERE role = $${paramCount}`;
    params.push(role);
    paramCount++;
  }

  if (is_active !== undefined) {
    whereClause += whereClause ? ' AND ' : 'WHERE ';
    whereClause += `is_active = $${paramCount}`;
    params.push(is_active);
    paramCount++;
  }

  // Get total count
  const countResult = await query(
    `SELECT COUNT(*) FROM users ${whereClause}`,
    params
  );
  const total = parseInt(countResult.rows[0].count);

  // Get users
  params.push(limit, offset);
  const result = await query(
    `SELECT id, role, email, is_verified, is_active, mfa_enabled, last_login_at, created_at, updated_at
     FROM users ${whereClause}
     ORDER BY created_at DESC
     LIMIT $${paramCount} OFFSET $${paramCount + 1}`,
    params
  );

  return { users: result.rows, total };
}

/**
 * Update user status (admin only)
 */
export async function updateUserStatus(userId: string, isActive: boolean): Promise<void> {
  await query(
    'UPDATE users SET is_active = $1 WHERE id = $2',
    [isActive, userId]
  );
}

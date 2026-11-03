import {
  createUser,
  createUserProfile,
  findUserByEmail,
  findUserById,
  getUserProfile,
  updateLastLogin,
  storeRefreshToken,
  findRefreshToken,
  revokeRefreshToken,
} from '../models/user.model.js';
import { comparePassword } from '../utils/hash.js';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../utils/jwt.js';
import { UserRole, AuthResponse } from '../types/index.js';
import logger from '../utils/logger.js';

/**
 * Register a new user - SIMPLIFIED
 */
export async function register(userData: {
  email: string;
  password: string;
  role?: UserRole;
  full_name: string;
  phone_number?: string;
  nationality?: string;
}): Promise<AuthResponse> {
  // Check if user already exists
  const existingUser = await findUserByEmail(userData.email);
  if (existingUser) {
    throw new Error('User with this email already exists');
  }

  // Create user with full_name
  const user = await createUser({
    email: userData.email,
    password: userData.password,
    role: userData.role || UserRole.APPLICANT,
    full_name: userData.full_name,
  });

  // Create user profile (optional fields)
  let profile = null;
  if (userData.phone_number || userData.nationality) {
    profile = await createUserProfile({
      user_id: user.id,
      phone_number: userData.phone_number,
      nationality: userData.nationality,
    });
  }

  // Generate tokens
  const accessToken = generateAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  const refreshToken = generateRefreshToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  // Store refresh token
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7); // 7 days
  await storeRefreshToken(user.id, refreshToken, expiresAt);

  logger.info(`User registered: ${user.email}`);

  return {
    user: {
      id: user.id,
      role: user.role,
      email: user.email,
      full_name: user.full_name,
      is_verified: user.is_verified,
      is_active: user.is_active,
      created_at: user.created_at,
      updated_at: user.updated_at,
    } as any,
    profile,
    access_token: accessToken,
    refresh_token: refreshToken,
  };
}

/**
 * Login user
 */
export async function login(credentials: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  // Find user
  const user = await findUserByEmail(credentials.email);
  if (!user) {
    throw new Error('Invalid email or password');
  }

  // Check if user is active
  if (!user.is_active) {
    throw new Error('Account is deactivated. Please contact support.');
  }

  // Verify password
  const isPasswordValid = await comparePassword(credentials.password, user.password_hash);
  if (!isPasswordValid) {
    throw new Error('Invalid email or password');
  }

  // Update last login
  await updateLastLogin(user.id);

  // Get user profile
  const profile = await getUserProfile(user.id);

  // Generate tokens
  const accessToken = generateAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  const refreshToken = generateRefreshToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  // Store refresh token
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);
  await storeRefreshToken(user.id, refreshToken, expiresAt);

  logger.info(`User logged in: ${user.email}`);

  return {
    user: {
      id: user.id,
      role: user.role,
      email: user.email,
      is_verified: user.is_verified,
      is_active: user.is_active,
      mfa_enabled: user.mfa_enabled,
      last_login_at: user.last_login_at,
      created_at: user.created_at,
      updated_at: user.updated_at,
    } as any,
    profile: profile || undefined,
    access_token: accessToken,
    refresh_token: refreshToken,
  };
}

/**
 * Refresh access token
 */
export async function refreshAccessToken(refreshToken: string): Promise<{ access_token: string }> {
  // Verify refresh token
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch (error) {
    throw new Error('Invalid or expired refresh token');
  }

  // Check if token exists in database
  const tokenRecord = await findRefreshToken(refreshToken);
  if (!tokenRecord) {
    throw new Error('Refresh token not found or expired');
  }

  // Verify user still exists and is active
  const user = await findUserById(payload.userId);
  if (!user || !user.is_active) {
    throw new Error('User not found or inactive');
  }

  // Generate new access token
  const accessToken = generateAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  return { access_token: accessToken };
}

/**
 * Logout user
 */
export async function logout(refreshToken: string): Promise<void> {
  await revokeRefreshToken(refreshToken);
  logger.info('User logged out');
}

/**
 * Get current user
 */
export async function getCurrentUser(userId: string): Promise<{ user: any; profile: any }> {
  const user = await findUserById(userId);
  if (!user) {
    throw new Error('User not found');
  }

  const profile = await getUserProfile(userId);

  return {
    user: {
      id: user.id,
      role: user.role,
      email: user.email,
      is_verified: user.is_verified,
      is_active: user.is_active,
      mfa_enabled: user.mfa_enabled,
      last_login_at: user.last_login_at,
      created_at: user.created_at,
      updated_at: user.updated_at,
    },
    profile,
  };
}

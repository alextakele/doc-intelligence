import { Request, Response } from 'express';
import * as authService from '../services/auth.service.js';
import { validate, registerSchema, loginSchema } from '../utils/validation.js';
import logger from '../utils/logger.js';

/**
 * Register a new user
 */
export async function register(req: Request, res: Response) {
  try {
    // Validate request body
    const validation = validate(registerSchema, req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        errors: validation.errors,
      });
    }

    // Register user
    const result = await authService.register(validation.data!);

    return res.status(201).json({
      success: true,
      data: result,
      message: 'User registered successfully',
    });
  } catch (error: any) {
    logger.error('Registration error:', error);
    return res.status(400).json({
      success: false,
      error: error.message || 'Registration failed',
    });
  }
}

/**
 * Login user
 */
export async function login(req: Request, res: Response) {
  try {
    // Validate request body
    const validation = validate(loginSchema, req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        errors: validation.errors,
      });
    }

    // Login user
    const result = await authService.login(validation.data!);

    return res.json({
      success: true,
      data: result,
      message: 'Login successful',
    });
  } catch (error: any) {
    logger.error('Login error:', error);
    return res.status(401).json({
      success: false,
      error: error.message || 'Login failed',
    });
  }
}

/**
 * Refresh access token
 */
export async function refresh(req: Request, res: Response) {
  try {
    const { refresh_token } = req.body;

    if (!refresh_token) {
      return res.status(400).json({
        success: false,
        error: 'Refresh token is required',
      });
    }

    const result = await authService.refreshAccessToken(refresh_token);

    return res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error('Token refresh error:', error);
    return res.status(401).json({
      success: false,
      error: error.message || 'Token refresh failed',
    });
  }
}

/**
 * Logout user
 */
export async function logout(req: Request, res: Response) {
  try {
    const { refresh_token } = req.body;

    if (refresh_token) {
      await authService.logout(refresh_token);
    }

    res.json({
      success: true,
      message: 'Logout successful',
    });
  } catch (error: any) {
    logger.error('Logout error:', error);
    res.status(500).json({
      success: false,
      error: 'Logout failed',
    });
  }
}

/**
 * Get current user
 */
export async function getCurrentUser(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Not authenticated',
      });
    }

    const result = await authService.getCurrentUser(req.user.userId);

    return res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error('Get current user error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to get user data',
    });
  }
}

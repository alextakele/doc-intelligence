import { Request, Response } from 'express';
import * as caseModel from '../models/case.model.js';
import { validate, createCaseSchema, updateCaseSchema, paginationSchema, uuidSchema } from '../utils/validation.js';
import { UserRole } from '../types/index.js';
import logger from '../utils/logger.js';

/**
 * Create a new case
 */
export async function createCase(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }

    // Only applicants can create cases for themselves
    if (req.user.role !== UserRole.APPLICANT) {
      return res.status(403).json({ success: false, error: 'Only applicants can create cases' });
    }

    const validation = validate(createCaseSchema, req.body);
    if (!validation.success) {
      return res.status(400).json({ success: false, errors: validation.errors });
    }

    const caseData = {
      ...validation.data!,
      applicant_id: req.user.userId,
    };

    const newCase = await caseModel.createCase(caseData);

    return res.status(201).json({
      success: true,
      data: newCase,
      message: 'Case created successfully',
    });
  } catch (error: any) {
    logger.error('Create case error:', error);
    return res.status(500).json({ success: false, error: error.message || 'Failed to create case' });
  }
}

/**
 * Get cases (filtered by user role)
 */
export async function getCases(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }

    const paginationValidation = validate(paginationSchema, req.query);
    if (!paginationValidation.success) {
      return res.status(400).json({ success: false, errors: paginationValidation.errors });
    }

    const { page, limit } = paginationValidation.data!;
    const safePage = page ?? 1;
    const safeLimit = limit ?? 10;

    const { status } = req.query;

    const result = await caseModel.getCasesByUser(req.user.userId, req.user.role, {
      status: status as any,
      page: safePage,
      limit: safeLimit,
    });

    return res.json({
      success: true,
      data: result.cases,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total: result.total,
        totalPages: Math.ceil(result.total / safeLimit),
      },
    });
  } catch (error: any) {
    logger.error('Get cases error:', error);
    return res.status(500).json({ success: false, error: 'Failed to get cases' });
  }
}

/**
 * Get case by ID
 */
export async function getCaseById(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }

    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;

    if (!id) {
      return res.status(400).json({ success: false, error: 'Invalid case ID' });
    }

    const validation = validate(uuidSchema, id);
    if (!validation.success) {
      return res.status(400).json({ success: false, error: 'Invalid case ID' });
    }

    const caseData = await caseModel.getCaseSummary(id);
    if (!caseData) {
      return res.status(404).json({ success: false, error: 'Case not found' });
    }

    // Check access permissions
    const hasAccess =
      req.user.role === UserRole.ADMIN ||
      caseData.applicant_id === req.user.userId ||
      caseData.lawyer_id === req.user.userId ||
      caseData.officer_id === req.user.userId;

    if (!hasAccess) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    return res.json({
      success: true,
      data: caseData,
    });
  } catch (error: any) {
    logger.error('Get case error:', error);
    return res.status(500).json({ success: false, error: 'Failed to get case' });
  }
}

/**
 * Update case
 */
export async function updateCase(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }

    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;

    if (!id) {
      return res.status(400).json({ success: false, error: 'Invalid case ID' });
    }

    const idValidation = validate(uuidSchema, id);
    if (!idValidation.success) {
      return res.status(400).json({ success: false, error: 'Invalid case ID' });
    }

    const validation = validate(updateCaseSchema, req.body);
    if (!validation.success) {
      return res.status(400).json({ success: false, errors: validation.errors });
    }

    // Get existing case
    const existingCase = await caseModel.getCaseById(id);
    if (!existingCase) {
      return res.status(404).json({ success: false, error: 'Case not found' });
    }

    // Check permissions
    const canUpdate =
      req.user.role === UserRole.ADMIN ||
      (req.user.role === UserRole.APPLICANT && existingCase.applicant_id === req.user.userId) ||
      (req.user.role === UserRole.LAWYER && existingCase.lawyer_id === req.user.userId) ||
      (req.user.role === UserRole.OFFICER && existingCase.officer_id === req.user.userId);

    if (!canUpdate) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    const updates: any = { ...validation.data! };

    if (typeof updates.filing_deadline === 'string') {
      const parsed = new Date(updates.filing_deadline);
      updates.filing_deadline = isNaN(parsed.getTime()) ? undefined : parsed;
    }

    if (typeof updates.interview_date === 'string') {
      const parsed = new Date(updates.interview_date);
      updates.interview_date = isNaN(parsed.getTime()) ? undefined : parsed;
    }

    const updatedCase = await caseModel.updateCase(id, updates);

    return res.json({
      success: true,
      data: updatedCase,
      message: 'Case updated successfully',
    });
  } catch (error: any) {
    logger.error('Update case error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update case' });
  }
}

/**
 * Delete case
 */
export async function deleteCase(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }

    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;

    if (!id) {
      return res.status(400).json({ success: false, error: 'Invalid case ID' });
    }

    const validation = validate(uuidSchema, id);
    if (!validation.success) {
      return res.status(400).json({ success: false, error: 'Invalid case ID' });
    }

    // Only admin or applicant can delete
    const existingCase = await caseModel.getCaseById(id);
    if (!existingCase) {
      return res.status(404).json({ success: false, error: 'Case not found' });
    }

    const canDelete =
      req.user.role === UserRole.ADMIN ||
      (req.user.role === UserRole.APPLICANT && existingCase.applicant_id === req.user.userId);

    if (!canDelete) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    await caseModel.deleteCase(id);

    return res.json({
      success: true,
      message: 'Case deleted successfully',
    });
  } catch (error: any) {
    logger.error('Delete case error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete case' });
  }
}

/**
 * Get case status history
 */
export async function getCaseHistory(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }

    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;

    if (!id) {
      return res.status(400).json({ success: false, error: 'Invalid case ID' });
    }

    const validation = validate(uuidSchema, id);
    if (!validation.success) {
      return res.status(400).json({ success: false, error: 'Invalid case ID' });
    }

    const history = await caseModel.getCaseStatusHistory(id);

    return res.json({
      success: true,
      data: history,
    });
  } catch (error: any) {
    logger.error('Get case history error:', error);
    return res.status(500).json({ success: false, error: 'Failed to get case history' });
  }
}

/**
 * Get case statistics
 */
export async function getCaseStatistics(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }

    const stats = await caseModel.getCaseStatistics(req.user.userId, req.user.role);

    return res.json({
      success: true,
      data: stats,
    });
  } catch (error: any) {
    logger.error('Get case statistics error:', error);
    return res.status(500).json({ success: false, error: 'Failed to get statistics' });
  }
}

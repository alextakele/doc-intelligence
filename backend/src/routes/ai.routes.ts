import { Router } from 'express';
import * as aiController from '../controllers/ai.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = Router();

// All AI routes require authentication
router.use(authenticate);

/**
 * POST /api/v1/ai/query
 * Submit an AI query
 */
router.post('/query', aiController.queryAI);

/**
 * GET /api/v1/ai/history
 * Get user's query history
 */
router.get('/history', aiController.getQueryHistory);

/**
 * GET /api/v1/ai/stats
 * Get AI system statistics (admin only)
 */
router.get('/stats', aiController.getStatistics);

export default router;
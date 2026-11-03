import { Router } from 'express';
import * as documentController from '../controllers/document.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { uploadLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

// All document routes require authentication
router.use(authenticate);

// Apply upload rate limiter to document routes
router.use(uploadLimiter);

/**
 * POST /api/v1/documents/extract
 * Extract data from an identity document (passport/ID)
 */
router.post('/extract', documentController.extractDocument);

/**
 * POST /api/v1/documents/batch-extract
 * Batch process multiple documents
 */
router.post('/batch-extract', documentController.batchExtract);

/**
 * POST /api/v1/documents/verify
 * Verify document authenticity (detailed analysis)
 */
router.post('/verify', documentController.verifyDocument);

export default router;
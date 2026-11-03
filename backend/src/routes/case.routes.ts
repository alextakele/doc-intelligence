import { Router } from 'express';
import * as caseController from '../controllers/case.controller.js';
import { authenticate, authorize } from '../middleware/auth.middleware.js';
import { UserRole } from '../types/index.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Case CRUD
router.post('/', caseController.createCase);
router.get('/', caseController.getCases);
router.get('/statistics', caseController.getCaseStatistics);
router.get('/:id', caseController.getCaseById);
router.put('/:id', caseController.updateCase);
router.delete('/:id', caseController.deleteCase);

// Case history
router.get('/:id/history', caseController.getCaseHistory);

export default router;

import { Request, Response } from 'express';
import * as aiService from '../services/ai.service.js';
import { logger } from '../utils/logger.util.js';

/**
 * Process an AI query from a user
 */
export async function queryAI(req: Request, res: Response) {
  try {
    const { query, context } = req.body;
    const userId = req.user?.userId;

    if (!userId) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }

    if (!query || typeof query !== 'string' || query.trim().length === 0) {
      res.status(400).json({ success: false, error: 'Query text is required' });
      return;
    }

    const result = await aiService.processAIQuery(userId, query, context);

    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    logger.error('AI query error:', error);
    res.status(500).json({ success: false, error: 'Failed to process AI query' });
  }
}

/**
 * Get user's AI query history
 */
export async function getQueryHistory(req: Request, res: Response) {
  try {
    const userId = req.user?.userId;
    const limit = parseInt(req.query.limit as string) || 10;

    if (!userId) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }

    const history = await aiService.getAIQueryHistory(userId, limit);

    res.json({
      success: true,
      data: history
    });
  } catch (error) {
    logger.error('Get query history error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch query history' });
  }
}

/**
 * Get AI system statistics (admin only)
 */
export async function getStatistics(req: Request, res: Response) {
  try {
    // Check if user is admin
    if (req.user?.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Admin access required' });
      return;
    }

    const stats = await aiService.getAIStatistics();

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('Get AI statistics error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch statistics' });
  }
}

export default {
  queryAI,
  getQueryHistory,
  getStatistics
};

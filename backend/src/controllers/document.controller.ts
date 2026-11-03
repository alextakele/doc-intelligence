import { Request, Response } from 'express';
import { documentProcessingService } from '../services/documentProcessing.service.js';
import { logger } from '../utils/logger.util.js';
import { DocumentType, DocumentStatus } from '../types/index.js';

/**
 * Extract data from an identity document (passport/ID)
 * POST /api/v1/documents/extract
 */
export async function extractDocument(req: Request, res: Response) {
  try {
    const { base64Image, documentType, language } = req.body;

    // Validate input
    if (!base64Image) {
      return res.status(400).json({ 
        success: false, 
        error: 'Base64 image data is required' 
      });
    }

    const docType = documentType?.toUpperCase() || 'PASSPORT';
    const isValidType = Object.values(DocumentType).includes(docType);
    
    if (!isValidType) {
      return res.status(400).json({ 
        success: false, 
        error: 'Invalid document type. Must be PASSPORT or NATIONAL_ID' 
      });
    }

    logger.info('Processing document extraction request', { documentType: docType });

    // Extract identity data
    const extractedData = await documentProcessingService.extractIdentityData(
      base64Image, 
      language || 'en'
    );

    // For identity documents, also run fraud detection
    let aiAnalysis: any = {};
    if (docType === DocumentType.PASSPORT || docType === DocumentType.NATIONAL_ID) {
      const fraudCheck = await documentProcessingService.detectDocumentFraud(
        base64Image,
        docType === DocumentType.PASSPORT ? 'passport' : 'id'
      );
      
      aiAnalysis = {
        quality: 85,
        completeness: 90,
        authenticity: fraudCheck.documentAuthentic ? 95 : 30,
        fraudIndicators: fraudCheck.fraudIndicators,
        riskScore: fraudCheck.riskScore,
        anomalies: fraudCheck.anomalies
      };
    }

    // Determine document status based on fraud detection
    const status = aiAnalysis.fraudIndicators?.length > 0 
      ? DocumentStatus.PENDING_REVIEW 
      : DocumentStatus.ANALYZED;

    const confidence = aiAnalysis.authenticity ? 90 : 40;

    return res.json({
      success: true,
      data: {
        extractedData,
        aiAnalysis,
        status,
        confidence,
        processedAt: new Date().toISOString()
      }
    });

  } catch (error) {
    logger.error('Document extraction error:', error);
    return res.status(500).json({ 
      success: false, 
      error: 'Failed to process document' 
    });
  }
}

/**
 * Batch process multiple documents
 * POST /api/v1/documents/batch-extract
 */
export async function batchExtract(req: Request, res: Response) {
  try {
    const { documents } = req.body; // Array of { base64Image, documentType, language }

    if (!Array.isArray(documents) || documents.length === 0) {
      return res.status(400).json({ 
        success: false, 
        error: 'Documents array is required' 
      });
    }

    const results = await Promise.all(
      documents.map(async (doc: any) => {
        try {
          const extractedData = await documentProcessingService.extractIdentityData(
            doc.base64Image,
            doc.language || 'en'
          );

          const fraudCheck = await documentProcessingService.detectDocumentFraud(
            doc.base64Image,
            doc.documentType === DocumentType.PASSPORT ? 'passport' : 'id'
          );

          return {
            success: true,
            extractedData,
            aiAnalysis: {
              quality: 85,
              completeness: 90,
              authenticity: fraudCheck.documentAuthentic ? 95 : 30,
              fraudIndicators: fraudCheck.fraudIndicators
            }
          };
        } catch (error) {
          logger.error('Error processing document in batch:', error);
          return {
            success: false,
            error: 'Failed to process individual document'
          };
        }
      })
    );

    return res.json({
      success: true,
      data: results
    });

  } catch (error) {
    logger.error('Batch document extraction error:', error);
    return res.status(500).json({ 
      success: false, 
      error: 'Failed to process documents' 
    });
  }
}

/**
 * Verify document authenticity (detailed analysis)
 * POST /api/v1/documents/verify
 */
export async function verifyDocument(req: Request, res: Response) {
  try {
    const { base64Image, documentType } = req.body;

    if (!base64Image) {
      return res.status(400).json({ 
        success: false, 
        error: 'Base64 image data is required' 
      });
    }

    const docType = documentType?.toUpperCase() || 'PASSPORT';
    const fraudCheck = await documentProcessingService.detectDocumentFraud(
      base64Image,
      docType === DocumentType.PASSPORT ? 'passport' : 'id'
    );

    return res.json({
      success: true,
      data: {
        authentic: fraudCheck.documentAuthentic,
        confidence: fraudCheck.documentAuthentic ? 95 : 30,
        riskScore: fraudCheck.riskScore,
        fraudIndicators: fraudCheck.fraudIndicators,
        anomalies: fraudCheck.anomalies,
        verifiedAt: new Date().toISOString()
      }
    });

  } catch (error) {
    logger.error('Document verification error:', error);
    return res.status(500).json({ 
      success: false, 
      error: 'Failed to verify document' 
    });
  }
}

export default {
  extractDocument,
  batchExtract,
  verifyDocument
};

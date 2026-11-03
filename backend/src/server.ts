import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { testConnection } from './config/database.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { apiLimiter } from './middleware/rateLimit.middleware.js';
import { logger } from './utils/logger.util.js';

// Import routes
import authRoutes from './routes/auth.routes.js';
import caseRoutes from './routes/case.routes.js';
import aiRoutes from './routes/ai.routes.js';
import documentRoutes from './routes/document.routes.js';

// Load environment variables
dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 3000;
const API_VERSION = process.env.API_VERSION || 'v1';

// ============================================================================
// Middleware
// ============================================================================

// Security headers
app.use(helmet());

// CORS configuration
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// HTTP request logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// Rate limiting
app.use(`/api/${API_VERSION}`, apiLimiter);

// ============================================================================
// Health Check Routes
// ============================================================================

// Root route
app.get('/', (req: Request, res: Response) => {
  res.json({
    message: 'Welcome to NIIS API',
    version: API_VERSION,
    health: `http://localhost:${PORT}/health`,
    documentation: `http://localhost:${PORT}/api/${API_VERSION}`,
  });
});

app.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV,
  });
});

app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    version: API_VERSION,
    timestamp: new Date().toISOString(),
  });
});

// ============================================================================
// API Routes
// ============================================================================

// Authentication routes
app.use(`/api/${API_VERSION}/auth`, authRoutes);

// Case routes
app.use(`/api/${API_VERSION}/cases`, caseRoutes);

// User routes
// app.use(`/api/${API_VERSION}/users`, userRoutes);

// Document routes
app.use(`/api/${API_VERSION}/documents`, documentRoutes);

// AI routes
app.use(`/api/${API_VERSION}/ai`, aiRoutes);

// RAG routes
// app.use(`/api/${API_VERSION}/rag`, ragRoutes);

// Admin routes
// app.use(`/api/${API_VERSION}/admin`, adminRoutes);

// ============================================================================
// Error Handling
// ============================================================================

// 404 handler
app.use(notFoundHandler);

// Global error handler
app.use(errorHandler);

// ============================================================================
// Server Startup
// ============================================================================

async function startServer() {
  try {
    // Test database connection
    const dbConnected = await testConnection();
    if (!dbConnected) {
      logger.error('Failed to connect to database. Exiting...');
      process.exit(1);
    }

    // Start server
    app.listen(PORT, () => {
      console.log('');
      console.log('╔═══════════════════════════════════════════════════════════╗');
      console.log('║         NIIS Backend Server Started Successfully          ║');
      console.log('╚═══════════════════════════════════════════════════════════╝');
      console.log('');
      console.log(`🚀 Server running on: http://localhost:${PORT}`);
      console.log(`📊 API Version: ${API_VERSION}`);
      console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🔗 Health Check: http://localhost:${PORT}/health`);
      console.log(`📚 API Base URL: http://localhost:${PORT}/api/${API_VERSION}`);
      console.log('');
      console.log('Available Endpoints:');
      console.log(`  POST   /api/${API_VERSION}/auth/register`);
      console.log(`  POST   /api/${API_VERSION}/auth/login`);
      console.log(`  POST   /api/${API_VERSION}/auth/logout`);
      console.log(`  POST   /api/${API_VERSION}/auth/refresh`);
      console.log(`  GET    /api/${API_VERSION}/auth/me`);
      console.log(`  GET    /api/${API_VERSION}/cases`);
      console.log(`  POST   /api/${API_VERSION}/cases`);
      console.log(`  GET    /api/${API_VERSION}/cases/:id`);
      console.log(`  PUT    /api/${API_VERSION}/cases/:id`);
      console.log('');
      console.log('Press CTRL+C to stop the server');
      console.log('');
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM signal received: closing HTTP server');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT signal received: closing HTTP server');
  process.exit(0);
});

// Start the server
startServer();

export default app;

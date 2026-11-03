import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import dotenv from 'dotenv';

const { Pool } = pg;

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function initializeDatabase() {
  const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    database: process.env.DB_NAME || 'SmartAI',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '2123',
  });

  try {
    console.log('🔄 Initializing database...');
    console.log(`📊 Database: ${process.env.DB_NAME}`);
    console.log(`👤 User: ${process.env.DB_USER}`);
    console.log('');

    // Read schema file
    const schemaPath = join(__dirname, '../../database/schema.sql');
    const schema = readFileSync(schemaPath, 'utf-8');

    // Execute schema
    await pool.query(schema);

    console.log('✅ Database schema created successfully!');
    console.log('');
    console.log('Created tables:');
    console.log('  ✓ users');
    console.log('  ✓ user_profiles');
    console.log('  ✓ refresh_tokens');
    console.log('  ✓ cases');
    console.log('  ✓ case_status_history');
    console.log('  ✓ case_notes');
    console.log('  ✓ documents');
    console.log('  ✓ document_verification_logs');
    console.log('  ✓ document_versions');
    console.log('  ✓ rag_documents');
    console.log('  ✓ rag_chunks');
    console.log('  ✓ ai_queries');
    console.log('  ✓ ai_responses');
    console.log('  ✓ ai_feedback');
    console.log('  ✓ agent_tool_executions');
    console.log('  ✓ risk_predictions');
    console.log('  ✓ risk_factors');
    console.log('  ✓ audit_logs');
    console.log('  ✓ security_events');
    console.log('  ✓ system_settings');
    console.log('');
    console.log('✅ Database initialization complete!');
  } catch (error) {
    console.error('❌ Error initializing database:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Run initialization
initializeDatabase();

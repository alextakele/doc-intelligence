import { logger } from '../utils/logger.util.js';
import { query } from '../config/database.js';

// In-memory storage fallback when database tables don't exist
let inMemoryQueries: Array<{
  id: number;
  user_id: string;
  query_text: string;
  context: string;
  status: string;
  created_at: Date;
  response?: {
    response_text: string;
    confidence: number;
    sources: string[];
  };
}> = [];
let queryIdCounter = 1;

// Knowledge base for IGAD asylum procedures
const KNOWLEDGE_BASE = [
  {
    topic: 'asylum_application',
    content: 'To apply for asylum in an IGAD country, you must: (1) Be physically present in the country, (2) Not have a valid citizenship in any IGAD member state, (3) Demonstrate well-founded fear of persecution based on race, religion, nationality, political opinion, or membership in a particular social group. Submit your application to the National Immigration Authority or designated refugee agency.',
    keywords: ['asylum', 'apply', 'application', 'refugee', 'claim', 'protection']
  },
  {
    topic: 'one_year_deadline',
    content: 'According to the 1951 Refugee Convention (which IGAD states follow), you must file your asylum claim within ONE YEAR of your date of entry to the country. Failure to do so may result in your claim being excluded unless you can demonstrate exceptional circumstances that prevented earlier filing.',
    keywords: ['deadline', 'one year', 'year', 'time limit', 'late', 'excluded']
  },
  {
    topic: 'required_documents',
    content: 'Required documents for asylum application typically include: (1) Valid passport or travel document, (2) Birth certificate, (3) Police report from country of origin (if available), (4) Evidence of persecution (photos, medical reports, witness statements), (5) Any identity documents, (6) Visa or entry stamp showing date of entry.',
    keywords: ['documents', 'passport', 'required', 'evidence', 'identification', 'proof']
  },
  {
    topic: 'interview_process',
    content: 'The asylum interview is a critical part of your claim. The interviewer will ask about: (1) Your identity and background, (2) Reasons for leaving your country, (3) Events of persecution, (4) Political/social situation in your country, (5) Why you cannot return. Be honest, consistent, and detailed in your responses.',
    keywords: ['interview', 'interviewing', 'questions', 'questions', 'hearing', 'interrogation']
  },
  {
    topic: 'employment_rights',
    content: 'Refugees and asylum seekers have the right to work in IGAD member states after receiving refugee status. You may need to obtain a work permit from the labor ministry. Contact the local refugee agency for guidance on employment rights and work permit applications.',
    keywords: ['work', 'employment', 'job', 'permit', 'labor', 'career']
  },
  {
    topic: 'education',
    content: 'Children of asylum seekers have the right to access primary and secondary education. Many IGAD countries also allow access to higher education for refugees. Contact local schools or the refugee agency for enrollment procedures.',
    keywords: ['education', 'school', 'university', 'children', 'study', 'learning']
  },
  {
    topic: 'healthcare',
    content: 'Asylum seekers have access to emergency healthcare services. Some countries provide additional health coverage through the national health system or UNHCR. Contact the local refugee agency for information on healthcare access.',
    keywords: ['health', 'medical', 'hospital', 'healthcare', 'treatment', 'doctor']
  },
  {
    topic: 'family_reunification',
    content: 'Family reunification policies vary by country. Once you have refugee status, you may be able to sponsor family members to join you. Contact the refugee agency or UNHCR for specific procedures and requirements.',
    keywords: ['family', 'reunification', 'spouse', 'children', 'family members', 'dependent']
  },
  {
    topic: 'durable_solutions',
    content: 'Durable solutions for refugees include: (1) Voluntary repatriation when conditions in home country improve, (2) Local integration in the host country, (3) Resettlement to a third country (through UNHCR). The solution depends on individual circumstances and country conditions.',
    keywords: ['durable', 'solutions', 'repatriation', 'resettlement', 'integration', 'return']
  },
  {
    topic: 'legal_assistance',
    content: 'You have the right to seek legal assistance for your asylum claim. Many NGOs provide free legal aid to asylum seekers. Contact the local refugee agency or UNHCR for a list of legal aid providers.',
    keywords: ['legal', 'lawyer', 'attorney', 'lawyer', 'help', 'assistance', 'aid']
  },
  {
    topic: 'appeal_process',
    content: 'If your asylum application is rejected, you have the right to appeal the decision. The appeal must be filed within a specified timeframe (usually 14-30 days). Seek legal assistance for the appeal process.',
    keywords: ['appeal', 'rejected', 'denied', 'rejection', 'review', 'challenge']
  },
  {
    topic: 'status_types',
    content: 'There are different statuses: (1) Asylum Seeker - pending decision, (2) Refugee Status - protection granted, (3) Complementary Protection - for those who dont meet refugee definition but face serious harm, (4) Humanitarian Status - temporary protection.',
    keywords: ['status', 'refugee', 'asylum seeker', 'complementary', 'humanitarian', 'protection']
  }
];

/**
 * Simple keyword matching to find relevant knowledge base articles
 */
function findRelevantKnowledge(queryText: string): { topic: string; content: string; confidence: number }[] {
  const queryLower = queryText.toLowerCase();
  const results: { topic: string; content: string; confidence: number }[] = [];

  for (const article of KNOWLEDGE_BASE) {
    let matchCount = 0;
    for (const keyword of article.keywords) {
      if (queryLower.includes(keyword.toLowerCase())) {
        matchCount++;
      }
    }
    
    if (matchCount > 0) {
      const confidence = Math.min(matchCount / article.keywords.length, 1);
      results.push({
        topic: article.topic,
        content: article.content,
        confidence
      });
    }
  }

  // Sort by confidence and return top results
  return results
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);
}

/**
 * Generate a contextual response using knowledge base
 */
function generateResponse(queryText: string): { response: string; confidence: number; sources: string[] } {
  const relevantDocs = findRelevantKnowledge(queryText);
  
  let response: string;
  let confidence: number;
  let sources: string[];

  if (relevantDocs.length > 0) {
    // Combine relevant knowledge
    response = relevantDocs.map(doc => doc.content).join('\n\n');
    confidence = Math.max(...relevantDocs.map(d => d.confidence));
    sources = relevantDocs.map(d => d.topic);
  } else {
    // Generic fallback response
    response = `Thank you for your question about asylum procedures in IGAD countries. 

For specific guidance on your asylum claim, I recommend:
1. Contacting the National Immigration Authority in your current country of residence
2. Reaching out to UNHCR for assistance
3. Consulting with a legal aid organization specializing in refugee law
4. Gathering all relevant documentation about your identity and reasons for seeking asylum

The asylum process involves: (1) Application submission, (2) Interview, (3) Decision on refugee status. Each IGAD country has specific procedures, so please contact the local authorities for accurate information.`;
    confidence = 0.5;
    sources = ['general_guidance'];
  }

  return { response, confidence, sources };
}

/**
 * Process an AI query
 */
export async function processAIQuery(userId: string, queryText: string, context?: string) {
  logger.info(`Processing AI query for user ${userId}: ${queryText.substring(0, 50)}...`);

  // Generate response using knowledge base
  const { response, confidence, sources } = generateResponse(queryText);

  // Try to store in database, fallback to in-memory if fails
  let queryId: number;
  try {
    const result = await query(
      `INSERT INTO ai_queries (user_id, query_text, context, status)
       VALUES ($1, $2, $3, 'completed')
       RETURNING id`,
      [userId, queryText, context || 'general']
    );
    queryId = result.rows[0].id;

    // Store response in database
    await query(
      `INSERT INTO ai_responses (query_id, response_text, confidence, sources)
       VALUES ($1, $2, $3, $4)`,
      [queryId, JSON.stringify(response), confidence, JSON.stringify(sources)]
    );
  } catch (dbError) {
    // Database tables don't exist, use in-memory storage
    logger.warn('AI database tables not found, using in-memory storage');
    const newQuery = {
      id: queryIdCounter++,
      user_id: userId,
      query_text: queryText,
      context: context || 'general',
      status: 'completed',
      created_at: new Date(),
      response: {
        response_text: JSON.stringify(response),
        confidence,
        sources: sources
      }
    };
    inMemoryQueries.push(newQuery);
    queryId = newQuery.id;
  }

  logger.info(`AI query processed successfully: ${queryId}`);

  return {
    success: true,
    response,
    confidence,
    sources,
    queryId
  };
}

/**
 * Get AI query history for a user
 */
export async function getAIQueryHistory(userId: string, limit: number = 10) {
  try {
    const result = await query(
      `SELECT 
        aq.id, aq.query_text, aq.context, aq.status, aq.created_at,
        ar.response_text, ar.confidence, ar.sources
       FROM ai_queries aq
       LEFT JOIN ai_responses ar ON ar.query_id = aq.id
       WHERE aq.user_id = $1
       ORDER BY aq.created_at DESC
       LIMIT $2`,
      [userId, limit]
    );

    return result.rows;
  } catch (error) {
    // Database tables don't exist, use in-memory storage
    logger.warn('AI database tables not found, using in-memory storage');
    return inMemoryQueries
      .filter(q => q.user_id === userId)
      .slice(0, limit);
  }
}

/**
 * Get AI statistics
 */
export async function getAIStatistics() {
  try {
    const totalQueries = await query('SELECT COUNT(*) as count FROM ai_queries');
    const todayQueries = await query(
      "SELECT COUNT(*) as count FROM ai_queries WHERE DATE(created_at) = CURRENT_DATE"
    );
    const avgConfidence = await query(
      "SELECT AVG(confidence) as avg FROM ai_responses WHERE confidence IS NOT NULL"
    );

    return {
      totalQueries: parseInt(totalQueries.rows[0].count),
      todayQueries: parseInt(todayQueries.rows[0].count),
      avgConfidence: avgConfidence.rows[0].avg ? parseFloat(avgConfidence.rows[0].avg).toFixed(2) : 'N/A'
    };
  } catch (error) {
    // Database tables don't exist, use in-memory storage
    logger.warn('AI database tables not found, using in-memory storage');
    const totalQueries = inMemoryQueries.length;
    const todayQueries = inMemoryQueries.filter(
      q => q.created_at.toDateString() === new Date().toDateString()
    ).length;
    
    const confidences = inMemoryQueries
      .filter(q => q.response?.confidence)
      .map(q => q.response!.confidence);
    
    const avgConfidence = confidences.length > 0
      ? (confidences.reduce((a, b) => a + b, 0) / confidences.length).toFixed(2)
      : 'N/A';

    return {
      totalQueries,
      todayQueries,
      avgConfidence
    };
  }
}

export default {
  processAIQuery,
  getAIQueryHistory,
  getAIStatistics
};
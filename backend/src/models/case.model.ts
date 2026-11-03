import { query } from '../config/database.js';
import { Case, CaseStatus, CaseType, UserRole } from '../types/index.js';

/**
 * Generate unique case number
 */
async function generateCaseNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const result = await query(
    `SELECT COUNT(*) FROM cases WHERE EXTRACT(YEAR FROM created_at) = $1`,
    [year]
  );
  const count = parseInt(result.rows[0].count) + 1;
  return `CASE-${year}-${count.toString().padStart(6, '0')}`;
}

/**
 * Get available lawyer with least cases (for auto-assignment)
 */
export async function getAvailableLawyer(): Promise<string | null> {
  const result = await query(
    `SELECT u.id, COUNT(c.id) as case_count
     FROM users u
     LEFT JOIN cases c ON u.id = c.lawyer_id
     WHERE u.role = 'lawyer' AND u.is_active = TRUE
     GROUP BY u.id
     ORDER BY case_count ASC, u.created_at ASC
     LIMIT 1`
  );
  
  return result.rows[0]?.id || null;
}

/**
 * Create a new case
 */
export async function createCase(caseData: {
  applicant_id: string;
  case_type: CaseType;
  country_of_origin?: string;
  notes?: string;
}): Promise<Case> {
  const caseNumber = await generateCaseNumber();
  
  // Auto-assign lawyer (round-robin based on case load)
  const lawyerId = await getAvailableLawyer();
  
  const result = await query(
    `INSERT INTO cases (case_number, applicant_id, lawyer_id, case_type, country_of_origin, notes, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      caseNumber, 
      caseData.applicant_id, 
      lawyerId, // Auto-assigned lawyer
      caseData.case_type, 
      caseData.country_of_origin || null, 
      caseData.notes || null, 
      'draft'
    ]
  );
  
  // Log the assignment if lawyer was assigned
  if (lawyerId) {
    await query(
      `INSERT INTO case_notes (case_id, user_id, note_type, content, is_private)
       VALUES ($1, $2, 'system', 'Lawyer automatically assigned to case', FALSE)`,
      [result.rows[0].id, lawyerId]
    );
  }
  
  return result.rows[0];
}

/**
 * Get case by ID
 */
export async function getCaseById(caseId: string): Promise<Case | null> {
  const result = await query(
    'SELECT * FROM cases WHERE id = $1',
    [caseId]
  );
  
  return result.rows[0] || null;
}

/**
 * Get cases by user role
 */
export async function getCasesByUser(userId: string, role: UserRole, filters: {
  status?: CaseStatus;
  page?: number;
  limit?: number;
}): Promise<{ cases: Case[]; total: number }> {
  const { status, page = 1, limit = 10 } = filters;
  const offset = (page - 1) * limit;

  let whereClause = '';
  const params: any[] = [userId];
  let paramCount = 2;

  // Role-based filtering
  switch (role) {
    case UserRole.APPLICANT:
      whereClause = 'WHERE applicant_id = $1';
      break;
    case UserRole.LAWYER:
      whereClause = 'WHERE lawyer_id = $1';
      break;
    case UserRole.OFFICER:
      whereClause = 'WHERE officer_id = $1';
      break;
    case UserRole.ADMIN:
      whereClause = ''; // Admin sees all
      params.shift(); // Remove userId from params
      paramCount = 1;
      break;
  }

  // Status filter
  if (status) {
    whereClause += whereClause ? ' AND ' : 'WHERE ';
    whereClause += `status = $${paramCount}`;
    params.push(status);
    paramCount++;
  }

  // Get total count
  const countResult = await query(
    `SELECT COUNT(*) FROM cases ${whereClause}`,
    params
  );
  const total = parseInt(countResult.rows[0].count);

  // Get cases
  params.push(limit, offset);
  const result = await query(
    `SELECT * FROM cases ${whereClause}
     ORDER BY created_at DESC
     LIMIT $${paramCount} OFFSET $${paramCount + 1}`,
    params
  );

  return { cases: result.rows, total };
}

/**
 * Update case
 */
export async function updateCase(
  caseId: string,
  updates: Partial<Case>
): Promise<Case> {
  const fields: string[] = [];
  const values: any[] = [];
  let paramCount = 1;

  Object.entries(updates).forEach(([key, value]) => {
    if (key !== 'id' && key !== 'case_number' && key !== 'created_at' && key !== 'updated_at') {
      fields.push(`${key} = $${paramCount}`);
      values.push(value);
      paramCount++;
    }
  });

  values.push(caseId);

  const result = await query(
    `UPDATE cases 
     SET ${fields.join(', ')}, updated_at = NOW()
     WHERE id = $${paramCount}
     RETURNING *`,
    values
  );

  return result.rows[0];
}

/**
 * Delete case
 */
export async function deleteCase(caseId: string): Promise<void> {
  await query('DELETE FROM cases WHERE id = $1', [caseId]);
}

/**
 * Get case status history
 */
export async function getCaseStatusHistory(caseId: string): Promise<any[]> {
  const result = await query(
    `SELECT csh.*, u.email as changed_by_email
     FROM case_status_history csh
     LEFT JOIN users u ON csh.changed_by = u.id
     WHERE csh.case_id = $1
     ORDER BY csh.changed_at DESC`,
    [caseId]
  );
  
  return result.rows;
}

/**
 * Add case note
 */
export async function addCaseNote(noteData: {
  case_id: string;
  user_id: string;
  note_type: string;
  content: string;
  is_private?: boolean;
}): Promise<any> {
  const result = await query(
    `INSERT INTO case_notes (case_id, user_id, note_type, content, is_private)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [noteData.case_id, noteData.user_id, noteData.note_type, noteData.content, noteData.is_private || false]
  );
  
  return result.rows[0];
}

/**
 * Get case notes
 */
export async function getCaseNotes(caseId: string, userId: string, userRole: UserRole): Promise<any[]> {
  let whereClause = 'WHERE case_id = $1';
  
  // Non-admin users can't see private notes from others
  if (userRole !== UserRole.ADMIN) {
    whereClause += ' AND (is_private = FALSE OR user_id = $2)';
  }
  
  const result = await query(
    `SELECT cn.*, u.email as user_email, up.first_name, up.last_name
     FROM case_notes cn
     LEFT JOIN users u ON cn.user_id = u.id
     LEFT JOIN user_profiles up ON u.id = up.user_id
     ${whereClause}
     ORDER BY cn.created_at DESC`,
    userRole !== UserRole.ADMIN ? [caseId, userId] : [caseId]
  );
  
  return result.rows;
}

/**
 * Assign case to lawyer
 */
export async function assignLawyer(caseId: string, lawyerId: string): Promise<Case> {
  const result = await query(
    `UPDATE cases SET lawyer_id = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [lawyerId, caseId]
  );
  
  return result.rows[0];
}

/**
 * Assign case to officer
 */
export async function assignOfficer(caseId: string, officerId: string): Promise<Case> {
  const result = await query(
    `UPDATE cases SET officer_id = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [officerId, caseId]
  );
  
  return result.rows[0];
}

/**
 * Get case summary with user details
 */
export async function getCaseSummary(caseId: string): Promise<any> {
  const result = await query(
    `SELECT 
      c.*,
      a.email as applicant_email,
      ap.first_name as applicant_first_name,
      ap.last_name as applicant_last_name,
      l.email as lawyer_email,
      lp.first_name as lawyer_first_name,
      lp.last_name as lawyer_last_name,
      o.email as officer_email,
      op.first_name as officer_first_name,
      op.last_name as officer_last_name
     FROM cases c
     LEFT JOIN users a ON c.applicant_id = a.id
     LEFT JOIN user_profiles ap ON a.id = ap.user_id
     LEFT JOIN users l ON c.lawyer_id = l.id
     LEFT JOIN user_profiles lp ON l.id = lp.user_id
     LEFT JOIN users o ON c.officer_id = o.id
     LEFT JOIN user_profiles op ON o.id = op.user_id
     WHERE c.id = $1`,
    [caseId]
  );
  
  return result.rows[0] || null;
}

/**
 * Get case statistics
 */
export async function getCaseStatistics(userId?: string, role?: UserRole): Promise<any> {
  let whereClause = '';
  const params: any[] = [];

  if (userId && role) {
    switch (role) {
      case UserRole.APPLICANT:
        whereClause = 'WHERE applicant_id = $1';
        params.push(userId);
        break;
      case UserRole.LAWYER:
        whereClause = 'WHERE lawyer_id = $1';
        params.push(userId);
        break;
      case UserRole.OFFICER:
        whereClause = 'WHERE officer_id = $1';
        params.push(userId);
        break;
    }
  }

  const result = await query(
    `SELECT 
      COUNT(*) as total,
      COUNT(*) FILTER (WHERE status = 'draft') as draft,
      COUNT(*) FILTER (WHERE status = 'submitted') as submitted,
      COUNT(*) FILTER (WHERE status = 'under_review') as under_review,
      COUNT(*) FILTER (WHERE status = 'approved') as approved,
      COUNT(*) FILTER (WHERE status = 'rejected') as rejected,
      COUNT(*) FILTER (WHERE status IN ('submitted', 'under_review') AND filing_deadline < NOW() + INTERVAL '30 days') as urgent
     FROM cases ${whereClause}`,
    params
  );
  
  // Calculate approval rate
  const stats = result.rows[0];
  const totalDecided = parseInt(stats.approved || 0) + parseInt(stats.rejected || 0);
  const approvalRate = totalDecided > 0 
    ? Math.round((parseInt(stats.approved || 0) / totalDecided) * 100) 
    : 0;
  
  return {
    total: parseInt(stats.total || 0),
    byStatus: {
      draft: parseInt(stats.draft || 0),
      submitted: parseInt(stats.submitted || 0),
      under_review: parseInt(stats.under_review || 0),
      approved: parseInt(stats.approved || 0),
      rejected: parseInt(stats.rejected || 0)
    },
    urgent: parseInt(stats.urgent || 0),
    approvalRate
  };
}

/**
 * Reassign cases from one lawyer to another (for load balancing)
 */
export async function reassignCases(fromLawyerId: string, toLawyerId: string, caseIds?: string[]): Promise<number> {
  let query_text = `UPDATE cases SET lawyer_id = $1, updated_at = NOW() WHERE lawyer_id = $2`;
  const params: any[] = [toLawyerId, fromLawyerId];
  
  if (caseIds && caseIds.length > 0) {
    query_text += ` AND id = ANY($3)`;
    params.push(caseIds);
  }
  
  const result = await query(query_text, params);
  return result.rowCount || 0;
}

import { z } from 'zod';
import { CaseType, CaseStatus, DocumentType } from '../types/index.js';

// Email validation
export const emailSchema = z.string().email('Invalid email address');

// Password validation - SIMPLIFIED (minimum 6 characters)
export const passwordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters');

// User registration schema.
//
// The caller never chooses its own role: a self-registered account is an
// ordinary user, and its organisation-scoped role is assigned server-side.
// Names arrive as first/last (what the form collects); `full_name` is still
// accepted for older clients and split.
const nameSchema = z.string().trim().min(1).max(255);

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    first_name: nameSchema.optional(),
    last_name: nameSchema.optional(),
    full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(255).optional(),
    org_name: z.string().trim().max(255).optional(),
    phone_number: z.string().optional(),
    nationality: z.string().optional(),
  })
  .transform((data) => {
    let first = data.first_name;
    let last = data.last_name;
    if (!first && data.full_name) {
      const [head, ...rest] = data.full_name.split(/\s+/);
      first = head;
      last = rest.join(' ') || undefined;
    }
    return { ...data, first_name: first, last_name: last };
  })
  .refine((data) => Boolean(data.first_name), {
    message: 'A name is required',
    path: ['first_name'],
  });

export type RegisterInput = z.infer<typeof registerSchema>;

// Login schema
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

// Case creation schema
export const createCaseSchema = z.object({
  country_of_origin: z.string().optional(),
  case_type: z.nativeEnum(CaseType),
  notes: z.string().optional(),
});

// Case update schema
export const updateCaseSchema = z.object({
  status: z.nativeEnum(CaseStatus).optional(),
  lawyer_id: z.string().uuid().optional(),
  officer_id: z.string().uuid().optional(),
  country_of_origin: z.string().optional(),
  filing_deadline: z.string().optional(),
  interview_date: z.string().optional(),
  notes: z.string().optional(),
});

// Document upload schema
export const documentUploadSchema = z.object({
  case_id: z.string().uuid(),
  document_type: z.nativeEnum(DocumentType),
});

// AI query schema
export const aiQuerySchema = z.object({
  query_text: z.string().min(1, 'Query text is required').max(5000),
  case_id: z.string().uuid().optional(),
  language: z.string().default('en'),
});

// Pagination schema
export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  sort: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
});

// UUID validation
export const uuidSchema = z.string().uuid('Invalid UUID format');

/**
 * Validate data against a schema
 */
// Output type is inferred separately from input so schemas with a
// `.transform()` (registration) validate to their transformed shape.
export function validate<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, data: unknown): { success: boolean; data?: T; errors?: string[] } {
  try {
    const validated = schema.parse(data);
    return { success: true, data: validated };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        errors: error.errors.map(e => `${e.path.join('.')}: ${e.message}`),
      };
    }
    return { success: false, errors: ['Validation failed'] };
  }
}

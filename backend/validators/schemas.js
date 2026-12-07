import { z } from 'zod';
import path from 'path';

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Must be a valid 24-character ObjectId');

export const githubUrlSchema = z
  .string()
  .trim()
  .regex(
    /^(?:https:\/\/github\.com\/|git@github\.com:)[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/,
    'Must be a valid GitHub repository URL'
  );

export const safeRelPathSchema = z
  .string()
  .trim()
  .min(1, 'File path is required')
  .max(500, 'File path is too long')
  .refine(
    (val) => !val.includes('\0') && !path.isAbsolute(val) && !val.split(/[\\/]/).includes('..'),
    'Invalid relative file path'
  );

export const threadIdSchema = z
  .string()
  .trim()
  .min(1, 'threadId is required')
  .max(128, 'threadId is too long')
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid threadId format');

// Auth schemas
export const authSignupSchema = {
  body: z.object({
    name: z.string().trim().min(1).max(100).optional(),
    email: z.string().trim().email('Valid email is required').toLowerCase(),
    password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  }),
};

export const authLoginSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email is required').toLowerCase(),
    password: z.string().min(1, 'Password is required').max(128),
  }),
};

export const authUpdateProfileSchema = {
  body: z.object({
    name: z.string().trim().min(1, 'Name is required').max(100).optional(),
    email: z.string().trim().email('Valid email is required').toLowerCase().optional(),
  }),
};

// Project schemas
export const projectIdParamsSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

export const createProjectSchema = {
  body: z.object({
    name: z.string().trim().min(1, 'Project name is required').max(120),
    githubUrl: z.string().trim().url('Valid GitHub URL is required'),
    description: z.string().trim().max(1000).optional(),
    status: z.enum(['active', 'archived', 'completed']).optional(),
  }),
};

export const updateProjectSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
  body: z.object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    githubUrl: z.string().trim().url('Valid GitHub URL is required').optional(),
    status: z.enum(['active', 'archived', 'completed']).optional(),
  }),
};

// Repository schemas
export const importRepoSchema = {
  body: z.object({
    projectId: objectIdSchema,
    url: githubUrlSchema,
  }),
};

export const getReposSchema = {
  query: z.object({
    projectId: objectIdSchema,
  }),
};

export const repoIdParamsSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

export const repoFileContentSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
  query: z.object({
    path: safeRelPathSchema,
  }),
};

export const repoSearchSchema = {
  params: z.object({ id: objectIdSchema }),
  query: z.object({
    q: z.string().trim().min(1).max(200),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  }),
};

export const repoDirectorySchema = {
  params: z.object({ id: objectIdSchema }),
  query: z.object({
    path: safeRelPathSchema.optional().default('.'),
  }),
};

export const repoGitCheckoutSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    branch: z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9._/-]+$/, 'Invalid branch name'),
    create: z.boolean().optional(),
  }),
};

export const repoGitCommitSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    message: z.string().trim().min(1, 'Commit message is required').max(500),
    files: z.array(safeRelPathSchema).max(200).optional(),
  }),
};

// GitHub schemas
export const githubImportSchema = {
  body: z.object({
    name: z.string().trim().min(1).max(200),
    owner: z.string().trim().min(1).max(200),
    url: z.string().trim().url().optional(),
    clone_url: githubUrlSchema,
    projectId: objectIdSchema.optional(),
    projectName: z.string().trim().min(1).max(120).optional(),
  }),
};

// Workspace schemas
export const startWorkflowSchema = {
  body: z.object({
    projectId: objectIdSchema,
    repositoryId: objectIdSchema.nullable().optional(),
    prompt: z.string().trim().min(1, 'prompt is required').max(20000),
    threadId: threadIdSchema.optional(),
  }),
};

export const threadIdParamsSchema = {
  params: z.object({
    threadId: threadIdSchema,
  }),
};

export const executionHistoryParamsSchema = {
  params: z.object({ executionId: threadIdSchema }),
};

export const approveWorkflowSchema = {
  params: z.object({
    threadId: threadIdSchema,
  }),
  body: z.object({
    decision: z.enum(['approved', 'rejected', 'modified']),
    feedback: z.string().trim().max(5000).nullable().optional(),
    deliveryMode: z.enum(['workspace', 'github']).optional().default('workspace'),
  }),
};

export const executionParamsSchema = {
  params: z.object({
    projectId: objectIdSchema,
    executionId: threadIdSchema,
  }),
};

export const changeItemParamsSchema = {
  params: z.object({
    projectId: objectIdSchema,
    executionId: threadIdSchema,
    changeId: objectIdSchema,
  }),
};

import { z } from 'zod'

export const CursorSchema = z.string().optional()

export const PaginationSchema = z.object({
  cursor: CursorSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
})

export type Pagination = z.infer<typeof PaginationSchema>
export type ApiError = z.infer<typeof ApiErrorSchema>

export type Page<T> = {
  data: T[]
  meta: {
    nextCursor: string | null
    total?: number
  }
}

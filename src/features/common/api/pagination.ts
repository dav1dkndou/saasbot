import { NextRequest } from 'next/server'
import { getNumberParam, parseQueryParams } from './validation'

type QueryRange = {
  from: number
  to: number
}

type RangeCapableQueryBuilder<TResult> = {
  range: (from: number, to: number) => TResult
}

export interface PaginationParams {
  limit: number
  offset: number
  page: number
}

export interface PaginationMeta {
  total: number
  limit: number
  offset: number
  page: number
  totalPages: number
  hasMore: boolean
  hasPrev: boolean
}

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100
const DEFAULT_PAGE = 1
const OFFSET_NOT_PROVIDED = -1

const clamp = (value: number, min: number, max: number): number => {
  return Math.min(Math.max(value, min), max)
}

const normalizeLimit = (value: number): number => {
  return clamp(value, 1, MAX_LIMIT)
}

const normalizePage = (value: number): number => {
  return Math.max(DEFAULT_PAGE, value)
}

const offsetToPage = (offset: number, limit: number): number => {
  return Math.floor(offset / limit) + 1
}

const getOffset = (rawOffset: number, page: number, limit: number): number => {
  if (rawOffset >= 0) {
    return rawOffset
  }

  return (normalizePage(page) - 1) * limit
}

export function getPaginationParams(request: NextRequest): PaginationParams {
  const params = parseQueryParams(request.url)
  const limit = normalizeLimit(getNumberParam(params, 'limit', DEFAULT_LIMIT))
  const page = getNumberParam(params, 'page', DEFAULT_PAGE)
  const rawOffset = getNumberParam(params, 'offset', OFFSET_NOT_PROVIDED)
  const offset = getOffset(rawOffset, page, limit)

  return {
    limit,
    offset,
    page: offsetToPage(offset, limit),
  }
}

export function createPaginationMeta(total: number, params: PaginationParams): PaginationMeta {
  const totalPages = Math.ceil(total / params.limit)

  return {
    total,
    limit: params.limit,
    offset: params.offset,
    page: params.page,
    totalPages,
    hasMore: params.offset + params.limit < total,
    hasPrev: params.offset > 0,
  }
}

export function getQueryRange(params: PaginationParams): QueryRange {
  return {
    from: params.offset,
    to: params.offset + params.limit - 1,
  }
}

export function applyPagination<TResult>(
  queryBuilder: RangeCapableQueryBuilder<TResult>,
  params: PaginationParams
): TResult {
  const range = getQueryRange(params)
  return queryBuilder.range(range.from, range.to)
}

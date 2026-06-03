export {
  successResponse,
  errorResponse,
  paginatedResponse,
  HttpStatus,
  type ApiResponse,
  type ResponseMeta,
  type PaginationMeta as ResponsePaginationMeta,
} from './api/response'

export type {
  EntityId,
  Timestamp,
  SortOrder,
  BaseEntity,
  UserOwned,
  StoreOwned,
  PaginationInfo,
  ListResult,
  FilterParams,
  PaymentStatus,
  OrderStatus,
  SubscriptionStatus,
} from './types'

export {
  authKeys,
  bankAccountKeys,
  botKeys,
  customerKeys,
  dashboardKeys,
  notificationKeys,
  planKeys,
  productKeys,
  profileKeys,
  storefrontKeys,
  storeKeys,
  subscriptionKeys,
  superAdminKeys,
  transactionKeys,
  withdrawalKeys,
} from './api/query-keys'

export {
  handleApiError,
  extractErrorMessage,
  isHttpError,
  isAuthError,
  isForbiddenError,
  isNotFoundError,
  isRateLimitError,
  isServerError,
  type ApiErrorResponse,
} from './api/client-error-handler'

export {
  withErrorHandler,
  compose,
  ApiError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  DatabaseError,
  RateLimitError,
} from './api/error-handler'

export {
  validateRequired,
  validateEmail,
  validateUUID,
  validateNumeric,
  validatePositive,
  validateLength,
  validateEnum,
  parseBody,
  parseQueryParams,
  getStringParam,
  getNumberParam,
  getBooleanParam,
} from './api/validation'

export {
  getPaginationParams,
  createPaginationMeta,
  getQueryRange,
  applyPagination,
  type PaginationParams,
  type PaginationMeta,
} from './api/pagination'

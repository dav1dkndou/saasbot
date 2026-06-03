import { ValidationError } from './error-handler'

type QueryParams = Record<string, string>
type Primitive = string | number | boolean | null | undefined

const DEFAULT_FIELD_NAME = 'value'
const DEFAULT_ID_FIELD_NAME = 'ID'
const DEFAULT_STRING_PARAM = ''
const DEFAULT_BOOLEAN_PARAM = false

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const isMissingRequiredValue = (value: Primitive): boolean => {
    return value === undefined || value === null || value === ''
}

const ensureNumber = (value: string, fieldName: string): number => {
    const parsed = Number(value)
    if (Number.isNaN(parsed)) {
        throw new ValidationError(`${fieldName} must be a number`)
    }

    return parsed
}

export function validateRequired<T extends object>(params: T, fields: Array<keyof T>): void {
    const missingFields = fields.filter((field) => {
        const value = params[field] as Primitive
        return isMissingRequiredValue(value)
    })

    if (missingFields.length > 0) {
        throw new ValidationError(`Missing required fields: ${missingFields.map(String).join(', ')}`)
    }
}

export function validateEmail(email: string): void {
    if (!EMAIL_REGEX.test(email)) {
        throw new ValidationError('Invalid email format')
    }
}

export function validateUUID(value: string, fieldName: string = DEFAULT_ID_FIELD_NAME): void {
    if (!UUID_REGEX.test(value)) {
        throw new ValidationError(`Invalid ${fieldName} format`)
    }
}

export function validateNumeric(value: string, fieldName: string = DEFAULT_FIELD_NAME): number {
    return ensureNumber(value, fieldName)
}

export function validatePositive(value: number, fieldName: string = DEFAULT_FIELD_NAME): void {
    if (value <= 0) {
        throw new ValidationError(`${fieldName} must be positive`)
    }
}

export function validateLength(
    value: string,
    min: number,
    max: number,
    fieldName: string = DEFAULT_FIELD_NAME,
): void {
    if (value.length < min || value.length > max) {
        throw new ValidationError(`${fieldName} must be between ${min} and ${max} characters`)
    }
}

export function validateEnum<T extends string>(
    value: string,
    allowedValues: readonly T[],
    fieldName: string = DEFAULT_FIELD_NAME,
): T {
    if (!allowedValues.includes(value as T)) {
        throw new ValidationError(`${fieldName} must be one of: ${allowedValues.join(', ')}`)
    }

    return value as T
}

export async function parseBody<T>(request: Request): Promise<T> {
    try {
        return (await request.json()) as T
    } catch {
        throw new ValidationError('Invalid JSON body')
    }
}

export function parseQueryParams(url: string | URL): QueryParams {
    const urlObject = typeof url === 'string' ? new URL(url) : url
    const params: QueryParams = {}

    urlObject.searchParams.forEach((value, key) => {
        params[key] = value
    })

    return params
}

export function getStringParam(
    params: QueryParams,
    key: string,
    defaultValue: string = DEFAULT_STRING_PARAM,
): string {
    return params[key] ?? defaultValue
}

export function getNumberParam(params: QueryParams, key: string, defaultValue: number): number {
    const value = params[key]
    if (!value) {
        return defaultValue
    }

    const parsed = Number(value)
    return Number.isNaN(parsed) ? defaultValue : parsed
}

export function getBooleanParam(
    params: QueryParams,
    key: string,
    defaultValue: boolean = DEFAULT_BOOLEAN_PARAM,
): boolean {
    const value = params[key]
    if (!value) {
        return defaultValue
    }

    return value === 'true' || value === '1'
}

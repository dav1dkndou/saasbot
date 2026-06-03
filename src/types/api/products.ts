export type ExportFileData = Blob
export type ExportFilename = string

export interface ApiErrorResponse {
  success: boolean
  error?: string
}

export interface ProductExportResponse {
  success: ApiErrorResponse['success']
  data?: ExportFileData
  filename?: ExportFilename
  error?: ApiErrorResponse['error']
}

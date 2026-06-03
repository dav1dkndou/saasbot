export type ApiMessage = string;

export interface ApiResponse<T> {
  success: boolean;
  message?: ApiMessage;
  data: T;
}

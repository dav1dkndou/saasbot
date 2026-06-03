import { apiInstance } from '@/lib/axios';

export type SendMessageType = 'text' | 'promotional' | 'reminder';

export interface SendMessageParams {
  telegram_user_id: string;
  message: string;
  message_type: SendMessageType;
}

export interface SendMessageResponse {
  success: boolean;
  message?: string;
  error?: string;
}

const SEND_MESSAGE_ENDPOINT = '/api/customers/send-message';

const assertSendMessageSuccess = (response: SendMessageResponse): void => {
  if (!response.success && response.error) {
    throw new Error(response.error);
  }
};

export async function sendMessage(params: SendMessageParams): Promise<SendMessageResponse> {
  const { data } = await apiInstance.post<SendMessageResponse>(SEND_MESSAGE_ENDPOINT, params);
  assertSendMessageSuccess(data);
  return data;
}

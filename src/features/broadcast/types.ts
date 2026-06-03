export type BroadcastId = string;
export type BotId = string;
export type UnixTimestampMs = number;

export type BroadcastStatus = 'processing' | 'completed' | 'already_processing';

export interface FailedBroadcastCustomer {
  id: number;
  name: string;
  error: string;
}

export interface BroadcastParams {
  message: string;
  image_url?: string;
  send_separately?: boolean;
  bot_id: BotId;
  broadcast_id?: BroadcastId;
  client_timestamp?: UnixTimestampMs;
}

export interface BroadcastResult {
  success: boolean;
  broadcast_id?: BroadcastId;
  status?: BroadcastStatus;
  sent_count: number;
  failed_count: number;
  total_customers: number;
  failed_customers?: FailedBroadcastCustomer[];
}

export interface UploadImageResult {
  url: string;
}

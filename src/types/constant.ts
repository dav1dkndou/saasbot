export interface Feature {
  icon: string;
  title: string;
  description: string;
  color: string;
}

export interface Step {
  icon: string;
  title: string;
  description: string;
  details: string;
  color: string;
}

export interface ChatMessageStyles {
  container: string;
  sender: string;
  message: string;
}

export type ChatMessageType = 'customer' | 'bot' | 'success';

export interface ChatMessageProduct {
  name: string;
  price: string;
  stock: string;
  button: string;
}

export interface ChatMessagePayment {
  text: string;
  qr: string;
  expired: string;
}

export interface ChatMessageDelivery {
  title: string;
  email: string;
  password: string;
}

export interface ChatMessage {
  sender: string;
  type: ChatMessageType;
  message: string;
  style: ChatMessageStyles;
  submessage?: string;
  buttons?: string[];
  product?: ChatMessageProduct;
  payment?: ChatMessagePayment;
  delivery?: ChatMessageDelivery;
}

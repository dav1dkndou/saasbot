import { type QueryObserverResult } from '@tanstack/react-query';

type RefetchFn<TData> = () => Promise<QueryObserverResult<TData, Error>>;

export interface StoreData {
  store: {
    id: string;
    name: string;
    logo_url: string | null;
  };
  bot: {
    username: string;
    telegram_link: string;
  };
}

export interface StoreContextType {
  storeData: StoreData | null;
  loading: boolean;
  error: Error | null;
  refetch: RefetchFn<StoreData>;
}

export interface Store {
  id: string;
  name: string;
  slug: string;
  description?: string;
}

export interface PaymentMethod {
  id: string;
  name: string;
  code: string;
  enabled: boolean;
}

export interface StorefrontContextType {
  paymentMethods: PaymentMethod[] | null;
  loading: boolean;
  error: Error | null;
  refetch: RefetchFn<PaymentMethod[]>;
}

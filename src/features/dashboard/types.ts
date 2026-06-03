type EntityId = string;
type Slug = string;
type CurrencyAmount = number;
type Quantity = number;
type VariantId = string | undefined;

export interface DashboardStats {
  totalOrders: number;
  totalRevenue: CurrencyAmount;
  pendingOrders: number;
  completedOrders: number;
}

export interface BotStats {
  active: number;
  inactive: number;
  total: number;
}

export interface CartItem {
  productId: EntityId;
  productName: string;
  productImage?: string;
  variantId?: string;
  variantName?: string;
  price: CurrencyAmount;
  quantity: Quantity;
  stock: Quantity;
}

export type CartItemInput = Omit<CartItem, 'quantity'> & {
  quantity?: Quantity;
};

export type ToggleCartOpen = (open: boolean) => void;
export type AddCartItem = (item: CartItemInput) => void;
export type RemoveCartItem = (productId: EntityId, variantId?: VariantId) => void;
export type UpdateCartItemQuantity = (
  productId: EntityId,
  quantity: Quantity,
  variantId?: VariantId,
) => void;

export interface CartContextType {
  items: CartItem[];
  storeSlug: Slug;
  isOpen: boolean;
  setIsOpen: ToggleCartOpen;
  addItem: AddCartItem;
  removeItem: RemoveCartItem;
  updateQuantity: UpdateCartItemQuantity;
  clearCart: () => void;
  getTotal: () => CurrencyAmount;
  getItemCount: () => number;
}

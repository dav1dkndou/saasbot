import { createServiceRoleSupabase } from '@/lib/supabase'
import { NotFoundError, PaginationParams } from '@/features/common'
import { botsService } from '@/services/bots'

const TABLE_ORDERS = 'orders'
const TABLE_CUSTOMERS = 'customers'
const ERROR_FETCH_CUSTOMER_ORDERS = 'Failed to fetch customer orders'
const ERROR_FETCH_CUSTOMERS = 'Failed to fetch customers'
const ERROR_UPDATE_BALANCE = 'Failed to update balance'
const CUSTOMER_SELECT_FIELDS = `
  id,
  telegram_id,
  first_name,
  last_name,
  username,
  balance,
  total_orders,
  total_spent,
  last_interaction,
  created_at
`

export interface Customer {
  id: string
  telegram_id: number
  first_name: string | null
  last_name: string | null
  username: string | null
  balance: number
  total_orders: number
  total_spent: number
  last_interaction: string | null
  created_at: string
}

export interface CustomerListResult {
  data: Customer[]
  total: number
  limit: number
  offset: number
}

export class CustomersService {
  private supabase = createServiceRoleSupabase()

  private nowIso(): string {
    return new Date().toISOString()
  }

  private async getStoreIdsByBotToken(botToken: string): Promise<string[]> {
    const result = await botsService.validateBotAccess(botToken)

    if (!result.success || !result.data) {
      throw new NotFoundError('Bot')
    }

    if (result.data.storeIds.length === 0) {
      throw new NotFoundError('No stores found for this bot')
    }

    return result.data.storeIds
  }

  private async getUniqueCustomerIdsFromOrders(storeIds: string[]): Promise<string[]> {
    const { data: orderCustomers, error } = await this.supabase
      .from(TABLE_ORDERS)
      .select('customer_id')
      .in('store_id', storeIds)
      .not('customer_id', 'is', null)

    if (error) {
      console.error('[CustomerService] Error fetching order customers:', error)
      throw new Error(ERROR_FETCH_CUSTOMER_ORDERS)
    }

    return [...new Set(orderCustomers?.map(c => c.customer_id).filter(Boolean))]
  }

  private async getCustomersCount(customerIds: string[]): Promise<number> {
    const { count } = await this.supabase
      .from(TABLE_CUSTOMERS)
      .select('id', { count: 'exact', head: true })
      .in('id', customerIds)

    return count || 0
  }

  async getCustomersByBotToken(
    botToken: string,
    pagination: PaginationParams
  ): Promise<CustomerListResult> {
    const storeIds = await this.getStoreIdsByBotToken(botToken)
    const uniqueCustomerIds = await this.getUniqueCustomerIdsFromOrders(storeIds)

    if (uniqueCustomerIds.length === 0) {
      return {
        data: [],
        total: 0,
        limit: pagination.limit,
        offset: pagination.offset,
      }
    }

    const { data: customers, error: customersError } = await this.supabase
      .from(TABLE_CUSTOMERS)
      .select(CUSTOMER_SELECT_FIELDS)
      .in('id', uniqueCustomerIds)
      .order('created_at', { ascending: false })
      .range(pagination.offset, pagination.offset + pagination.limit - 1)

    if (customersError) {
      console.error('[CustomerService] Error fetching customers:', customersError)
      throw new Error(ERROR_FETCH_CUSTOMERS)
    }

    const count = await this.getCustomersCount(uniqueCustomerIds)

    return {
      data: customers || [],
      total: count,
      limit: pagination.limit,
      offset: pagination.offset,
    }
  }

  async getCustomerById(customerId: string): Promise<Customer> {
    const { data: customer, error } = await this.supabase
      .from(TABLE_CUSTOMERS)
      .select('*')
      .eq('id', customerId)
      .single()

    if (error || !customer) {
      throw new NotFoundError('Customer')
    }

    return customer
  }

  async getCustomerByTelegramId(telegramId: number): Promise<Customer | null> {
    const { data: customer, error } = await this.supabase
      .from(TABLE_CUSTOMERS)
      .select('*')
      .eq('telegram_id', telegramId)
      .single()

    if (error || !customer) {
      return null
    }

    return customer
  }

  async updateBalance(customerId: string, newBalance: number): Promise<void> {
    const { error } = await this.supabase
      .from(TABLE_CUSTOMERS)
      .update({
        balance: newBalance,
        last_interaction: this.nowIso(),
      })
      .eq('id', customerId)

    if (error) {
      console.error('[CustomerService] Error updating balance:', error)
      throw new Error(ERROR_UPDATE_BALANCE)
    }
  }

  async addBalance(customerId: string, amount: number): Promise<void> {
    const customer = await this.getCustomerById(customerId)
    await this.updateBalance(customerId, customer.balance + amount)
  }

  async deductBalance(customerId: string, amount: number): Promise<void> {
    const customer = await this.getCustomerById(customerId)
    const newBalance = Math.max(0, customer.balance - amount)
    await this.updateBalance(customerId, newBalance)
  }
}

export const customerServerService = new CustomersService()
export const customersService = new CustomersService()

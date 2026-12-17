export type UserRole = 'Owner' | 'Staff';
export type AccountStatus = 'Active' | 'Inactive';

export type OrderStatus =
  | 'Received'
  | 'Washing'
  | 'Drying'
  | 'Ready for Pickup'
  | 'Released';

export type PaymentMethod = 'Cash' | 'GCash' | 'Maya';
export type PaymentStatus = 'Unpaid' | 'Partially Paid' | 'Fully Paid';

export type LaundryType =
  | 'Regular Clothes'
  | 'Comforter'
  | 'Blankets'
  | 'Pillowcases'
  | 'Curtains'
  | 'Towels'
  | 'Special Request';

export type ServiceType =
  | 'Wash & Dry'
  | 'Wash, Dry & Fold'
  | 'Wash Only'
  | 'Dry Only'
  | 'Comforter / Heavy Wash'
  | 'Press / Iron';

export interface PublicUser {
  user_id: number;
  username: string;
  full_name: string;
  user_role: UserRole;
  account_status: AccountStatus;
  failed_attempts: number;
  is_locked: boolean;
  created_at: string;
}

export interface Customer {
  customer_id: number;
  customer_code: string;
  customer_name: string;
  contact_number: string;
  address: string;
  date_registered: string;
}

export interface ServiceRate {
  rate_id: number;
  service_type: ServiceType;
  laundry_type: LaundryType;
  rate_per_kg: number;
  min_weight_kg: number;
  description: string;
}

export interface PaymentRecord {
  payment_id: number;
  order_id: number;
  recorded_by: number;
  recorded_by_name: string;
  payment_amount: number;
  payment_date: string;
  payment_method: PaymentMethod;
  reference_number: string;
  payment_status: PaymentStatus;
}

export interface OrderStatusHistoryItem {
  status_id: number;
  order_id: number;
  updated_by: number;
  updated_by_name: string;
  previous_status: OrderStatus | null;
  new_status: OrderStatus;
  update_date: string;
}

export interface LaundryOrder {
  order_id: number;
  order_number: string;
  customer_id: number;
  customer_name: string;
  customer_code: string;
  contact_number: string;
  created_by: number;
  created_by_name: string;
  order_date: string;
  laundry_type: LaundryType;
  service_type: ServiceType;
  laundry_weight: number;
  unit_rate: number;
  total_amount: number;
  amount_paid: number;
  remaining_balance: number;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  notes: string;
  payments?: PaymentRecord[];
  status_history?: OrderStatusHistoryItem[];
}

export interface AuditLog {
  log_id: number;
  user_id: number;
  username: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  timestamp: string;
}

export interface BackupSummary {
  backup_id: string;
  filename: string;
  created_at: string;
  created_by: string;
  counts: {
    customers: number;
    orders: number;
    payments: number;
    users: number;
  };
  size_bytes: number;
}

export interface SalesReportData {
  period: 'Daily' | 'Weekly' | 'Monthly';
  start_date: string;
  end_date: string;
  total_payments_collected: number;
  total_orders: number;
  total_order_value: number;
  total_outstanding_balance: number;
  by_method: {
    Cash: number;
    GCash: number;
    Maya: number;
  };
  by_service: Array<{
    service_type: string;
    orders: number;
    revenue: number;
  }>;
  daily_breakdown: Array<{
    date: string;
    label: string;
    collected: number;
    orders: number;
  }>;
  transactions: Array<{
    payment_id: number;
    order_number: string;
    customer_name: string;
    payment_amount: number;
    payment_method: PaymentMethod;
    payment_status: PaymentStatus;
    payment_date: string;
    recorded_by_name: string;
  }>;
}

export interface PublicOrderTrackResult {
  order_number: string;
  customer_first_name: string;
  order_date: string;
  laundry_type: LaundryType;
  service_type: ServiceType;
  laundry_weight: number;
  total_amount: number;
  amount_paid: number;
  remaining_balance: number;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  status_history: Array<{
    new_status: OrderStatus;
    update_date: string;
  }>;
}

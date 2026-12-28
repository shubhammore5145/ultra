export type Role = 'admin' | 'cashier' | 'staff';

export interface UserData {
  uid: string;
  email: string;
  loginId?: string;
  staffId?: string;
  displayName: string;
  role: Role;
  shopId: string;
  permissions?: string[];
  permissionsConfigured?: boolean;
}

export interface Shop {
  shopId: string;
  shopName?: string;
  name: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  gstNumber: string;
  upiId?: string;
  plan?: 'free' | 'pro';
  planExpiry?: string; // ISO String date for subscription expiry
  settings: {
    invoicePrefix: string;
    currency: string;
    taxEnabled: boolean;
  };
}

export interface ProductVariant {
  id: string;
  name: string; // e.g. "150 gm", "500 gm", "1 kg", "1 Liter"
  unit?: string;
  barcode?: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  stock: number;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  subcategory?: string;
  brand: string;
  manufacturer?: string;
  description?: string;
  unit: string;
  weight?: string;
  packaging?: string;
  size?: string;
  source?: string;
  sourceAttribution?: string;
  isVerified?: boolean;
  purchasePrice: number;
  sellingPrice: number;
  wholesalePrice?: number;
  bulkMinQty?: number;
  bulkPrice?: number;
  mrp: number;
  discount?: number;
  gst: number;
  hsnCode?: string;
  stock: number;
  minStock: number;
  maxStock?: number;
  reorderQty?: number;
  rackLocation?: string; // e.g. "Rack A-1", "Shelf 3"
  sku: string;
  barcode: string;
  shortCode?: string;
  isLoose?: boolean | number;
  supplierId?: string;
  supplierName?: string;
  batchNumber?: string;
  mfgDate?: string;
  expiryDate?: string;
  status?: 'active' | 'inactive' | 'discontinued';
  imageUrl?: string;
  variants?: ProductVariant[];
  isDeleted?: number | boolean;
  deletedAt?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface ProductCategoryMaster {
  id: string;
  name: string;
  subcategories: string[];
  isCustom?: boolean;
  createdAt?: string;
}

export interface ProductBatchRecord {
  id: string;
  productId: string;
  batchNumber: string;
  mfgDate?: string;
  expiryDate?: string;
  qty: number;
  purchasePrice?: number;
  createdAt: string;
}

export interface ProductHistoryEntry {
  id: string;
  productId: string;
  action: string;
  source?: string;
  summary: string;
  createdAt: string;
}

export type OnlineOrderStatus =
  | 'pending'
  | 'accepted'
  | 'packing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface OnlineOrderItem {
  productId?: string | null;
  name: string;
  unit?: string;
  variantName?: string | null;
  qty: number;
  price: number;
  mrp?: number;
  total: number;
  imageUrl?: string | null;
}

export interface OnlineOrderStatusEntry {
  status: OnlineOrderStatus;
  note?: string;
  byName?: string;
  byRole?: string;
  at: string;
}

export interface OnlineOrder {
  id: string;
  orderNumber: string;
  shopId: string;
  source: 'customer_app' | 'manual';
  customerId?: string | null;
  customerName: string;
  customerPhone: string;
  deliveryType: 'delivery' | 'pickup';
  address?: string;
  landmark?: string;
  paymentMethod: 'cod' | 'upi' | 'udhar' | 'online';
  paymentStatus: 'pending' | 'paid' | 'failed';
  notes?: string;
  items: OnlineOrderItem[];
  itemCount: number;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  status: OnlineOrderStatus;
  assignedStaffName?: string | null;
  rejectionReason?: string | null;
  statusHistory?: OnlineOrderStatusEntry[];
  dateKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem extends Product {
  qty: number;
  variantId?: string;
  variantName?: string;
  rateType?: 'retail' | 'wholesale' | 'bulk';
  originalPrice?: number;
}

export interface Transaction {
  id: string;
  items: CartItem[];
  subtotal: number;
  taxAmount?: number;
  discountAmount?: number;
  totalAmount: number;
  paymentMethod: 'cash' | 'upi' | 'udhar' | 'card' | 'split';
  splitAmounts?: { cash: number; upi: number; udhar: number };
  cashTendered?: number;
  changeReturn?: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  loyaltyPointsRedeemed?: number;
  loyaltyPointsEarned?: number;
  roundOffAmount?: number;
  isDeleted?: number | boolean;
  deletedAt?: string;
  createdAt: string; // ISO string
}

export interface Expense {
  id: string;
  shopId: string;
  category: 'Salary' | 'Electricity' | 'Stock' | 'Rent' | 'Maintenance' | 'Other';
  amount: number;
  description: string;
  date: string; // ISO string
  addedBy: string; // userId
  createdAt: string; // ISO string
}

export interface UdharFollowUp {
  id: string;
  channel: 'call' | 'whatsapp' | 'visit' | 'other';
  note: string;
  promisedDate?: string | null;
  byName?: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  balance: number; // Positive means they owe money (Udhar)
  creditLimit?: number | null;
  nextDueDate?: string | null;
  lastUdharDate?: string | null;
  lastPaymentDate?: string | null;
  lastFollowUpAt?: string | null;
  lastFollowUpNote?: string | null;
  lastFollowUpChannel?: 'call' | 'whatsapp' | 'visit' | 'other' | null;
  followUps?: UdharFollowUp[];
  loyaltyPoints?: number;
  visits?: number;
  totalSpent?: number;
  aadharNumber?: string;
  photoUrl?: string;
  aadharPhotoUrl?: string;
  isDeleted?: number | boolean;
  deletedAt?: string;
  createdAt: string;
}

export interface UdharTransaction {
  id: string;
  customerId: string;
  amount: number;
  type: 'credit' | 'payment'; // credit = gave udhar, payment = received money
  notes: string;
  transactionDate?: string | null;
  dueDate?: string | null;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  shopId?: string;
  uid?: string | null;
  loginId?: string | null;
  name: string;
  phone?: string;
  role: 'Cashier' | 'Helper' | 'Sales' | 'Delivery' | 'Manager' | 'Cleaner' | string;
  salaryType: 'monthly' | 'daily';
  salary: number;
  shiftStart?: string; // HH:MM (24h, IST)
  shiftEnd?: string; // HH:MM (24h, IST)
  joinDate?: string;
  address?: string;
  status: 'active' | 'inactive';
  permissions?: string[];
  permissionsConfigured?: boolean;
  createdAt?: string;
}

export interface StaffAttendance {
  id: string;
  shopId?: string;
  staffId: string;
  staffName?: string;
  date: string; // YYYY-MM-DD
  status: 'present' | 'absent' | 'half_day' | 'paid_leave';
  method?: 'manual' | 'qr_gps' | string;
  qrVerified?: boolean;
  checkInTime?: string;
  checkInLat?: number;
  checkInLng?: number;
  checkInAccuracy?: number;
  distanceMeters?: number;
  checkOutTime?: string;
  checkOutLat?: number;
  checkOutLng?: number;
  checkOutAccuracy?: number;
  checkOutDistanceMeters?: number;
  workMinutes?: number;
  scheduledStart?: string;
  scheduledEnd?: string;
  earlyCheckIn?: boolean;
  earlyOvertimeMinutes?: number;
  lateOvertimeMinutes?: number;
  overtimeMinutes?: number;
  lateArrivalMinutes?: number;
  missedCheckoutNotifiedAt?: string;
  notes?: string;
  createdAt?: string;
}

export interface ShopAttendanceConfig {
  shopId?: string;
  shopName?: string;
  isConfigured: boolean;
  hasQr: boolean;
  hasLocation: boolean;
  qrToken?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  radiusMeters: number;
  addressLabel?: string | null;
  qrGeneratedAt?: string | null;
  updatedAt?: string | null;
}

export interface StaffSalaryPayment {
  id: string;
  shopId?: string;
  staffId: string;
  amount: number;
  type: 'salary' | 'advance' | 'bonus' | 'deduction';
  monthYear: string; // YYYY-MM
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: 'Cash' | 'UPI' | 'Bank';
  notes?: string;
  createdAt?: string;
}

export interface RecycleBinData {
  products: Product[];
  transactions: Transaction[];
  customers: Customer[];
}

// D-Mart Enterprise Extension Types
export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'inward_purchase' | 'outward_sale' | 'return_inward' | 'damaged_loss' | 'expired_loss' | 'audit_adjustment';
  qty: number;
  previousStock: number;
  newStock: number;
  reason?: string;
  referenceId?: string;
  createdAt: string;
}

export interface DamagedItem {
  id: string;
  productId: string;
  productName: string;
  qty: number;
  costPrice: number;
  totalLoss: number;
  reason: 'broken' | 'leaked' | 'expired' | 'rodent_pest' | 'packaging_torn' | 'other';
  notes?: string;
  createdAt: string;
}

export interface SalesReturn {
  id: string;
  originalBillId: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  items: {
    itemIndex?: number;
    productId: string;
    productName: string;
    qty: number;
    purchasedQty?: number;
    sellingPrice: number;
    refundAmount: number;
    condition: 'resellable' | 'damaged';
  }[];
  totalRefund: number;
  refundMethod: 'cash' | 'credit_note' | 'upi';
  reason: string;
  createdAt: string;
}

export interface CashCounterClosing {
  id: string;
  cashierName: string;
  openingCash: number;
  cashSales: number;
  cashReturns: number;
  cashExpenses: number;
  expectedCash: number;
  actualCountedCash: number;
  discrepancy: number; // actual - expected
  notes?: string;
  closedAt: string;
}

export interface SupplierPayment {
  id: string;
  supplierId: string;
  supplierName: string;
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  notes?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  details?: Record<string, any> | null;
  createdAt: string;
}

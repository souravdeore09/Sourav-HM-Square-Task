export interface Order {
  orderId: string;
  customerId: string;
  orderDate: string;
  orderAmount: string;
  status: string;
}

export interface StoredOrder extends Order {
  createdAt: Date;
}

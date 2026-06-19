import { Document } from 'mongoose';

export interface ISimulatorOrder {
  order_id: string;
  symbol: string;
  side: 'buy' | 'sell';
  qty: number;
  type: 'market' | 'limit';
  price: number;
  status: 'filled' | 'pending' | 'canceled';
  timestamp: Date;
}

export interface ISimulatorPosition {
  symbol: string;
  qty: number;
  cost_basis: number;
}

export interface ISimulatorAccount {
  user_id: string;
  account_number: string;
  cash_balance: number;
  positions: ISimulatorPosition[];
  orders: ISimulatorOrder[];
  created_at: Date;
  updated_at: Date;
}

export interface ISimulatorAccountDocument extends ISimulatorAccount, Document {}

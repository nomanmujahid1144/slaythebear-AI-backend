import { Schema, model, Model } from 'mongoose';
import { ISimulatorAccountDocument } from '../types/simulator';

const SimulatorOrderSchema = new Schema({
  order_id: { type: String, required: true },
  symbol: { type: String, required: true },
  side: { type: String, enum: ['buy', 'sell'], required: true },
  qty: { type: Number, required: true },
  type: { type: String, enum: ['market', 'limit'], required: true },
  price: { type: Number, required: true },
  status: { type: String, enum: ['filled', 'pending', 'canceled'], required: true, default: 'filled' },
  timestamp: { type: Date, default: Date.now }
});

const SimulatorPositionSchema = new Schema({
  symbol: { type: String, required: true },
  qty: { type: Number, required: true },
  cost_basis: { type: Number, required: true }
});

const SimulatorAccountSchema = new Schema<ISimulatorAccountDocument>({
  user_id: { type: String, required: true, unique: true, index: true },
  account_number: { type: String, required: true, unique: true },
  cash_balance: { type: Number, required: true, default: 100000 },
  positions: { type: [SimulatorPositionSchema], default: [] },
  orders: { type: [SimulatorOrderSchema], default: [] }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
});

export const SimulatorAccount: Model<ISimulatorAccountDocument> = model<ISimulatorAccountDocument>('SimulatorAccount', SimulatorAccountSchema);
export default SimulatorAccount;

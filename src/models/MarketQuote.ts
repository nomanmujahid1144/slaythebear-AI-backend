import { Schema, model, Document, Model } from 'mongoose';

export interface IMarketQuote {
  symbol: string;
  price: number;
  change_percent: number;
  prev_close: number;
  last_updated: Date;
}

export interface IMarketQuoteDocument extends IMarketQuote, Document {}

const MarketQuoteSchema = new Schema<IMarketQuoteDocument>({
  symbol: { type: String, required: true, unique: true, index: true },
  price: { type: Number, required: true },
  change_percent: { type: Number, required: true, default: 0 },
  prev_close: { type: Number, required: true },
  last_updated: { type: Date, default: Date.now }
});

export const MarketQuote: Model<IMarketQuoteDocument> = model<IMarketQuoteDocument>('MarketQuote', MarketQuoteSchema);
export default MarketQuote;

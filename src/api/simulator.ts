/**
 * Educational paper-trading simulator.
 *
 * Self-contained mock with no connection to any real brokerage, account, or
 * third-party trading service. Balances and orders are fake and exist only
 * for learning.
 */

import { Response, Router } from 'express';
import { simulatorAuthMiddleware, ISimulatorAuthenticatedRequest } from '../middleware/simulatorAuth';
import { SimulatorAccount } from '../models/SimulatorAccount';
import { MarketQuote } from '../models/MarketQuote';
import { MarketDaemon } from '../services/marketDaemon';
import { ISimulatorAccountDocument, ISimulatorPosition, ISimulatorOrder } from '../types/simulator';

import { z } from 'zod';

export const simulatorRouter = Router();

// Apply authorization middleware to all Simulator endpoints
simulatorRouter.use(simulatorAuthMiddleware);

const OrderSchema = z.object({
  symbol: z.string().toUpperCase().min(1).max(5).regex(/^[A-Z]+$/, 'Symbol must be 1-5 letters'),
  side: z.enum(['buy', 'sell']),
  quantity: z.union([
    z.number().int().positive().max(100000), 
    z.string().regex(/^\d+$/).transform(Number).refine(n => n > 0 && n <= 100000, 'Quantity must be positive and <= 100,000')
  ]),
  type: z.enum(['market', 'limit']).optional().default('market'),
  price: z.union([z.number().positive(), z.string().regex(/^\d+(\.\d+)?$/).transform(Number)]).optional(),
  duration: z.enum(['day', 'gtc', 'pre', 'post']).optional().default('day')
});

simulatorRouter.post('/accounts/:accountId/orders', (req, res, next) => {
  const result = OrderSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: 'Invalid order payload', details: result.error.issues });
  }
  req.body = result.data; // Overwrite body with sanitized data
  res.locals.cleanBody = result.data;
  next();
});

const QuotesQuerySchema = z.object({
  symbols: z.string().toUpperCase().regex(/^[A-Z0-9,\s]+$/, 'Invalid symbols format')
});

simulatorRouter.get('/markets/quotes', (req, res, next) => {
  const result = QuotesQuerySchema.safeParse(req.query);
  if (!result.success) {
    return res.status(400).json({ error: 'Invalid quotes payload', details: result.error.issues });
  }
  req.query = result.data as any;
  res.locals.cleanQuery = result.data;
  next();
});


/**
 * Helper to ensure a simulator account exists in the database
 */
async function getOrCreateAccount(user_id: string, accountNumber: string): Promise<ISimulatorAccountDocument> {
  let account = await SimulatorAccount.findOne({ user_id });
  if (!account) {
    account = await SimulatorAccount.create({
      user_id,
      account_number: accountNumber,
      cash_balance: 100000, // Default $100k cash balance
      positions: [],
      orders: []
    });
    console.log(`[SIMULATOR-MOCK] Provisioned new stateful paper-trading account for user: ${user_id}`);
  }
  return account;
}

/**
 * 1. GET /user/profile
 * Returns profile details and matching account number
 */
simulatorRouter.get('/user/profile', async (req: ISimulatorAuthenticatedRequest, res: Response) => {
  const user_id = req.simulatorUserId!;
  const accountNumber = req.simulatorAccountNumber!;
  
  await getOrCreateAccount(user_id, accountNumber);

  return res.json({
    profile: {
      account: {
        account_number: accountNumber,
        classification: 'INDIVIDUAL',
        date_created: new Date().toISOString(),
        type: 'margin'
      }
    }
  });
});

/**
 * 2. GET /accounts/:accountId/balances
 * Returns paper balance equity, stock buying power, and option power
 */
simulatorRouter.get('/accounts/:accountId/balances', async (req: ISimulatorAuthenticatedRequest, res: Response) => {
  const user_id = req.simulatorUserId!;
  const accountNumber = req.simulatorAccountNumber!;
  
  const account = await getOrCreateAccount(user_id, accountNumber);

  // Calculate total positions value (mocking stock valuation or just adding cash + cost basis)
  let positionsVal = 0;
  for (const pos of account.positions) {
    positionsVal += pos.qty * pos.cost_basis;
  }
  const totalEquity = account.cash_balance + positionsVal;

  return res.json({
    balances: {
      option_short_value: 0,
      total_equity: totalEquity,
      account_number: accountNumber,
      cash: {
        cash_available: account.cash_balance,
        sweep: 0,
        unsettled_funds: 0
      },
      margin: {
        fed_call: 0,
        maintenance_call: 0,
        option_buying_power: account.cash_balance,
        stock_buying_power: account.cash_balance * 2 // 2x leverage simulated
      }
    }
  });
});

/**
 * 3. GET /accounts/:accountId/positions
 * Returns stateful stock positions list
 */
simulatorRouter.get('/accounts/:accountId/positions', async (req: ISimulatorAuthenticatedRequest, res: Response) => {
  const user_id = req.simulatorUserId!;
  const accountNumber = req.simulatorAccountNumber!;
  
  const account = await getOrCreateAccount(user_id, accountNumber);

  // Translate positions to standard format
  const positionItems = (account.positions as ISimulatorPosition[]).map((pos: ISimulatorPosition, index: number) => ({
    cost_basis: pos.cost_basis,
    date_acquired: new Date().toISOString(),
    id: 100000 + index,
    quantity: pos.qty,
    symbol: pos.symbol.toUpperCase()
  }));

  return res.json({
    positions: {
      position: positionItems.length === 1 ? positionItems[0] : (positionItems.length > 0 ? positionItems : [])
    }
  });
});

/**
 * 4. GET /accounts/:accountId/orders
 * Returns complete sequential simulated order execution history
 */
simulatorRouter.get('/accounts/:accountId/orders', async (req: ISimulatorAuthenticatedRequest, res: Response) => {
  const user_id = req.simulatorUserId!;
  const accountNumber = req.simulatorAccountNumber!;
  
  const account = await getOrCreateAccount(user_id, accountNumber);

  const orderItems = (account.orders as ISimulatorOrder[]).map((ord: ISimulatorOrder) => ({
    id: parseInt(ord.order_id) || 12345678,
    symbol: ord.symbol.toUpperCase(),
    side: ord.side,
    quantity: ord.qty,
    status: ord.status,
    type: ord.type,
    price: ord.price,
    transaction_date: ord.timestamp.toISOString()
  }));

  return res.json({
    orders: {
      order: orderItems.length === 1 ? orderItems[0] : (orderItems.length > 0 ? orderItems : [])
    }
  });
});

/**
 * GET /markets/quotes
 * Returns dynamic market quotes for requested symbols
 */
simulatorRouter.get('/markets/quotes', async (req: ISimulatorAuthenticatedRequest, res: Response) => {
  const query = res.locals?.cleanQuery || req.query;
  const symbolsQuery = (query.symbols as string || '').toUpperCase().trim();
  if (!symbolsQuery) {
    return res.status(400).json({ error: 'Missing symbols query parameter.' });
  }
  const symbolList = symbolsQuery.split(',').map(s => s.trim()).filter(Boolean);
  
  try {
    const quotes = [];
    for (const sym of symbolList) {
      const price = await MarketDaemon.getCurrentPrice(sym);
      const dbQuote = await MarketQuote.findOne({ symbol: sym });
      quotes.push({
        symbol: sym,
        description: `${sym} Simulated Equity`,
        exch: 'Q',
        type: 'stock',
        last: price,
        change: dbQuote ? parseFloat((price - dbQuote.prev_close).toFixed(2)) : 0,
        change_percentage: dbQuote ? dbQuote.change_percent : 0,
        volume: 1250000,
        trade_date: Date.now(),
        open: dbQuote ? dbQuote.prev_close : price,
        high: price * 1.01,
        low: price * 0.99,
        close: dbQuote ? dbQuote.prev_close : price
      });
    }
    return res.json({
      quotes: {
        quote: quotes.length === 1 ? quotes[0] : quotes
      }
    });
  } catch (err) {
    console.error('Quotes endpoint failure:', err);
    return res.status(500).json({ error: 'Failed to fetch market quotes.' });
  }
});

/**
 * 5. POST /accounts/:accountId/orders
 * STATEFUL MARKET SIMULATOR GATES: Updates cash ledger and stock inventory deterministically!
 */
simulatorRouter.post('/accounts/:accountId/orders', async (req: ISimulatorAuthenticatedRequest, res: Response) => {
  const user_id = req.simulatorUserId!;
  const accountNumber = req.simulatorAccountNumber!;
  
  const account = await getOrCreateAccount(user_id, accountNumber);

  // Extract variables
  const body = res.locals?.cleanBody || req.body;
  const symbol = (body.symbol || '').toUpperCase().trim();
  const side = (body.side || '').toLowerCase().trim(); // 'buy' or 'sell'
  const qty = parseInt(body.quantity || body.qty) || 0;
  const type = (body.type || 'market').toLowerCase().trim(); // 'market' or 'limit'
  
  // Predict a safe execution price
  let price = parseFloat(body.price);
  if (isNaN(price) || price <= 0) {
    price = await MarketDaemon.getCurrentPrice(symbol);
  }

  // Input sanitization
  if (!symbol || !['buy', 'sell'].includes(side) || qty <= 0) {
    return res.status(400).json({
      errors: {
        error: 'Bad Request',
        description: 'Missing or invalid parameters: symbol, side (buy/sell), or quantity.'
      }
    });
  }

  const orderId = Math.floor(10000000 + Math.random() * 90000000).toString();

  // Execution Logic Block
  if (side === 'buy') {
    const totalCost = price * qty;
    if (account.cash_balance < totalCost) {
      return res.status(400).json({
        errors: {
          error: 'Execution Blocked',
          description: `Insufficient buying power. Order requires $${totalCost.toFixed(2)}, balance is $${account.cash_balance.toFixed(2)}.`
        }
      });
    }

    // Deduct cash balance
    account.cash_balance -= totalCost;

    // Add or aggregate stock position
    const existingPos = (account.positions as ISimulatorPosition[]).find((pos: ISimulatorPosition) => pos.symbol === symbol);
    if (existingPos) {
      const totalShares = existingPos.qty + qty;
      const totalCostBasis = (existingPos.qty * existingPos.cost_basis) + totalCost;
      existingPos.qty = totalShares;
      existingPos.cost_basis = parseFloat((totalCostBasis / totalShares).toFixed(4));
    } else {
      account.positions.push({
        symbol,
        qty,
        cost_basis: price
      });
    }
  } else {
    // Sell Execution
    const existingPos = (account.positions as ISimulatorPosition[]).find((pos: ISimulatorPosition) => pos.symbol === symbol);
    if (!existingPos || existingPos.qty < qty) {
      return res.status(400).json({
        errors: {
          error: 'Execution Blocked',
          description: `Insufficient asset inventory. You attempted to sell ${qty} shares of ${symbol}, but hold only ${existingPos ? existingPos.qty : 0} shares.`
        }
      });
    }

    // Add revenue to cash balance
    const saleRevenue = price * qty;
    account.cash_balance += saleRevenue;

    // Deduct stock quantity
    existingPos.qty -= qty;
    if (existingPos.qty === 0) {
      // Remove position entirely
      account.positions = (account.positions as ISimulatorPosition[]).filter((pos: ISimulatorPosition) => pos.symbol !== symbol) as any;
    }
  }

  // Save new simulated order record
  account.orders.push({
    order_id: orderId,
    symbol,
    side: side as 'buy' | 'sell',
    qty,
    type: type as 'market' | 'limit',
    price,
    status: 'filled',
    timestamp: new Date()
  });

  await account.save();
  console.log(`[SIMULATOR-MOCK] State update complete. Executed: ${side.toUpperCase()} ${qty} ${symbol} @ $${price} | Order ID: ${orderId}`);

  return res.json({
    order: {
      id: parseInt(orderId),
      status: 'ok'
    }
  });
});

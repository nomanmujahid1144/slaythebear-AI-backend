/**
 * ==============================================================================
 * EDUCATIONAL PAPER TRADING SIMULATOR TEST SUITE
 * This file is part of an educational paper trading simulator test suite.
 * It has ZERO connection to any real brokerage API, account, or third-party service.
 * Not connected to MockBroker or any other third-party broker-dealer.
 * ==============================================================================
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

import { SimulatorAccount } from '../models/SimulatorAccount';

const BASE_URL = 'http://127.0.0.1:4000/api/simulator';
const TEST_TOKEN = 'mock_simulator_test_user_999';

async function testSimulator() {
  console.log('=====================================================================');
  console.log(' SLAY THE BEAR - MOCK EDUCATIONAL SIMULATOR INTEGRITY TEST');
  console.log('=====================================================================\n');

  try {
    // 1. Establish database connection to clean up specific test records first
    const mongoUrl = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear';
    await mongoose.connect(mongoUrl);
    await SimulatorAccount.deleteMany({ user_id: 'test_user_999' });
    console.log(' Cleaned stateful database records for mock user.');
    await mongoose.disconnect();

    // 2. Fetch User Profile
    console.log('\n Step 1: Querying Mock User Profile...');
    const profileRes = await fetch(`${BASE_URL}/user/profile`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });

    if (!profileRes.ok) {
      throw new Error(`Profile fetch failed: ${profileRes.statusText}`);
    }

    const profileData = await profileRes.json() as any;
    const accountNo = profileData.profile.account.account_number;
    console.log(`OK Profile Fetched! Account Number: ${accountNo}`);

    // 3. Fetch Balances
    console.log('\n Step 2: Fetching Initial Account Balances...');
    const balRes = await fetch(`${BASE_URL}/accounts/${accountNo}/balances`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });

    const balData = await balRes.json() as any;
    const initialCash = balData.balances.cash.cash_available;
    console.log(`OK Initial Cash Available: $${initialCash.toFixed(2)} (Expected: $100000.00)`);
    if (initialCash !== 100000) {
      throw new Error(`Cash balance mismatch. Expected $100000.00, got $${initialCash}`);
    }

    // 4. Place Stock Buy Order (TSLA)
    console.log('\n Step 3: Executing simulated BUY order (100 TSLA @ $175.50)...');
    const buyRes = await fetch(`${BASE_URL}/accounts/${accountNo}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      body: JSON.stringify({
        symbol: 'TSLA',
        side: 'buy',
        quantity: 100,
        type: 'market',
        price: 175.50
      })
    });

    const buyData = await buyRes.json() as any;
    if (!buyRes.ok) {
      throw new Error(`BUY Order execution failed: ${buyData.errors?.description}`);
    }
    const orderIdBuy = buyData.order.id;
    console.log(`OK BUY Order Filled successfully! Order ID: ${orderIdBuy}`);

    // 5. Verify Balance updated
    console.log('\n  Step 4: Verifying stateful balance deduction...');
    const balRes2 = await fetch(`${BASE_URL}/accounts/${accountNo}/balances`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });
    const balData2 = await balRes2.json() as any;
    const postBuyCash = balData2.balances.cash.cash_available;
    const expectedCashAfterBuy = 100000 - (100 * 175.50);
    console.log(`OK Current Cash Balance: $${postBuyCash.toFixed(2)} (Expected: $${expectedCashAfterBuy.toFixed(2)})`);
    if (postBuyCash !== expectedCashAfterBuy) {
      throw new Error(`Cash balance after buy mismatch. Expected $${expectedCashAfterBuy}, got $${postBuyCash}`);
    }

    // 6. Verify Position updated
    console.log('\n Step 5: Querying active stock portfolio inventory...');
    const posRes = await fetch(`${BASE_URL}/accounts/${accountNo}/positions`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });
    const posData = await posRes.json() as any;
    const position = posData.positions.position;
    console.log(`OK Asset Inventory held: ${position.quantity} shares of ${position.symbol} @ cost basis $${position.cost_basis}`);
    if (position.symbol !== 'TSLA' || position.quantity !== 100) {
      throw new Error('Positions mismatch. Expected 100 shares of TSLA.');
    }

    // 7. Verify Insufficient Funds safety gate
    console.log('\n  Step 6: Testing Insufficient Buying Power guardrail...');
    const overBuyRes = await fetch(`${BASE_URL}/accounts/${accountNo}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      body: JSON.stringify({
        symbol: 'NVDA',
        side: 'buy',
        quantity: 1000, // Requires $920k, exceeding remaining $82k balance!
        type: 'market',
        price: 920.10
      })
    });

    const overBuyData = await overBuyRes.json() as any;
    if (overBuyRes.ok) {
      throw new Error('FAIL FAIL: Excessive buying power order was allowed to execute!');
    }
    console.log(`OK Success: Buying Power check intercepted order. Reason: "${overBuyData.errors?.description}"`);

    // 8. Place Stock Sell Order (TSLA)
    console.log('\n Step 7: Executing simulated SELL order (50 TSLA @ $180.00)...');
    const sellRes = await fetch(`${BASE_URL}/accounts/${accountNo}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      body: JSON.stringify({
        symbol: 'TSLA',
        side: 'sell',
        quantity: 50,
        type: 'market',
        price: 180.00
      })
    });

    const sellData = await sellRes.json() as any;
    if (!sellRes.ok) {
      throw new Error(`SELL Order execution failed: ${sellData.errors?.description}`);
    }
    console.log(`OK SELL Order Filled successfully! Order ID: ${sellData.order.id}`);

    // 9. Verify updated shares held
    console.log('\n Step 8: Verifying adjusted inventory...');
    const posRes2 = await fetch(`${BASE_URL}/accounts/${accountNo}/positions`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });
    const posData2 = await posRes2.json() as any;
    const position2 = posData2.positions.position;
    console.log(`OK Updated Asset Inventory: ${position2.quantity} shares of ${position2.symbol} (Expected: 50 shares)`);
    if (position2.quantity !== 50) {
      throw new Error('Selling mismatch. Expected 50 shares of TSLA left.');
    }

    // 10. Query Order History
    console.log('\n Step 9: Retrieving stateful transaction ledger history...');
    const historyRes = await fetch(`${BASE_URL}/accounts/${accountNo}/orders`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });
    const historyData = await historyRes.json() as any;
    const history = historyData.orders.order;
    console.log(`OK Transactions found in ledger: ${history.length} operations. First: ${history[0].side.toUpperCase()} ${history[0].quantity} ${history[0].symbol}`);

    console.log('\n========================================================');
    console.log(' ALL MOCK SIMULATOR TESTS PASSED!');
    console.log('========================================================\n');
    process.exit(0);

  } catch (err: any) {
    console.error('FAIL TEST RUNNER ERROR:', err.message);
    process.exit(1);
  }
}

testSimulator();
